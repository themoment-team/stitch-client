import { BattleError } from "@/server/battleStore";

/** 참가자 확인용 토큰을 담는 헤더. 방에 들어갈 때 받은 토큰을 이후 모든 요청에 붙임 */
const TOKEN_HEADER = "x-battle-token";

export const readBattleToken = (request: Request) => request.headers.get(TOKEN_HEADER)?.trim() ?? "";

/** 방 상태는 계속 바뀌므로 브라우저·CDN 어디에도 캐시하지 않음 */
export const NO_STORE = { "Cache-Control": "no-store" };

/** BattleError는 메시지를 그대로 돌려주고, 그 밖의 오류는 기록만 하고 일반 메시지로 답함 */
export const toBattleErrorResponse = (error: unknown, fallbackMessage: string) => {
  if (error instanceof BattleError) {
    return Response.json({ message: error.message }, { status: error.status, headers: NO_STORE });
  }
  console.error(error);
  return Response.json({ message: fallbackMessage }, { status: 500, headers: NO_STORE });
};
