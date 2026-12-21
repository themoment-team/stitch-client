import { createRoom } from "@/server/battleStore";
import { consumeQuota, tooManyRequests } from "@/server/rateLimit";
import { NO_STORE, toBattleErrorResponse } from "../_lib/battleRequest";

/** 방을 만들고 방장으로 입장. 방마다 AI 채점 비용이 들므로 요청 한도를 씀 */
export async function POST(request: Request) {
  if (!(await consumeQuota("battle", request))) return tooManyRequests();

  try {
    const { session, room } = await createRoom();
    return Response.json({ ...session, room }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return toBattleErrorResponse(error, "방을 만들지 못했어요.");
  }
}
