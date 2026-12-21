import { leaveRoom } from "@/server/battleStore";
import { NO_STORE, readBattleToken, toBattleErrorResponse } from "../../../_lib/battleRequest";

/** 방에서 나감. 상대를 기다리던 방장이 나가면 방을 닫음 */
export async function POST(request: Request, ctx: RouteContext<"/api/battle/rooms/[id]/leave">) {
  const { id } = await ctx.params;
  try {
    await leaveRoom(id, readBattleToken(request));
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (error) {
    return toBattleErrorResponse(error, "방에서 나가지 못했어요.");
  }
}
