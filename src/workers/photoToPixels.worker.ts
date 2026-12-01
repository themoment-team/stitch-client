import type { GridSize, Pixels } from "@/types";
import { photoToPixels } from "@/utils/photoToPixels";

export interface PhotoToPixelsRequest {
  id: number;
  /** 메인 스레드에서 이미 읽어 둔 이미지를 그대로 넘겨받음(transfer). 다 쓰면 여기서 닫음 */
  image: ImageBitmap;
  size: GridSize;
}

/** 어떤 요청의 결과인지 id로 구분함. 변환하지 못하면 pixels 없이 error만 보냄 */
export type PhotoToPixelsResponse = { id: number } & ({ pixels: Pixels } | { error: true });

// 사진을 도트로 바꾸는 계산(대상 찾기·배경 지우기·색 줄이기)이 무거워, 메인 스레드에서 돌리면 화면이 멈칫함
self.addEventListener("message", (event: MessageEvent<PhotoToPixelsRequest>) => {
  const { id, image, size } = event.data;
  let response: PhotoToPixelsResponse;
  try {
    response = { id, pixels: photoToPixels(image, size) };
  } catch (error) {
    console.error(error);
    response = { id, error: true };
  } finally {
    image.close();
  }
  self.postMessage(response);
});
