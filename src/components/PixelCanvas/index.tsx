import { useEffect, useRef, useState } from "react";
import { useMessages } from "@/i18n";
import type { Drawing, Pixels } from "@/types";
import { type Cell, getLineCells } from "@/utils";

/** 도형 그리기에 필요한 두 가지. 하나만 넘겨 획만 열리고 칠해지지 않는 일이 없도록 한 쌍으로 받음 */
export interface CanvasShape {
  /** 누른 칸에서 지금 칸까지 칠할 칸 목록 (직선·사각형·원) */
  getCells: (from: Cell, to: Cell) => Cell[];
  /** 끄는 동안 모양이 바뀔 때마다 지금 모양의 칸 목록으로 불림 */
  onShape: (indices: number[]) => void;
}

interface PixelCanvasProps {
  drawing: Drawing;
  /** 따라 그릴 수 있게 연하게 깔아 두는 도안. 그림(drawing)에는 포함되지 않음 */
  guide?: Pixels | null;
  disabled?: boolean;
  onStrokeStart: () => void;
  onPaint: (indices: number[]) => void;
  onStrokeEnd: () => void;
  /** 지정하면 획 대신 누른 칸에서 채우기만 함 */
  onFill?: (index: number) => void;
  /** 지정하면 획 대신, 누른 칸에서 끌어 놓은 칸까지 도형을 그림 */
  shape?: CanvasShape;
  /** 브라우저 기본 색상 선택기가 열려 있는지. 열려 있는 동안 누른 칸은 칠하지 않음 */
  isColorPickerOpen?: boolean;
  /** 선택기가 열려 있는 동안 캔버스를 눌렀을 때. 그 클릭으로 선택기는 닫힌 것으로 봄 */
  onColorPickerDismiss?: () => void;
}

const DEFAULT_RESOLUTION = 640;
const GRID_LINE_COLOR = "rgba(34, 34, 34, 0.08)";
const GUIDE_OPACITY = 0.3;

const PixelCanvas = ({
  drawing,
  guide = null,
  disabled = false,
  onStrokeStart,
  onPaint,
  onStrokeEnd,
  onFill,
  shape,
  isColorPickerOpen = false,
  onColorPickerDismiss,
}: PixelCanvasProps) => {
  const m = useMessages();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // 그리는 중인 포인터. 펜슬로 그리는 중 손바닥 터치 같은 다른 입력은 무시
  const activePointerIdRef = useRef<number | null>(null);
  const activePointerTypeRef = useRef<string | null>(null);
  const lastCellRef = useRef<Cell | null>(null);
  // 획을 시작할 때의 칠하기·도형. 끄는 도중 다른 손가락으로 도구나 색을 바꿔도 획이 끝날 때까지 시작할 때의 도구로 그림
  // (바뀐 도구를 바로 따르면 펜 획이 지우개로 바뀌어 지나간 칸을 지우거나, 도형 획이 아무것도 칠하지 않게 됨)
  const strokePaintRef = useRef<PixelCanvasProps["onPaint"] | null>(null);
  const strokeShapeRef = useRef<{ shape: CanvasShape; from: Cell } | null>(null);
  // 캔버스 해상도를 실제 표시 크기 × 기기 픽셀 비율에 맞춰 격자선이 선명하게 보이도록 함
  const [resolution, setResolution] = useState(DEFAULT_RESOLUTION);
  const { size, pixels } = drawing;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(([entry]) => {
      setResolution(Math.round(entry.contentRect.width * window.devicePixelRatio));
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;

    // 칸 경계를 정수 픽셀로 맞춰 칸 사이 틈이나 번짐이 없도록 함
    const edge = (line: number) => Math.round((line * resolution) / size);
    const fillCells = (cells: Pixels) =>
      cells.forEach((color, index) => {
        if (!color) return;
        const x = index % size;
        const y = Math.floor(index / size);
        context.fillStyle = color;
        context.fillRect(edge(x), edge(y), edge(x + 1) - edge(x), edge(y + 1) - edge(y));
      });

    context.clearRect(0, 0, resolution, resolution);

    // 도안은 연하게 먼저 깔고, 그 위에 사용자가 그린 픽셀을 진하게 덮음
    if (guide) {
      context.globalAlpha = GUIDE_OPACITY;
      fillCells(guide);
      context.globalAlpha = 1;
    }
    fillCells(pixels);

    const lineWidth = Math.max(1, Math.floor(window.devicePixelRatio));
    context.fillStyle = GRID_LINE_COLOR;
    for (let line = 1; line < size; line++) {
      context.fillRect(edge(line), 0, lineWidth, resolution);
      context.fillRect(0, edge(line), resolution, lineWidth);
    }
  }, [size, pixels, guide, resolution]);

  const toIndex = ({ x, y }: Cell) => y * size + x;

  /** 포인터 위치의 칸 좌표. 캔버스 밖이면 범위를 벗어난 값 */
  const getRawCell = (event: React.PointerEvent<HTMLCanvasElement>): Cell => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.floor(((event.clientX - rect.left) / rect.width) * size),
      y: Math.floor(((event.clientY - rect.top) / rect.height) * size),
    };
  };

  /** 포인터 위치의 칸. 캔버스 밖이면 null */
  const getCell = (event: React.PointerEvent<HTMLCanvasElement>): Cell | null => {
    const { x, y } = getRawCell(event);
    if (x < 0 || y < 0 || x >= size || y >= size) return null;
    return { x, y };
  };

  /** 포인터 위치와 가장 가까운 캔버스 안의 칸. 캔버스 밖이면 가장자리 칸 */
  const getClampedCell = (event: React.PointerEvent<HTMLCanvasElement>): Cell => {
    const { x, y } = getRawCell(event);
    const limit = (value: number) => Math.min(Math.max(value, 0), size - 1);
    return { x: limit(x), y: limit(y) };
  };

  const drawShape = (to: Cell) => {
    const stroke = strokeShapeRef.current;
    if (!stroke) return;
    stroke.shape.onShape(stroke.shape.getCells(stroke.from, to).map(toIndex));
  };

  const endStroke = () => {
    if (activePointerIdRef.current === null) return;
    activePointerIdRef.current = null;
    activePointerTypeRef.current = null;
    lastCellRef.current = null;
    strokePaintRef.current = null;
    strokeShapeRef.current = null;
    onStrokeEnd();
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    // 선택기가 열려 있는 동안의 클릭은 스포이드로 색을 찍거나 선택기를 닫으려는 것이라 칠하지 않음
    // 포커스를 직접 풀면 스포이드 색이 확정되기 전에 선택기가 닫힐 수 있어 상태만 닫힘으로 바꿈
    if (isColorPickerOpen) {
      onColorPickerDismiss?.();
      return;
    }

    const cell = getCell(event);
    if (disabled || !cell) return;
    if (activePointerIdRef.current !== null) {
      // 손바닥이 먼저 닿아 그리는 중이어도 펜슬이 닿으면 펜슬로 넘김. 그 밖의 다른 입력은 무시
      if (event.pointerType !== "pen" || activePointerTypeRef.current === "pen") return;
      endStroke();
    }

    if (onFill) {
      onFill(toIndex(cell));
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    activePointerIdRef.current = event.pointerId;
    activePointerTypeRef.current = event.pointerType;
    lastCellRef.current = cell;
    onStrokeStart();
    if (shape) {
      strokeShapeRef.current = { shape, from: cell };
      drawShape(cell);
      return;
    }
    strokePaintRef.current = onPaint;
    onPaint([toIndex(cell)]);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerId !== activePointerIdRef.current) return;
    if (disabled) {
      endStroke();
      return;
    }

    // 도형은 캔버스 밖으로 끌어도 가장자리까지 그려지도록 가장 가까운 칸을 씀
    if (strokeShapeRef.current) {
      const cell = getClampedCell(event);
      const lastCell = lastCellRef.current;
      if (lastCell && lastCell.x === cell.x && lastCell.y === cell.y) return;
      lastCellRef.current = cell;
      drawShape(cell);
      return;
    }

    const cell = getCell(event);
    const lastCell = lastCellRef.current;
    lastCellRef.current = cell;
    if (!cell) return;

    // 캔버스 밖에 나갔다 들어온 경우 들어온 칸부터 다시 칠함
    const cells = lastCell ? getLineCells(lastCell, cell) : [cell];
    strokePaintRef.current?.(cells.map(toIndex));
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerId === activePointerIdRef.current) endStroke();
  };

  return (
    <canvas
      ref={canvasRef}
      width={resolution}
      height={resolution}
      className={`aspect-square w-full touch-none rounded-2xl bg-white select-none [-webkit-touch-callout:none] ${disabled ? "cursor-not-allowed" : onFill ? "cursor-cell" : "cursor-crosshair"}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      // 길게 눌러 뜬 메뉴나 화면 가장자리 제스처처럼 pointerup 없이 포인터를 놓치는 경우가 있어,
      // 그대로 두면 그리는 중으로 남아 이후 터치를 모두 무시하므로 획을 끝냄
      onLostPointerCapture={handlePointerEnd}
      aria-label={m.pixelCanvas(size)}
    />
  );
};

export default PixelCanvas;
