import { STEP, type Step } from "@/types";

/**
 * 그림을 만드는 진행 단계. 시작 화면의 단계 안내와 각 화면의 단계 표시에 함께 씀
 * 단계 이름과 설명은 언어마다 달라 화면 문구(i18n)의 steps에서 key로 찾음
 * 배열 순서가 곧 단계 번호이므로, 단계를 추가하거나 순서를 바꿀 때는 여기만 고치면 됨
 */
export const STEPS = [
  { step: STEP.SIZE, key: "size" },
  { step: STEP.DRAW, key: "draw" },
  { step: STEP.CONVERT, key: "convert" },
  { step: STEP.PRINT, key: "print" },
] as const;

/** 단계 표시에 쓰는 1부터 시작하는 번호 (STEPS의 순서) */
export const getStepNumber = (step: Step) => STEPS.findIndex((item) => item.step === step) + 1;
