import { after } from "next/server";
import { getRoomState, runJudging } from "@/server/battleStore";
import { NO_STORE, readBattleToken, toBattleErrorResponse } from "../../_lib/battleRequest";

/**
 * 참가자가 주기적으로 불러 가는 방 상태
 * 마감이 지났는데 제출이 다 오지 않았거나 채점이 멈췄으면, 응답을 먼저 보내고 이어서 채점함
 */
export async function GET(request: Request, ctx: RouteContext<"/api/battle/rooms/[id]">) {
  const { id } = await ctx.params;
  try {
    const { room, shouldJudge } = await getRoomState(id, readBattleToken(request));
    if (shouldJudge) after(() => runJudging(id));
    return Response.json(room, { headers: NO_STORE });
  } catch (error) {
    return toBattleErrorResponse(error, "방 상태를 불러오지 못했어요.");
  }
}
