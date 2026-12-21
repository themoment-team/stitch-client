import { after } from "next/server";
import { runJudging, submitDrawing } from "@/server/battleStore";
import { readJsonBody } from "../../../../_lib/readJsonBody";
import { NO_STORE, readBattleToken, toBattleErrorResponse } from "../../../_lib/battleRequest";

/** 64×64 그림의 칸 4,096개가 모두 색(약 10바이트)이어도 약 41KB라 넉넉히 잡음 */
const MAX_BODY_BYTES = 64 * 1024;

/** 그림 제출. 두 사람이 모두 내면 마감을 기다리지 않고 응답 뒤 바로 채점함 */
export async function POST(request: Request, ctx: RouteContext<"/api/battle/rooms/[id]/submission">) {
  const { id } = await ctx.params;
  const parsed = await readJsonBody(request, MAX_BODY_BYTES);
  if ("error" in parsed) return parsed.error;
  const body = parsed.body as { pixels?: unknown } | null;

  try {
    const { bothSubmitted } = await submitDrawing(id, readBattleToken(request), body?.pixels);
    if (bothSubmitted) after(() => runJudging(id));
    return Response.json({ submitted: true }, { headers: NO_STORE });
  } catch (error) {
    return toBattleErrorResponse(error, "그림을 제출하지 못했어요.");
  }
}
