import type { Drawing, GridSize } from "./pixel";

/** 방을 만든 사람(host)과 코드로 들어온 사람(guest) */
export type BattleRole = "host" | "guest";

/**
 * 대결 방의 진행 상태
 * waiting(상대 기다림) → playing(주제 공개·그리기) → judging(AI 채점) → finished(결과)
 * 채점을 여러 번 실패하면 failed, 방장이 나가거나 기다리는 시간이 지나면 cancelled
 */
export type BattleStatus = "waiting" | "playing" | "judging" | "finished" | "failed" | "cancelled";

/** 참가자 한 명의 채점 결과 */
export interface BattleEntry {
  drawing: Drawing;
  /** 0~100점 */
  score: number;
  /** AI의 한 줄 평 */
  comment: string;
}

export interface BattleResult {
  /** null이면 무승부 (둘 다 아무것도 그리지 않은 경우) */
  winner: BattleRole | null;
  host: BattleEntry;
  guest: BattleEntry;
}

/** 방에 들어온 참가자 한 명에게 보여주는 방 상태. 상대의 그림은 결과가 나온 뒤에만 담김 */
export interface BattleRoomState {
  id: string;
  code: string;
  /** 이 상태를 받는 참가자의 역할 */
  role: BattleRole;
  status: BattleStatus;
  size: GridSize;
  /** 그리기 제한 시간(초) */
  duration: number;
  /** 상대가 들어오기 전에는 null */
  topic: string | null;
  /** 그리기 시작·종료 시각 (서버 시계 기준 타임스탬프). 상대가 들어오기 전에는 null */
  startsAt: number | null;
  endsAt: number | null;
  /** 역할별 제출 여부 */
  submitted: Record<BattleRole, boolean>;
  /** finished일 때만 있음 */
  result: BattleResult | null;
  /** 응답을 만든 순간의 서버 시각. 클라이언트가 자기 시계와의 차이를 보정하는 데 씀 */
  serverNow: number;
}

/** 방에 다시 요청할 때 쓰는 참가자 정보. 새로고침해도 이어서 하도록 탭에 보관함 */
export interface BattleSession {
  roomId: string;
  token: string;
}
