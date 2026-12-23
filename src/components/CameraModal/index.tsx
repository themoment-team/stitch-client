import { useEffect, useId, useRef, useState } from "react";
import { PRIMARY_BUTTON_STYLES, SECONDARY_BUTTON_STYLES } from "@/constants";
import Icon from "../Icon";

interface CameraModalProps {
  /** 사용자가 고른 사진. 정사각으로 잘려 있고, 미리보기처럼 좌우가 뒤집혀 있음 */
  onCapture: (photo: Blob) => void;
  /** 닫기 버튼. 배경을 누르거나 Esc를 눌러도 같은 동작 */
  onClose: () => void;
}

type CameraStatus = "starting" | "live" | "captured" | "denied" | "unavailable" | "error";

/** 찍기를 누르고 자세를 잡을 시간(초). 부스에서는 화면을 누른 사람이 그대로 찍히는 경우가 많음 */
const COUNTDOWN_SECONDS = 3;

/** 결국 16~64칸 도안으로 줄이고 AI에도 512px로 줄여 보내므로, 이보다 크게 담을 필요가 없음 */
const PHOTO_MAX_SIZE = 1024;

const ERROR_MESSAGES: Partial<Record<CameraStatus, string>> = {
  denied: "카메라 권한이 막혀 있어요. 주소창의 카메라 아이콘에서 허용한 뒤 다시 열어주세요.",
  unavailable: "사용할 수 있는 카메라가 없어요. 카메라가 연결되어 있는지 확인해주세요.",
  error: "카메라를 켜지 못했어요. 다른 프로그램이 카메라를 쓰고 있다면 끄고 다시 열어주세요.",
};

/** 보안 연결(https)이 아닌 주소에서는 navigator.mediaDevices 자체가 없음 (타입은 늘 있다고 보므로 직접 확인) */
const canUseCamera = () => "mediaDevices" in navigator && typeof navigator.mediaDevices.getUserMedia === "function";

const getCameraErrorStatus = (error: unknown): CameraStatus => {
  if (!(error instanceof DOMException)) return "error";
  if (error.name === "NotAllowedError" || error.name === "SecurityError") return "denied";
  if (error.name === "NotFoundError" || error.name === "OverconstrainedError") return "unavailable";
  return "error";
};

/**
 * 영상의 가운데를 정사각으로 잘라 사진으로 만듦
 * 도안이 정사각이라 미리 잘라 두면 AI 변환 때 흰 여백이 붙지 않고 얼굴이 더 크게 담김
 * 미리보기를 거울처럼 보여주므로 찍은 사진도 같은 방향으로 뒤집어 보이는 그대로 남김
 */
const captureSquare = (video: HTMLVideoElement) =>
  new Promise<Blob>((resolve, reject) => {
    const side = Math.min(video.videoWidth, video.videoHeight);
    const size = Math.min(side, PHOTO_MAX_SIZE);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context || side === 0) {
      reject(new Error("카메라 화면을 읽지 못했습니다."));
      return;
    }
    context.translate(size, 0);
    context.scale(-1, 1);
    context.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, size, size);
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("사진을 만들지 못했습니다."))), "image/jpeg", 0.92);
  });

/**
 * 카메라로 사진을 찍는 모달
 * 찍은 사진을 확인하고 다시 찍을 수 있으며, 고른 사진만 onCapture로 넘김. 모달이 닫히면 카메라도 바로 끔
 */
const CameraModal = ({ onCapture, onClose }: CameraModalProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // 패널 안에서 누르기 시작해 배경에서 놓은 경우는 닫지 않도록, 누르기 시작한 곳도 배경인지 기억
  const isPressStartedOnBackdropRef = useRef(false);
  const titleId = useId();
  // 보안 연결(https)이 아니거나 카메라를 지원하지 않는 브라우저는 켜 볼 수도 없음
  // 모달은 버튼을 눌러야 열려 서버에서 그려지지 않으므로 처음부터 navigator를 확인할 수 있음
  const [status, setStatus] = useState<CameraStatus>(() => (canUseCamera() ? "starting" : "unavailable"));
  const [countdown, setCountdown] = useState<number | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // 모달이 열려 있는 동안만 카메라를 켬. 켜지기 전에 닫혀도 늦게 받은 카메라를 바로 끔
  useEffect(() => {
    if (!canUseCamera()) return;
    let stream: MediaStream | null = null;
    let isClosed = false;

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((mediaStream) => {
        if (isClosed) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = mediaStream;
        if (videoRef.current) videoRef.current.srcObject = mediaStream;
        setStatus("live");
      })
      .catch((error: unknown) => {
        if (!isClosed) setStatus(getCameraErrorStatus(error));
      });

    return () => {
      isClosed = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.url);
  }, [photo]);

  useEffect(() => {
    if (countdown === null) return;

    const timerId = setTimeout(async () => {
      if (countdown > 1) {
        setCountdown(countdown - 1);
        return;
      }
      setCountdown(null);
      const video = videoRef.current;
      if (!video) return;
      try {
        const blob = await captureSquare(video);
        setPhoto({ blob, url: URL.createObjectURL(blob) });
        setStatus("captured");
      } catch {
        setStatus("error");
      }
    }, 1000);
    return () => clearTimeout(timerId);
  }, [countdown]);

  const handleRetake = () => {
    setPhoto(null);
    setStatus("live");
  };

  const errorMessage = ERROR_MESSAGES[status];
  const isCountingDown = countdown !== null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // 패널이 dialog를 꽉 채우므로 target이 dialog 자신이면 배경(::backdrop)을 누른 것
      onPointerDown={(event) => {
        isPressStartedOnBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (isPressStartedOnBackdropRef.current && event.target === event.currentTarget) onClose();
      }}
      // Esc로 닫힐 때도 브라우저가 직접 닫지 않고 부모 상태로 닫히게 함
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-4xl bg-background p-0 text-center shadow-[12px_12px_24px_var(--neu-dark),-12px_-12px_24px_var(--neu-light)] backdrop:bg-black/30 backdrop:backdrop-blur-[2px] motion-safe:animate-pop"
    >
      <div className="flex flex-col items-center gap-5 px-6 py-8 sm:px-8">
        <h2 id={titleId} className="text-xl font-bold text-ink">
          사진 찍어서 그리기
        </h2>

        {/* 도안과 같은 정사각 틀로 보여줘, 찍히는 범위가 그대로 도안이 됨을 알 수 있게 함 */}
        <div className="relative aspect-square w-full overflow-hidden rounded-3xl bg-black/80">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            // 거울처럼 보여야 자세를 잡기 쉬움
            className={`size-full -scale-x-100 object-cover ${status === "live" ? "" : "invisible"}`}
          />
          {photo && status === "captured" && (
            // eslint-disable-next-line @next/next/no-img-element -- 방금 찍은 사진의 blob 주소라 이미지 최적화 대상이 아님
            <img src={photo.url} alt="찍은 사진" className="absolute inset-0 size-full object-cover" />
          )}
          {status === "starting" && (
            <p className="absolute inset-0 flex items-center justify-center text-sm font-medium text-white" role="status">
              카메라를 켜는 중이에요
            </p>
          )}
          {errorMessage && (
            <p
              className="absolute inset-0 flex items-center justify-center px-6 text-sm font-medium text-white"
              role="alert"
            >
              {errorMessage}
            </p>
          )}
          {isCountingDown && (
            <p
              className="absolute inset-0 flex items-center justify-center text-7xl font-bold text-white drop-shadow-lg"
              aria-live="assertive"
            >
              {countdown}
            </p>
          )}
        </div>

        <p className="text-xs text-subtle">찍은 사진은 도안을 만드는 데만 쓰여요.</p>

        <div className="flex w-full flex-wrap justify-center gap-3">
          {status === "captured" && photo ? (
            <>
              <button type="button" onClick={handleRetake} className={SECONDARY_BUTTON_STYLES}>
                다시 찍기
              </button>
              <button type="button" onClick={() => onCapture(photo.blob)} className={PRIMARY_BUTTON_STYLES} autoFocus>
                이 사진으로 그리기
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onClose} className={SECONDARY_BUTTON_STYLES}>
                닫기
              </button>
              <button
                type="button"
                onClick={() => setCountdown(COUNTDOWN_SECONDS)}
                disabled={status !== "live" || isCountingDown}
                className={PRIMARY_BUTTON_STYLES}
                autoFocus
              >
                <Icon name="camera" className="size-5" />
                {isCountingDown ? "곧 찍혀요" : `${COUNTDOWN_SECONDS}초 뒤 찍기`}
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
};

export default CameraModal;
