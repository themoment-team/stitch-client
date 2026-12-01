import { AI_IMAGE_INPUT_MAX_SIZE } from "@/constants";
import { consumeQuota, tooManyRequests } from "@/server/rateLimit";
import type { GridSize } from "@/types";
import { requestOpenAIImage } from "../_lib/openaiImage";
import { getPixelArtStyle, getPixelGridRule } from "../_lib/pixelArtPrompt";
import { readImageBody } from "../_lib/readImageBody";

/** 한 변 AI_IMAGE_INPUT_MAX_SIZE px로 줄인 사진 PNG는 보통 수백 KB라, 무늬가 많은 사진까지 고려해 넉넉히 잡음 */
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

// 검색·업로드한 사진은 배경과 색이 복잡해 그대로 줄이면 흐린 사진처럼 보이므로,
// 대상만 남겨 따라 그리기 좋은 도트 그림으로 다시 그리도록 요청
const buildPrompt = (size: GridSize) =>
  `This is a photo or illustration a user picked to trace (max ${AI_IMAGE_INPUT_MAX_SIZE}px, white where it was transparent or padded). Redraw its main subject as a cute, high-quality ${size}x${size} pixel art sticker.
- Keep the subject recognizable: its pose, shapes and main colors. Simplify details that do not fit the grid.
- Leave out the background, other objects and any text.
- ${getPixelArtStyle(size)} Dark outline, subject centered and filling most of the grid.
- ${getPixelGridRule(size)}`;

/**
 * 사용자가 고른 사진·그림을 AI가 캔버스 크기의 도트 그림으로 다시 그림
 * 브라우저에서 사진을 직접 도트로 바꾸는 계산이 무거워 화면이 멈칫하므로 AI에 맡기고,
 * 거절·실패하면 클라이언트가 Web Worker에서 직접 변환함
 * 실패해도 사용자에게 드러나지 않아 반복 호출로 도안·다듬기 몫까지 쓰지 않도록, 한도를 따로(aiImage) 셈
 */
export async function POST(request: Request) {
  const parsed = await readImageBody(request, MAX_IMAGE_BYTES);
  if ("error" in parsed) return parsed.error;
  const { image, size } = parsed;

  if (!(await consumeQuota("aiImage", request))) return tooManyRequests();

  return requestOpenAIImage("edits", { prompt: buildPrompt(size), image });
}
