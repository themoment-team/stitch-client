import { useCallback, useEffect, useState } from "react";
import { ColorPalette, Icon, PixelCanvas, StepCard, StepHeader, Timer, ToolButton } from "@/components";
import { BATTLE_TOPIC_REVEAL_SECONDS, PALETTE, PRIMARY_BUTTON_STYLES } from "@/constants";
import { useCountdown, useDrawingHistory } from "@/hooks";
import { type Messages, useMessages } from "@/i18n";
import { type Drawing, DRAW_TOOL, type DrawTool, type Pixels, type ShapeTool } from "@/types";
import { type Cell, getEllipseCells, getLineCells, getRectCells, isEmptyPixels } from "@/utils";

/** 제출 진행 상태. late는 마감이 지나 서버가 받지 않은 경우 */
export type BattleSubmitStatus = "idle" | "submitting" | "submitted" | "late" | "error";

interface BattleDrawPageProps {
  topic: string;
  /** 그리기 제한 시간(초) */
  duration: number;
  /** 그리기 시작·종료 시각. 서버 시계와의 차이를 보정한 내 시계 기준 타임스탬프 */
  startsAt: number;
  endsAt: number;
  initialDrawing: Drawing;
  /** 상대가 제출했는지 */
  isOpponentSubmitted: boolean;
  submitStatus: BattleSubmitStatus;
  /** 그림이 바뀔 때마다 불림. 새로고침해도 이어 그리도록 저장하는 데 씀 */
  onDrawingChange: (pixels: Pixels) => void;
  /** 직접 제출하거나 시간이 끝나 자동으로 제출할 때 */
  onSubmit: (pixels: Pixels) => void;
}

/** 도형 도구마다 누른 칸에서 끌어 놓은 칸까지 칠할 칸을 구하는 방법 */
const SHAPE_CELLS: Record<ShapeTool, (from: Cell, to: Cell) => Cell[]> = {
  [DRAW_TOOL.LINE]: getLineCells,
  [DRAW_TOOL.RECT]: getRectCells,
  [DRAW_TOOL.ELLIPSE]: getEllipseCells,
};

const isShapeTool = (tool: DrawTool): tool is ShapeTool => tool in SHAPE_CELLS;

/** 대결에서도 혼자 그리기와 같은 도구를 씀. 공정하도록 AI 도안·이미지 가져오기는 뺌 */
const TOOLS: {
  tool: DrawTool;
  label: keyof Messages["tools"];
  icon: "pen" | "eraser" | "fill" | "line" | "square" | "circle";
}[] = [
  { tool: DRAW_TOOL.PEN, label: "pen", icon: "pen" },
  { tool: DRAW_TOOL.ERASER, label: "eraser", icon: "eraser" },
  { tool: DRAW_TOOL.FILL, label: "fill", icon: "fill" },
  { tool: DRAW_TOOL.LINE, label: "line", icon: "line" },
  { tool: DRAW_TOOL.RECT, label: "rect", icon: "square" },
  { tool: DRAW_TOOL.ELLIPSE, label: "ellipse", icon: "circle" },
];

/**
 * 같이 하기 2·3단계. 시작 시각 전에는 주제를 크게 보여주고, 시작하면 그림판이 열림
 * 시간이 끝나면 편집을 잠그고 지금 그림을 자동으로 제출함
 */
const BattleDrawPage = ({
  topic,
  duration,
  startsAt,
  endsAt,
  initialDrawing,
  isOpponentSubmitted,
  submitStatus,
  onDrawingChange,
  onSubmit,
}: BattleDrawPageProps) => {
  const m = useMessages();
  const t = m.battle.draw;
  const topicLabel = m.battle.topics[topic] ?? topic;
  const { drawing, canUndo, startStroke, paint, drawShape, endStroke, fill, undo, reset } =
    useDrawingHistory(initialDrawing);
  const { remaining: secondsToStart, isOver: isStarted } = useCountdown(startsAt, BATTLE_TOPIC_REVEAL_SECONDS);
  // 시작 전에는 제한 시간을 멈춘 채로 보여줌
  const { remaining, isOver: isTimeOver } = useCountdown(isStarted ? endsAt : null, duration);
  const [tool, setTool] = useState<DrawTool>(DRAW_TOOL.PEN);
  const [color, setColor] = useState(PALETTE[0]);
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const closeColorPicker = useCallback(() => setIsColorPickerOpen(false), []);

  const isSubmitted = submitStatus === "submitted";
  const isSubmitting = submitStatus === "submitting";
  // 시작 전, 시간이 끝난 뒤, 제출한 뒤에는 그림을 바꿀 수 없음
  const isLocked = !isStarted || isTimeOver || submitStatus !== "idle";
  const isEmpty = isEmptyPixels(drawing.pixels);

  useEffect(() => {
    onDrawingChange(drawing.pixels);
  }, [drawing.pixels, onDrawingChange]);

  // 시간이 끝나는 순간 그리던 그림 그대로 제출 (빈 그림도 제출해 0점으로 채점받음)
  useEffect(() => {
    if (isTimeOver && submitStatus === "idle") onSubmit(drawing.pixels);
  }, [isTimeOver, submitStatus, drawing.pixels, onSubmit]);

  const handleColorChange = (nextColor: string) => {
    setColor(nextColor);
    if (tool === DRAW_TOOL.ERASER) setTool(DRAW_TOOL.PEN);
  };

  const statusMessage = (() => {
    if (submitStatus === "late") return { text: t.late, danger: true };
    if (submitStatus === "error") return { text: t.submitError, danger: true };
    if (isSubmitting) return { text: t.submitting, danger: false };
    if (isSubmitted) {
      return isOpponentSubmitted ? { text: t.bothSubmitted, danger: false } : { text: t.waitingOpponent, danger: false };
    }
    if (!isStarted) return { text: t.startCountdown(secondsToStart), danger: false };
    return { text: isOpponentSubmitted ? t.opponentSubmitted : t.opponentDrawing, danger: false };
  })();

  return (
    <StepCard size="wide">
      <StepHeader
        current={isStarted ? 3 : 2}
        steps={m.battle.steps}
        title={t.title(topicLabel)}
        aside={<Timer remaining={remaining} paused={!isStarted} />}
      />

      <div className="grid w-full items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="flex flex-col items-center gap-3 lg:sticky lg:top-6">
          <div className="relative w-full max-w-[min(34rem,60dvh)] rounded-3xl bg-background p-3 shadow-[5px_5px_10px_var(--neu-dark),-5px_-5px_10px_var(--neu-light)]">
            <PixelCanvas
              drawing={drawing}
              disabled={isLocked}
              onStrokeStart={startStroke}
              onPaint={(indices) => paint(indices, tool === DRAW_TOOL.PEN ? color : null)}
              onStrokeEnd={endStroke}
              onFill={tool === DRAW_TOOL.FILL ? (index) => fill(index, color) : undefined}
              shape={
                isShapeTool(tool) ? { getCells: SHAPE_CELLS[tool], onShape: (indices) => drawShape(indices, color) } : undefined
              }
              isColorPickerOpen={isColorPickerOpen}
              onColorPickerDismiss={closeColorPicker}
            />
            {/* 2단계: 두 사람에게 같은 순간에 같은 주제를 보여주고, 시작 시각이 되면 걷힘 */}
            {!isStarted && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl bg-background/85 p-6 text-center backdrop-blur-[2px]">
                <span className="text-sm font-semibold text-muted sm:text-base">{t.topicIntro}</span>
                <strong className="text-4xl font-black text-ink motion-safe:animate-pop sm:text-6xl">{topicLabel}</strong>
                <span className="text-sm font-medium text-muted tabular-nums sm:text-base" role="timer">
                  {t.startsIn(secondsToStart)}
                </span>
              </div>
            )}
          </div>
          <p className={`text-sm font-medium ${statusMessage.danger ? "text-danger" : "text-muted"}`} role="status">
            {statusMessage.text}
          </p>
        </section>

        <aside className="mx-auto flex w-full max-w-[34rem] flex-col gap-6 text-left">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-3 text-sm font-semibold text-muted">{m.common.tools}</legend>
            <div className="grid grid-cols-3 gap-3">
              {TOOLS.map(({ tool: value, label, icon }) => (
                <ToolButton
                  key={value}
                  label={m.tools[label]}
                  icon={icon}
                  onClick={() => setTool(value)}
                  active={tool === value}
                  disabled={isLocked}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <ToolButton label={m.common.undo} icon="undo" onClick={undo} disabled={isLocked || !canUndo} />
              <ToolButton label={m.common.reset} icon="reset" onClick={reset} disabled={isLocked || isEmpty} />
            </div>
            <p className="text-xs font-medium text-subtle">{m.common.eraserHint}</p>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-3 text-sm font-semibold text-muted">{m.common.colors}</legend>
            <ColorPalette
              value={color}
              onChange={handleColorChange}
              disabled={isLocked}
              onPickerOpenChange={setIsColorPickerOpen}
            />
          </fieldset>

          <p className="text-xs text-subtle">
            {t.autoSubmitHint}
          </p>
        </aside>
      </div>

      {submitStatus === "error" ? (
        <button type="button" onClick={() => onSubmit(drawing.pixels)} className={`${PRIMARY_BUTTON_STYLES} min-w-32`}>
          <Icon name="reset" className="size-4" />
          {t.resubmit}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onSubmit(drawing.pixels)}
          disabled={isLocked || isEmpty}
          className={`${PRIMARY_BUTTON_STYLES} min-w-32`}
        >
          {isSubmitted ? t.submitted : isSubmitting ? t.submittingButton : t.submit}
        </button>
      )}
    </StepCard>
  );
};

export default BattleDrawPage;
