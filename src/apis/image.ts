import { AI_IMAGE_INPUT_MAX_SIZE } from "@/constants";
import type { GridSize, Pixels } from "@/types";
import { imageToPixels, isEmptyPixels } from "@/utils";
import type { PhotoToPixelsRequest, PhotoToPixelsResponse } from "@/workers/photoToPixels.worker";
import { ImageTooLargeError, ImageUnsupportedError, RateLimitError } from "./errors";
import { readImageResponse } from "./imageResponse";

/** 업로드·붙여넣기한 파일이나, 검색 창에서 끌어다 놓은 이미지 주소 */
export type ImageSource = Blob | string;

const DATA_IMAGE_PREFIX = "data:image/";

/** 투명한 부분은 AI가 검은색으로 읽으므로 흰 배경을 깔아서 보냄 (convert와 같은 이유) */
const AI_INPUT_BACKGROUND = "#ffffff";

/** 다른 사이트의 이미지는 캔버스에서 읽을 수 없으므로 서버를 거쳐 받아옴 */
const fetchRemoteImage = async (url: string) => {
  const response = await fetch("/api/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  if (response.status === 413) throw new ImageTooLargeError();
  if (response.status === 429) throw new RateLimitError();
  if (response.status === 400 || response.status === 415) throw new ImageUnsupportedError();
  if (!response.ok) throw new Error(`이미지 요청 실패: ${response.status}`);
  return response.blob();
};

/** 구글 이미지 검색 결과의 앞쪽 썸네일은 주소가 아니라 data URL로 들어 있어 서버를 거치지 않고 바로 읽음 */
const toBlob = async (source: ImageSource) => {
  if (typeof source !== "string") return source;
  if (source.startsWith(DATA_IMAGE_PREFIX)) return (await fetch(source)).blob();
  return fetchRemoteImage(source);
};

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** AI에 보낼 수 있도록 한 변이 AI_IMAGE_INPUT_MAX_SIZE 이하인 흰 배경 PNG로 줄임 */
const toAIInput = async (image: ImageBitmap) => {
  const scale = Math.min(1, AI_IMAGE_INPUT_MAX_SIZE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("캔버스를 사용할 수 없습니다.");
  context.fillStyle = AI_INPUT_BACKGROUND;
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, width, height);
  return blobToDataUrl(await canvas.convertToBlob({ type: "image/png" }));
};

const requestAIConvert = async (image: string, size: GridSize) => {
  const response = await fetch("/api/image-convert", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image, size }),
  });

  return imageToPixels(await readImageResponse(response), size);
};

/** AI를 쓸 수 없을 때 브라우저에서 직접 변환. 계산이 무거워 화면이 멈추지 않도록 Web Worker에서 돌림 */
const convertInWorker = (blob: Blob, size: GridSize) =>
  new Promise<Pixels>((resolve, reject) => {
    const worker = new Worker(new URL("../workers/photoToPixels.worker.ts", import.meta.url), { type: "module" });

    worker.addEventListener("message", (event: MessageEvent<PhotoToPixelsResponse>) => {
      worker.terminate();
      // 이미지라고 해도 깨졌거나 브라우저가 읽지 못하는 형식이면 그릴 수 없음
      if ("error" in event.data) reject(new ImageUnsupportedError());
      else resolve(event.data.pixels);
    });
    worker.addEventListener("error", (event) => {
      worker.terminate();
      reject(event.error ?? new Error("이미지 변환 작업을 실행하지 못했습니다."));
    });
    worker.postMessage({ blob, size } satisfies PhotoToPixelsRequest);
  });

/**
 * 이미지를 캔버스 크기의 도트 그림으로 변환
 * 먼저 AI가 도트 그림으로 다시 그리고, AI가 거절(캐릭터 저작권 등)하거나 실패하면 브라우저에서 직접 변환함
 * 서버를 거쳐야 하는 주소만 이미지 요청 한도를 쓰며, 그 한도를 넘은 경우만 RateLimitError로 알림
 */
export const convertImageToPixels = async (source: ImageSource, size: GridSize): Promise<Pixels> => {
  const blob = await toBlob(source);
  if (!blob.type.startsWith("image/")) throw new ImageUnsupportedError();

  // 읽을 수 없는 이미지는 AI에 보내기 전에 걸러 비용을 쓰지 않음
  const image = await createImageBitmap(blob).catch(() => {
    throw new ImageUnsupportedError();
  });

  try {
    const pixels = await requestAIConvert(await toAIInput(image), size);
    // AI가 빈 이미지를 돌려주면 도안이 깔리지 않으므로 직접 변환한 결과를 씀
    if (!isEmptyPixels(pixels)) return pixels;
  } catch (error) {
    console.warn("AI 이미지 변환에 실패해 직접 변환합니다.", error);
  } finally {
    image.close();
  }

  return convertInWorker(blob, size);
};
