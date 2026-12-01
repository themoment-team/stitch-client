import type { Drawing } from "./pixel";

/** 고른 그림: 내 그림, 그림판에서 만든 AI 도안, 또는 AI가 다듬은 결과의 순번 */
export type ConvertChoice = "original" | "guide" | number;

/** 이전으로 갔다 와도 비용을 들인 변환 결과가 사라지지 않도록 페이지에 보관하는 상태 */
export interface ConvertSnapshot {
  /** 다듬은 결과. 도안처럼 그림판과 크기가 다른 그림을 다듬을 수 있어 크기도 함께 보관 */
  results: Drawing[];
  choice: ConvertChoice;
}
