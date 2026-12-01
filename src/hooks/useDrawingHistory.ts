import { useReducer } from "react";
import { HISTORY_LIMIT } from "@/constants";
import type { Drawing, GridSize, Pixels } from "@/types";
import { createEmptyPixels, getFillIndices, isEmptyPixels } from "@/utils";

interface DrawingState {
  current: Drawing;
  history: Drawing[];
  /** 진행 중인 획이 시작되기 직전의 그림 */
  strokeBase: Drawing | null;
  /** 진행 중인 획이 실제로 칸을 칠했는지. 아무것도 칠하지 않은 획은 되돌리기 기록에 남기지 않음 */
  strokeChanged: boolean;
  /** 지금 보고 있지 않은 크기의 캔버스에 그려 둔 그림. 크기를 다시 바꾸면 이어서 그릴 수 있도록 보관 */
  stashed: Partial<Record<GridSize, Pixels>>;
}

type DrawingAction =
  | { type: "STROKE_START" }
  | { type: "PAINT"; indices: number[]; color: string | null }
  | { type: "SHAPE"; indices: number[]; color: string }
  | { type: "STROKE_END" }
  | { type: "FILL"; index: number; color: string }
  | { type: "UNDO" }
  | { type: "RESET" }
  | { type: "RESET_ALL" }
  | { type: "RESIZE"; size: GridSize };

const pushHistory = (history: Drawing[], drawing: Drawing) =>
  [...history, drawing].slice(-HISTORY_LIMIT);

/** 다른 크기로 넘어가기 전에 지금 그림을 보관 */
const stashCurrent = (state: DrawingState) => ({
  ...state.stashed,
  [state.current.size]: state.current.pixels,
});

const drawingReducer = (state: DrawingState, action: DrawingAction): DrawingState => {
  switch (action.type) {
    case "STROKE_START":
      return { ...state, strokeBase: state.current, strokeChanged: false };

    case "PAINT": {
      const { pixels } = state.current;
      // 펜은 빈 칸에만 칠하고, 이미 색이 있는 칸은 지우개로 지운 뒤에만 다시 칠할 수 있음
      const targets =
        action.color === null
          ? action.indices.filter((index) => pixels[index] !== null)
          : action.indices.filter((index) => pixels[index] === null);
      if (targets.length === 0) return state;

      const nextPixels = [...pixels];
      targets.forEach((index) => {
        nextPixels[index] = action.color;
      });
      return { ...state, current: { ...state.current, pixels: nextPixels }, strokeChanged: true };
    }

    case "SHAPE": {
      // 획이 열려 있지 않으면(끄는 도중 다른 손가락으로 되돌리기·초기화를 누른 경우 등) 칠하지 않음
      // 그대로 칠하면 손을 뗄 때 되돌리기 기록이 남지 않아 한 번에 되돌릴 수 없음
      const base = state.strokeBase;
      if (!base) return state;
      // 끄는 동안 모양이 계속 바뀌므로, 매번 획을 시작하기 전 그림 위에 새 모양을 다시 그림
      // 펜처럼 빈 칸에만 칠함
      const targets = action.indices.filter((index) => base.pixels[index] === null);
      const nextPixels = [...base.pixels];
      targets.forEach((index) => {
        nextPixels[index] = action.color;
      });
      // 칠할 칸이 없으면 시작 전 그림으로 되돌리고, 손을 뗐을 때 되돌리기 기록에도 남지 않게 함
      const changed = targets.length > 0;
      return { ...state, current: changed ? { ...base, pixels: nextPixels } : base, strokeChanged: changed };
    }

    case "STROKE_END": {
      const { strokeBase, strokeChanged } = state;
      // 칠해진 칸이 없는 획은 되돌리기 기록에 남기지 않음
      if (!strokeBase || !strokeChanged) return { ...state, strokeBase: null };
      return { ...state, history: pushHistory(state.history, strokeBase), strokeBase: null };
    }

    case "FILL": {
      const { size, pixels } = state.current;
      // 빈 영역만 채우고, 이미 색칠된 영역은 그림도 되돌리기 기록도 바꾸지 않음
      if (pixels[action.index] !== null) return state;

      const nextPixels = [...pixels];
      getFillIndices(pixels, size, action.index).forEach((index) => {
        nextPixels[index] = action.color;
      });
      return {
        ...state,
        current: { ...state.current, pixels: nextPixels },
        history: pushHistory(state.history, state.current),
        strokeBase: null,
      };
    }

    case "UNDO": {
      const previous = state.history.at(-1);
      if (!previous) return state;
      return {
        current: previous,
        history: state.history.slice(0, -1),
        strokeBase: null,
        strokeChanged: false,
        // 크기 변경을 되돌릴 때도 바뀐 크기에서 그린 그림을 보관해 둠
        stashed: previous.size === state.current.size ? state.stashed : stashCurrent(state),
      };
    }

    case "RESET":
      if (isEmptyPixels(state.current.pixels)) return state;
      return {
        ...state,
        current: { ...state.current, pixels: createEmptyPixels(state.current.size) },
        history: pushHistory(state.history, state.current),
        strokeBase: null,
      };

    case "RESET_ALL":
      // 다른 크기에 보관해 둔 그림까지 모두 비움
      if (isEmptyPixels(state.current.pixels) && Object.keys(state.stashed).length === 0) return state;
      return {
        current: { ...state.current, pixels: createEmptyPixels(state.current.size) },
        history: pushHistory(state.history, state.current),
        strokeBase: null,
        strokeChanged: false,
        stashed: {},
      };

    case "RESIZE":
      if (action.size === state.current.size) return state;
      return {
        // 이 크기에서 그려 둔 그림이 있으면 다시 꺼내 보여줌
        current: {
          size: action.size,
          pixels: state.stashed[action.size] ?? createEmptyPixels(action.size),
        },
        history: pushHistory(state.history, state.current),
        strokeBase: null,
        strokeChanged: false,
        stashed: stashCurrent(state),
      };
  }
};

const createInitialState = (drawing: Drawing): DrawingState => ({
  current: drawing,
  history: [],
  strokeBase: null,
  strokeChanged: false,
  stashed: {},
});

export const useDrawingHistory = (initialDrawing: Drawing) => {
  const [state, dispatch] = useReducer(drawingReducer, initialDrawing, createInitialState);

  return {
    drawing: state.current,
    canUndo: state.history.length > 0,
    startStroke: () => dispatch({ type: "STROKE_START" }),
    paint: (indices: number[], color: string | null) => dispatch({ type: "PAINT", indices, color }),
    /** 진행 중인 획을 시작 전 그림 위에 그린 도형으로 바꿈 */
    drawShape: (indices: number[], color: string) => dispatch({ type: "SHAPE", indices, color }),
    endStroke: () => dispatch({ type: "STROKE_END" }),
    fill: (index: number, color: string) => dispatch({ type: "FILL", index, color }),
    undo: () => dispatch({ type: "UNDO" }),
    reset: () => dispatch({ type: "RESET" }),
    /** 지금 크기뿐 아니라 다른 크기에 보관해 둔 그림까지 모두 지움 */
    resetAll: () => dispatch({ type: "RESET_ALL" }),
    resize: (size: GridSize) => dispatch({ type: "RESIZE", size }),
  };
};
