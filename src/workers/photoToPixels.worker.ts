import type { GridSize, Pixels } from "@/types";
import { photoToPixels } from "@/utils/photoToPixels";

export interface PhotoToPixelsRequest {
  blob: Blob;
  size: GridSize;
}

/** 읽지 못하는 이미지면 pixels 없이 error만 보냄 */
export type PhotoToPixelsResponse = { pixels: Pixels } | { error: true };

// 사진을 도트로 바꾸는 계산(대상 찾기·배경 지우기·색 줄이기)이 무거워, 메인 스레드에서 돌리면 화면이 멈칫함
self.addEventListener("message", async (event: MessageEvent<PhotoToPixelsRequest>) => {
  const { blob, size } = event.data;
  let response: PhotoToPixelsResponse;
  try {
    response = { pixels: await photoToPixels(blob, size) };
  } catch {
    response = { error: true };
  }
  self.postMessage(response);
});
