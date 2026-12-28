import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { RateLimitError, saveDrawing } from "@/apis";
import { Icon, LabelLayoutPanel, LabelSheet, NoticeCard, PixelPreview, StepCard, StepHeader } from "@/components";
import { getStepNumber, PRIMARY_BUTTON_STYLES, SECONDARY_BUTTON_STYLES } from "@/constants";
import { useLabelLayout } from "@/hooks";
import { useMessages } from "@/i18n";
import { type Drawing, STEP } from "@/types";
import { drawingToPngDataUrl } from "@/utils";

interface PrintPageProps {
  /** AI 변환 단계에서 고른 최종 그림 */
  drawing: Drawing;
  /** 이미 저장해 둔 같은 그림의 id. 이전으로 갔다 와도 다시 저장하지 않도록 페이지에서 관리 */
  savedId: string | null;
  onSaved: (id: string) => void;
  onBack: () => void;
  /** 다음 사람이 처음부터 시작할 수 있도록 모든 상태를 초기화 */
  onRestart: () => void;
}

/** 저장 실패와 QR 생성 실패를 나눠야 다시 시도할 때 이미 저장된 그림을 또 저장하지 않음 */
type SaveStatus = "saving" | "saved" | "limit" | "saveError" | "qrError";

const QR_OPTIONS = { margin: 1, width: 512 };

const cardStyles =
  "flex w-full flex-col gap-3 rounded-3xl bg-background p-3 text-left shadow-[5px_5px_10px_var(--neu-dark),-5px_-5px_10px_var(--neu-light)] sm:p-4";

/**
 * QR에 넣을 사이트 주소. 없거나 빈 값이면 지금 접속한 주소를 씀
 * localhost로 띄운 PC에서 인쇄하면 폰이 열 수 없는 주소가 되므로, 로컬 테스트 때는 PC의 IP 주소를 넣음
 * 빈 값을 그대로 쓰면 QR에 경로만 담겨 휴대폰이 주소로 인식하지 못하므로 빈 문자열도 없는 것으로 처리
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || undefined;

const PrintPage = ({ drawing, savedId, onSaved, onBack, onRestart }: PrintPageProps) => {
  const m = useMessages();
  const [id, setId] = useState(savedId);
  const [status, setStatus] = useState<SaveStatus>(savedId ? "saved" : "saving");
  const [qrCode, setQRCode] = useState<string | null>(null);
  // 개발 모드에서 effect가 두 번 실행되거나 다시 시도를 연달아 눌러도 한 번만 저장되도록 막음
  const isSavingRef = useRef(false);
  const { layout, updateLayout, resetLayout } = useLabelLayout();
  // 라벨지에 맞춰 인쇄 위치를 조정할 때만 주소에 ?calibrate를 붙여 조정 패널을 띄움 (출력 화면은 브라우저에서만 그려짐)
  const [isCalibrating] = useState(() => new URLSearchParams(window.location.search).has("calibrate"));

  // 인쇄물에는 캔버스 대신 이미지로 넣어야 브라우저마다 픽셀이 번지지 않고 그대로 찍힘
  const drawingImage = useMemo(() => drawingToPngDataUrl(drawing), [drawing]);

  const createQRCode = (drawingId: string) => {
    const shareUrl = `${SITE_URL || window.location.origin}/share/${drawingId}`;
    QRCode.toDataURL(shareUrl, QR_OPTIONS)
      .then((dataUrl) => {
        setQRCode(dataUrl);
        setStatus("saved");
      })
      .catch(() => setStatus("qrError"));
  };

  const save = () => {
    if (isSavingRef.current) return;

    isSavingRef.current = true;
    saveDrawing(drawing)
      .then((newId) => {
        setId(newId);
        onSaved(newId);
        setStatus("saved");
      })
      .catch((error) => setStatus(error instanceof RateLimitError ? "limit" : "saveError"))
      .finally(() => {
        isSavingRef.current = false;
      });
  };

  const handleRetry = () => {
    // 이미 저장된 그림이면 저장은 건너뛰고 같은 id로 QR만 다시 만듦. id가 그대로라 아래 effect는 다시 돌지 않으므로 직접 호출
    if (id) {
      createQRCode(id);
      return;
    }
    setStatus("saving");
    save();
  };

  useEffect(() => {
    if (!savedId) save();
    // 처음 들어왔을 때 한 번만 저장
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // 저장으로 id가 정해지면 QR을 만듦
    if (id) createQRCode(id);
  }, [id]);

  const canPrint = status === "saved" && qrCode !== null;
  const canRetry = status === "saveError" || status === "qrError";

  return (
    <>
      <StepCard size="wide">
        <StepHeader
          current={getStepNumber(STEP.PRINT)}
          title={m.print.title}
          description={m.print.description}
          onBack={onBack}
          backDisabled={status === "saving"}
        />

        {/* 3단계 비교 카드와 같은 크기·모양으로 그림과 QR 코드를 나란히 보여줌 */}
        <div className="grid w-full max-w-3xl grid-cols-2 gap-4 sm:gap-6">
          <div className={cardStyles}>
            <span className="truncate px-1 text-sm font-semibold text-muted">{m.print.finished}</span>
            <PixelPreview drawing={drawing} label={m.print.finished} />
          </div>

          <div className={cardStyles}>
            <span className="truncate px-1 text-sm font-semibold text-muted">{m.print.qrTitle}</span>
            <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-white p-3 sm:p-5">
              {qrCode ? (
                // eslint-disable-next-line @next/next/no-img-element -- 브라우저에서 만든 data URL이라 최적화 대상이 아님
                <img
                  src={qrCode}
                  alt={m.print.qrAlt}
                  className="size-full [image-rendering:pixelated] motion-safe:animate-pop"
                />
              ) : (
                <span
                  role={status === "saving" ? "status" : undefined}
                  className="px-2 text-center text-xs font-medium text-subtle sm:text-sm"
                >
                  {status === "saving" ? m.print.qrSaving : m.print.qrFailed}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex w-full max-w-3xl flex-col items-center gap-3">
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => window.print()} disabled={!canPrint} className={PRIMARY_BUTTON_STYLES}>
              <Icon name="printer" className="size-4" />
              {m.print.print}
            </button>
            {canRetry && (
              <button type="button" onClick={handleRetry} className={SECONDARY_BUTTON_STYLES}>
                <Icon name="reset" className="size-4" />
                {m.print.retry}
              </button>
            )}
            <button
              type="button"
              onClick={onRestart}
              disabled={status === "saving"}
              className={SECONDARY_BUTTON_STYLES}
            >
              {m.print.home}
            </button>
          </div>
          {status === "saveError" && (
            <p className="text-xs font-medium text-danger" role="alert">
              {m.print.saveError}
            </p>
          )}
          {status === "qrError" && (
            <p className="text-xs font-medium text-danger" role="alert">
              {m.print.qrError}
            </p>
          )}
          {status === "limit" && (
            <p className="text-xs font-medium text-danger" role="alert">
              {m.print.dailyLimit}
            </p>
          )}
        </div>

        <NoticeCard />

        {isCalibrating && <LabelLayoutPanel layout={layout} onChange={updateLayout} onReset={resetLayout} />}
      </StepCard>

      {/* 인쇄할 때만 보이는 라벨지 출력물. 화면의 나머지는 globals.css의 인쇄 스타일에서 숨김 */}
      {canPrint && <LabelSheet drawingImage={drawingImage} qrCode={qrCode} layout={layout} />}
    </>
  );
};

export default PrintPage;
