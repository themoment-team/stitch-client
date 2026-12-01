import { consumeQuota, tooManyRequests } from "@/server/rateLimit";
import type { GridSize } from "@/types";
import { requestOpenAIImage } from "../_lib/openaiImage";
import { getPixelArtStyle, getPixelGridRule } from "../_lib/pixelArtPrompt";
import { readImageBody } from "../_lib/readImageBody";

/** 960px로 키운 픽셀 그림은 수십 KB라 넉넉히 잡아도 1MB면 충분 */
const MAX_IMAGE_BYTES = 1024 * 1024;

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
  const parsed = await readImageBody(request, MAX_IMAGE_BYTES);
  if ("error" in parsed) return parsed.error;
  const { image, size } = parsed;

  if (!(await consumeQuota("ai", request))) return tooManyRequests();

  return requestOpenAIImage("edits", { prompt: buildPrompt(size), image });
}
