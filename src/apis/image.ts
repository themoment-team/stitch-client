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

/**
 * AI에 보낼 수 있도록 한 변이 AI_IMAGE_INPUT_MAX_SIZE 이하인 흰 배경 정사각 PNG로 줄임
 * 배너처럼 비율이 극단적인 이미지는 짧은 변이 몇 px만 남아 AI가 형태를 알아보지 못하므로, 흰 여백으로 정사각을 채움
 * (결과도 정사각이라 대상의 비율은 그대로 남음)
 */
const toAIInput = async (image: ImageBitmap) => {
  const scale = Math.min(1, AI_IMAGE_INPUT_MAX_SIZE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const side = Math.max(width, height);

  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("캔버스를 사용할 수 없습니다.");
  context.fillStyle = AI_INPUT_BACKGROUND;
  context.fillRect(0, 0, side, side);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (side - width) / 2, (side - height) / 2, width, height);
  return blobToDataUrl(await canvas.convertToBlob({ type: "image/png" }));
};

/**
 * AI 변환을 기다리는 최대 시간. 서버 타임아웃(60초)까지 기다리면 그동안 이미지를 다시 넣을 수도 없으므로,
 * 로컬 변환이라는 대안이 있는 이 기능은 더 짧게 끊고 바로 넘어감 (평소 AI 변환은 10~15초)
 */
const AI_CONVERT_TIMEOUT_MS = 30_000;

const requestAIConvert = async (image: string, size: GridSize) => {
  const response = await fetch("/api/image-convert", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image, size }),
    signal: AbortSignal.timeout(AI_CONVERT_TIMEOUT_MS),
  });

  return imageToPixels(await readImageResponse(response), size);
};

/** Worker에서 변환을 기다리는 최대 시간. 보통 1초 안에 끝나므로, 이보다 길면 멈춘 것으로 보고 끊음 */
const WORKER_TIMEOUT_MS = 15_000;

/**
 * 변환용 Worker는 하나만 만들어 재사용함 (AI 한도를 다 쓰면 이미지마다 로컬 변환을 하므로 매번 만들지 않음)
 * 멈추거나 오류가 나면 버리고, 다음 변환 때 새로 만듦
 */
let worker: Worker | null = null;
let nextRequestId = 0;

const getWorker = () => {
  worker ??= new Worker(new URL("../workers/photoToPixels.worker.ts", import.meta.url), { type: "module" });
  return worker;
};

const discardWorker = (target: Worker) => {
  target.terminate();
  if (worker === target) worker = null;
};

/**
 * AI를 쓸 수 없을 때 브라우저에서 직접 변환. 계산이 무거워 화면이 멈추지 않도록 Web Worker에서 돌림
 * 이미지는 Worker로 넘기므로(transfer) 이후 메인 스레드에서 쓰거나 닫지 않음
 * 이미지는 이미 읽을 수 있음을 확인했으므로, 여기서 나는 실패는 이미지 탓이 아닌 일반 오류로 알림
 */
const convertInWorker = (image: ImageBitmap, size: GridSize) =>
  new Promise<Pixels>((resolve, reject) => {
    const target = getWorker();
    const id = nextRequestId++;

    const cleanup = () => {
      clearTimeout(timer);
      target.removeEventListener("message", handleMessage);
      target.removeEventListener("error", handleError);
    };
    const fail = (error: Error) => {
      cleanup();
      discardWorker(target);
      reject(error);
    };
    const handleMessage = (event: MessageEvent<PhotoToPixelsResponse>) => {
      if (event.data.id !== id) return;
      cleanup();
      if ("error" in event.data) reject(new Error("이미지를 도안으로 바꾸지 못했습니다."));
      else resolve(event.data.pixels);
    };
    const handleError = (event: ErrorEvent) => {
      fail(event.error ?? new Error("이미지 변환 작업을 실행하지 못했습니다."));
    };
    const timer = setTimeout(() => fail(new Error("이미지 변환이 너무 오래 걸립니다.")), WORKER_TIMEOUT_MS);

    target.addEventListener("message", handleMessage);
    target.addEventListener("error", handleError);
    target.postMessage({ id, image, size } satisfies PhotoToPixelsRequest, [image]);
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
    if (!isEmptyPixels(pixels)) {
      image.close();
      return pixels;
    }
  } catch (error) {
    console.warn("AI 이미지 변환에 실패해 직접 변환합니다.", error);
  }

  return convertInWorker(image, size);
};
