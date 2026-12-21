import { BATTLE_CODE_LENGTH } from "@/constants";
import { joinRoom } from "@/server/battleStore";
import { readJsonBody } from "../../../_lib/readJsonBody";
import { NO_STORE, toBattleErrorResponse } from "../../_lib/battleRequest";

const MAX_BODY_BYTES = 1024;
const CODE_PATTERN = new RegExp(`^\\d{${BATTLE_CODE_LENGTH}}$`);

/** 코드로 방에 들어감. 들어가는 순간 주제와 그리기 시작·종료 시각이 정해짐 */
export async function POST(request: Request) {
  const parsed = await readJsonBody(request, MAX_BODY_BYTES);
  if ("error" in parsed) return parsed.error;
  const body = parsed.body as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!CODE_PATTERN.test(code)) {
    return Response.json({ message: `방 코드는 숫자 ${BATTLE_CODE_LENGTH}자리예요.` }, { status: 400, headers: NO_STORE });
  }

  try {
    const { session, room } = await joinRoom(code);
    return Response.json({ ...session, room }, { headers: NO_STORE });
  } catch (error) {
    return toBattleErrorResponse(error, "방에 들어가지 못했어요.");
  }
}
