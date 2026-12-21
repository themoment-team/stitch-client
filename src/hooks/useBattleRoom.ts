import { useCallback, useEffect, useRef, useState } from "react";
import { BattleRequestError, fetchBattleRoom } from "@/apis";
import { BATTLE_POLL_MS } from "@/constants";
import type { BattleRoomState, BattleSession, BattleStatus } from "@/types";

/** 더 바뀌지 않는 상태. 여기에 이르면 더 묻지 않음 */
const FINAL_STATUSES: BattleStatus[] = ["finished", "failed", "cancelled"];

export type BattleRoomError = "notFound" | "network";

/**
 * 방 상태를 주기적으로 받아오고, 서버 시계와 내 시계의 차이(clockOffset = 서버 - 나)를 잼
 * 두 노트북의 시계가 몇 초씩 어긋나 있어도 서버 시각 기준의 시작·종료 시각을 같은 순간으로 맞추기 위함
 * 왕복 시간이 짧았던 응답일수록 오차가 작으므로, 지금까지 가장 짧았던 응답의 측정값을 씀
 */
export const useBattleRoom = (session: BattleSession, initialRoom: BattleRoomState | null) => {
  const [room, setRoom] = useState<BattleRoomState | null>(initialRoom);
  const [clockOffset, setClockOffset] = useState(0);
  const [error, setError] = useState<BattleRoomError | null>(null);
  const bestRoundTripRef = useRef(Number.POSITIVE_INFINITY);

  const refresh = useCallback(async () => {
    const sentAt = Date.now();
    try {
      const next = await fetchBattleRoom(session);
      const receivedAt = Date.now();
      const roundTrip = receivedAt - sentAt;
      if (roundTrip < bestRoundTripRef.current) {
        bestRoundTripRef.current = roundTrip;
        // 서버가 응답을 만든 순간을 왕복의 한가운데로 봄
        setClockOffset(next.serverNow - (sentAt + receivedAt) / 2);
      }
      setRoom(next);
      setError(null);
      return next;
    } catch (requestError) {
      setError(requestError instanceof BattleRequestError && requestError.status === 404 ? "notFound" : "network");
      return null;
    }
  }, [session]);

  const status = room?.status;
  const isFinal = status !== undefined && FINAL_STATUSES.includes(status);
  const isNotFound = error === "notFound";

  useEffect(() => {
    if (isFinal || isNotFound) return;

    let timerId: ReturnType<typeof setTimeout>;
    let isActive = true;
    // 앞 요청이 끝난 뒤 다음 요청을 예약해, 응답이 느려도 요청이 겹겹이 쌓이지 않게 함
    const poll = async () => {
      await refresh();
      if (isActive) timerId = setTimeout(poll, BATTLE_POLL_MS);
    };
    poll();

    return () => {
      isActive = false;
      clearTimeout(timerId);
    };
  }, [refresh, isFinal, isNotFound]);

  return { room, clockOffset, error, refresh };
};
