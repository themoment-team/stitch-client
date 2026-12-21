import type { GridSize } from "@/types";

/**
 * 대결 캔버스 크기. 두 사람이 같은 크기로 그려야 공정하고,
 * 제한 시간이 짧아 칸이 많으면 채우지 못하므로 가장 작은 크기로 둠
 */
export const BATTLE_GRID_SIZE: GridSize = 16;

/** 그리기 제한 시간(초) */
export const BATTLE_DRAW_SECONDS = 60;

/** 주제를 보여주고 그리기를 시작하기까지의 시간(초). 두 사람이 주제를 읽고 준비하는 시간 */
export const BATTLE_TOPIC_REVEAL_SECONDS = 5;

/** 방 코드 자릿수 */
export const BATTLE_CODE_LENGTH = 4;

/** 상대가 들어오지 않으면 방을 닫기까지의 시간(초) */
export const BATTLE_WAITING_TTL_SECONDS = 10 * 60;

/**
 * 종료 시각이 지난 뒤에도 제출을 받아 주는 시간(초)
 * 자동 제출은 종료 시각에 보내지만, 네트워크가 느리거나 다시 보내는 동안 늦게 도착할 수 있음
 */
export const BATTLE_SUBMIT_GRACE_SECONDS = 5;

/** 방 상태를 다시 받아오는 간격(ms). 두 명뿐이라 짧게 잡아도 부담이 적음 */
export const BATTLE_POLL_MS = 1000;

/** 대결 진행 단계. 단계 표시에 씀 */
export const BATTLE_STEPS = [
  { title: "연결" },
  { title: "주제 공개" },
  { title: "그리기" },
  { title: "AI 채점" },
  { title: "결과" },
] as const;

/**
 * 무작위로 고르는 대결 주제
 * 16칸에 짧은 시간 안에 그릴 수 있도록 모양이 단순하고 누구나 아는 것만 넣고,
 * 저작권이 있는 캐릭터는 넣지 않음
 */
export const BATTLE_TOPICS = [
  "고양이",
  "강아지",
  "토끼",
  "물고기",
  "병아리",
  "펭귄",
  "곰",
  "개구리",
  "사과",
  "딸기",
  "수박",
  "바나나",
  "아이스크림",
  "햄버거",
  "케이크",
  "도넛",
  "꽃",
  "나무",
  "해",
  "달",
  "별",
  "구름",
  "무지개",
  "하트",
  "집",
  "자동차",
  "로켓",
  "우산",
  "왕관",
  "선물 상자",
] as const;
