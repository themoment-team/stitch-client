import { consumeQuota, tooManyRequests } from "@/server/rateLimit";
import type { GridSize } from "@/types";
import { isGridSize, requestOpenAIImage } from "../_lib/openaiImage";
import { getPixelArtStyle, getPixelGridRule } from "../_lib/pixelArtPrompt";
import { payloadTooLarge, readJsonBody } from "../_lib/readJsonBody";

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
/** 960px로 키운 픽셀 그림은 수십 KB라 넉넉히 잡아도 1MB면 충분 */
const MAX_IMAGE_BYTES = 1024 * 1024;
/** MAX_IMAGE_BYTES를 base64로 바꾼 길이. 디코딩하기 전에 문자열 길이로 먼저 거름 */
const MAX_BASE64_LENGTH = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
/** 이미지(data URL)와 캔버스 크기를 담은 JSON 본문의 최대 크기 */
const MAX_BODY_BYTES = PNG_DATA_URL_PREFIX.length + MAX_BASE64_LENGTH + 1024;

// 형태를 그대로 두고 다듬게 하면 윤곽선만 덧붙이고 끝나므로,
// 그림을 스케치로 보고 무엇을 그리려 했는지 파악해 완성된 그림으로 다시 그리도록 요청
// (미완성 그림은 형태를 보완해 완성하고, 이미 완성된 그림은 더 높은 퀄리티로 끌어올림)
const buildPrompt = (size: GridSize) =>
  `This is a user's rough ${size}x${size} pixel drawing on a white background. Figure out what they meant to draw and redraw it as a finished, cute, high-quality ${size}x${size} pixel art sticker.
- If it is rough or incomplete, fix the proportions and add missing parts (eyes, ears, legs...). Do not just trace it or add an outline around it.
- If it is already finished, keep the design and raise the quality.
- Keep the subject, pose and main colors; shape, size and position may change. No unrelated objects or text.
- White outside the subject is background; white inside it (e.g. a white rabbit) stays white.
- ${getPixelArtStyle(size)} Dark outline, subject centered and filling most of the grid.
- ${getPixelGridRule(size)}`;

export async function POST(request: Request) {
  const parsed = await readJsonBody(request, MAX_BODY_BYTES);
  if ("error" in parsed) return parsed.error;
  const body = parsed.body as { image?: unknown; size?: unknown } | null;
  const image = typeof body?.image === "string" ? body.image : "";
  const size = body?.size;

  if (!image.startsWith(PNG_DATA_URL_PREFIX)) {
    return Response.json({ message: "그림 이미지가 올바르지 않습니다." }, { status: 400 });
  }
  if (!isGridSize(size)) {
    return Response.json({ message: "캔버스 크기가 올바르지 않습니다." }, { status: 400 });
  }

  const base64 = image.slice(PNG_DATA_URL_PREFIX.length);
  if (base64.length > MAX_BASE64_LENGTH) return payloadTooLarge();

  const buffer = Buffer.from(base64, "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    return Response.json({ message: "그림 이미지가 너무 큽니다." }, { status: 413 });
  }

  if (!(await consumeQuota("ai", request))) return tooManyRequests();

  return requestOpenAIImage("edits", {
    prompt: buildPrompt(size),
    image: new Blob([buffer], { type: "image/png" }),
  });
}
