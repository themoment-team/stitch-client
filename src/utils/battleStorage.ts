import type { BattleSession, Pixels } from "@/types";

/**
 * 같이 하기 도중 새로고침해도 같은 방으로 돌아오도록 참가자 정보와 그리던 그림을 탭(sessionStorage)에 보관
 * 탭마다 따로 저장되므로 한 노트북에서 두 탭으로 테스트해도 서로 섞이지 않음
 */

const SESSION_KEY = "stitch-battle-session";
const DRAWING_KEY_PREFIX = "stitch-battle-drawing-";
/** 서버가 받는 칸 색 형식(drawingStore의 isValidDrawing과 같음). 다르면 제출이 계속 거절되므로 복원하지 않음 */
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

const readJson = (key: string): unknown => {
  try {
    const value = sessionStorage.getItem(key);
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
};

// 저장 공간이 꽉 찼거나 막혀 있어도 대결은 계속할 수 있으므로 저장 실패는 무시함
const writeJson = (key: string, value: unknown) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

export const readBattleSession = (): BattleSession | null => {
  const value = readJson(SESSION_KEY) as Partial<BattleSession> | null;
  return typeof value?.roomId === "string" && typeof value.token === "string"
    ? { roomId: value.roomId, token: value.token }
    : null;
};

export const saveBattleSession = (session: BattleSession) => writeJson(SESSION_KEY, session);

/** 참가자 정보와 그리던 그림을 모두 지움 */
export const clearBattleSession = () => {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith(DRAWING_KEY_PREFIX))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {}
};

/** 그리던 그림. 크기가 다르거나 색 형식이 깨졌으면 null (빈 캔버스로 시작) */
export const readBattleDrawing = (roomId: string, cellCount: number): Pixels | null => {
  const value = readJson(DRAWING_KEY_PREFIX + roomId);
  return Array.isArray(value) &&
    value.length === cellCount &&
    value.every((pixel) => pixel === null || (typeof pixel === "string" && HEX_COLOR_PATTERN.test(pixel)))
    ? (value as Pixels)
    : null;
};

export const saveBattleDrawing = (roomId: string, pixels: Pixels) => writeJson(DRAWING_KEY_PREFIX + roomId, pixels);
