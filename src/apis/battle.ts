import type { BattleRoomState, BattleSession, Drawing, Pixels } from "@/types";
import { RateLimitError } from "./errors";

/** 대결 API가 거절한 요청. status로 원인을 구분하고 message는 화면에 그대로 보여줄 수 있음 */
export class BattleRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface JoinResponse extends BattleSession {
  room: BattleRoomState;
}

const requestBattle = async <T>(
  path: string,
  { method = "GET", session, body }: { method?: "GET" | "POST"; session?: BattleSession; body?: unknown } = {},
): Promise<T> => {
  const response = await fetch(path, {
    method,
    headers: {
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...(session && { "x-battle-token": session.token }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (response.status === 429) throw new RateLimitError();
  if (!response.ok) {
    const { message }: { message?: string } = await response.json().catch(() => ({}));
    throw new BattleRequestError(response.status, message ?? "요청을 처리하지 못했어요.");
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};

const roomPath = ({ roomId }: BattleSession) => `/api/battle/rooms/${encodeURIComponent(roomId)}`;

/** 방을 만들고 방장으로 입장 */
export const createBattleRoom = () =>
  requestBattle<JoinResponse>("/api/battle/rooms", { method: "POST" }).then(({ room, ...session }) => ({
    session,
    room,
  }));

/** 코드로 방에 입장 */
export const joinBattleRoom = (code: string) =>
  requestBattle<JoinResponse>("/api/battle/rooms/join", { method: "POST", body: { code } }).then(
    ({ room, ...session }) => ({ session, room }),
  );

/** 방 상태를 받아옴 */
export const fetchBattleRoom = (session: BattleSession) =>
  requestBattle<BattleRoomState>(roomPath(session), { session });

/** 그림 제출. 이미 냈으면 서버가 성공으로 답하므로 다시 보내도 됨 */
export const submitBattleDrawing = (session: BattleSession, pixels: Pixels) =>
  requestBattle<{ submitted: true }>(`${roomPath(session)}/submission`, { method: "POST", session, body: { pixels } });

/** 승자인지 서버에서 확인하고, 출력에 쓸 원본 그림을 받음 */
export const claimBattleReward = (session: BattleSession) =>
  requestBattle<{ drawing: Drawing }>(`${roomPath(session)}/reward`, { method: "POST", session }).then(
    ({ drawing }) => drawing,
  );

/** 방에서 나감 (기다리던 방장이 나가면 방이 닫힘) */
export const leaveBattleRoom = (session: BattleSession) =>
  requestBattle<void>(`${roomPath(session)}/leave`, { method: "POST", session });
