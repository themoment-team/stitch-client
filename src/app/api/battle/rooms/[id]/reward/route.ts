import { claimReward } from "@/server/battleStore";
import { NO_STORE, readBattleToken, toBattleErrorResponse } from "../../../_lib/battleRequest";

/** 승자인지 확인하고, 출력 단계(AI 다듬기·인쇄·QR 저장)에서 쓸 원본 그림을 돌려줌 */
export async function POST(request: Request, ctx: RouteContext<"/api/battle/rooms/[id]/reward">) {
  const { id } = await ctx.params;
  try {
    const drawing = await claimReward(id, readBattleToken(request));
    return Response.json({ drawing }, { headers: NO_STORE });
  } catch (error) {
    return toBattleErrorResponse(error, "출력 권한을 확인하지 못했어요.");
  }
}
