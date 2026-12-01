import type { GridSize } from "@/types";
import { isGridSize } from "./openaiImage";
import { payloadTooLarge, readJsonBody } from "./readJsonBody";

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
/** PNG 파일은 항상 이 8바이트로 시작함. 아닌 데이터는 AI에 보내도 실패하므로 한도를 쓰기 전에 거름 */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isPng = (buffer: Buffer) =>
  buffer.byteLength > PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, index) => buffer[index] === byte);

/**
 * { image: PNG data URL, size } 본문을 읽고 검사함 (AI로 이미지를 다시 그리는 API들이 같이 씀)
 * 비용이 나가는 AI 호출과 한도 차감 전에, 보낼 수 없는 요청을 모두 여기서 거름
 */
export const readImageBody = async (
  request: Request,
  maxImageBytes: number,
): Promise<{ image: Blob; size: GridSize } | { error: Response }> => {
  /** maxImageBytes를 base64로 바꾼 길이. 디코딩하기 전에 문자열 길이로 먼저 거름 */
  const maxBase64Length = Math.ceil(maxImageBytes / 3) * 4;
  /** 이미지(data URL)와 캔버스 크기를 담은 JSON 본문의 최대 크기 */
  const maxBodyBytes = PNG_DATA_URL_PREFIX.length + maxBase64Length + 1024;

  const parsed = await readJsonBody(request, maxBodyBytes);
  if ("error" in parsed) return parsed;
  const body = parsed.body as { image?: unknown; size?: unknown } | null;
  const image = typeof body?.image === "string" ? body.image : "";
  const size = body?.size;

  if (!image.startsWith(PNG_DATA_URL_PREFIX)) {
    return { error: Response.json({ message: "이미지가 올바르지 않습니다." }, { status: 400 }) };
  }
  if (!isGridSize(size)) {
    return { error: Response.json({ message: "캔버스 크기가 올바르지 않습니다." }, { status: 400 }) };
  }

  const base64 = image.slice(PNG_DATA_URL_PREFIX.length);
  if (base64.length > maxBase64Length) return { error: payloadTooLarge() };

  const buffer = Buffer.from(base64, "base64");
  if (buffer.byteLength > maxImageBytes) {
    return { error: Response.json({ message: "이미지가 너무 큽니다." }, { status: 413 }) };
  }
  if (!isPng(buffer)) {
    return { error: Response.json({ message: "이미지가 올바르지 않습니다." }, { status: 400 }) };
  }

  return { image: new Blob([buffer], { type: "image/png" }), size };
};
