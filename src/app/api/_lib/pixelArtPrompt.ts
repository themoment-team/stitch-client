import type { GridSize } from "@/types";

/** AI 결과 이미지 한 변의 길이(openaiImage의 size와 같음), 한 칸이 몇 px인지 알려줄 때 사용 */
const OUTPUT_IMAGE_SIZE = 1024;

// 작은 캔버스는 세부 묘사가 뭉개지므로 단순하게, 클수록 명암과 디테일을 더 넣도록 크기별로 스타일을 나눔
export const getPixelArtStyle = (size: GridSize) => {
  if (size <= 20) return "Very simple: bold silhouette, 3 to 6 colors, only essential features (e.g. dot eyes).";
  if (size <= 40) return "16-bit style: clear features, simple highlight and shadow, 6 to 12 colors.";
  return "Detailed 16-bit style: clear features, highlights and shading with a few tones, small details, 8 to 16 colors.";
};

// 결과는 imageToPixels에서 칸마다 대표 색 하나로 줄이므로
// 여백 없이 캔버스 전체를 같은 격자로 채우고, 칸 경계에 맞춰 그려야 형태가 어긋나지 않음
export const getPixelGridRule = (size: GridSize) =>
  `The grid fills the whole image with no margin: each pixel is a square block about ${Math.round(OUTPUT_IMAGE_SIZE / size)}px wide of one flat color. No anti-aliasing or gradients. Transparent background, no shadow.`;
