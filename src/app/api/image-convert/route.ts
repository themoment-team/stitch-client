import { AI_IMAGE_INPUT_MAX_SIZE } from "@/constants";
import { consumeQuota, tooManyRequests } from "@/server/rateLimit";
import type { GridSize } from "@/types";
import { isGridSize, requestOpenAIImage } from "../_lib/openaiImage";
import { getPixelArtStyle, getPixelGridRule } from "../_lib/pixelArtPrompt";
import { payloadTooLarge, readJsonBody } from "../_lib/readJsonBody";

const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
/** 한 변 AI_IMAGE_INPUT_MAX_SIZE px로 줄인 사진 PNG는 보통 수백 KB라, 무늬가 많은 사진까지 고려해 넉넉히 잡음 */
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
/** MAX_IMAGE_BYTES를 base64로 바꾼 길이. 디코딩하기 전에 문자열 길이로 먼저 거름 */
const MAX_BASE64_LENGTH = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
/** 이미지(data URL)와 캔버스 크기를 담은 JSON 본문의 최대 크기 */
const MAX_BODY_BYTES = PNG_DATA_URL_PREFIX.length + MAX_BASE64_LENGTH + 1024;

// 검색·업로드한 사진은 배경과 색이 복잡해 그대로 줄이면 흐린 사진처럼 보이므로,
// 대상만 남겨 따라 그리기 좋은 도트 그림으로 다시 그리도록 요청
const buildPrompt = (size: GridSize) =>
  `This is a photo or illustration a user picked to trace (max ${AI_IMAGE_INPUT_MAX_SIZE}px, white where it was transparent). Redraw its main subject as a cute, high-quality ${size}x${size} pixel art sticker.
- Keep the subject recognizable: its pose, shapes and main colors. Simplify details that do not fit the grid.
- Leave out the background, other objects and any text.
- ${getPixelArtStyle(size)} Dark outline, subject centered and filling most of the grid.
- ${getPixelGridRule(size)}`;

/**
 * 사용자가 고른 사진·그림을 AI가 캔버스 크기의 도트 그림으로 다시 그림
 * 브라우저에서 사진을 직접 도트로 바꾸는 계산이 무거워 화면이 멈칫하므로 AI에 맡기고,
 * 거절·실패하면 클라이언트가 Web Worker에서 직접 변환함
 */
export async function POST(request: Request) {
  const parsed = await readJsonBody(request, MAX_BODY_BYTES);
  if ("error" in parsed) return parsed.error;
  const body = parsed.body as { image?: unknown; size?: unknown } | null;
  const image = typeof body?.image === "string" ? body.image : "";
  const size = body?.size;

  if (!image.startsWith(PNG_DATA_URL_PREFIX)) {
    return Response.json({ message: "이미지가 올바르지 않습니다." }, { status: 400 });
  }
  if (!isGridSize(size)) {
    return Response.json({ message: "캔버스 크기가 올바르지 않습니다." }, { status: 400 });
  }

  const base64 = image.slice(PNG_DATA_URL_PREFIX.length);
  if (base64.length > MAX_BASE64_LENGTH) return payloadTooLarge();

  const buffer = Buffer.from(base64, "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    return Response.json({ message: "이미지가 너무 큽니다." }, { status: 413 });
  }

  if (!(await consumeQuota("ai", request))) return tooManyRequests();

  return requestOpenAIImage("edits", {
    prompt: buildPrompt(size),
    image: new Blob([buffer], { type: "image/png" }),
  });
}
