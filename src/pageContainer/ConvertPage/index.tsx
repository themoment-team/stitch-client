import { useRef, useState } from "react";
import { AIBlockedError, convertDrawing, RateLimitError } from "@/apis";
import { Icon, PixelPreview, StepButton, StepCard, StepHeader } from "@/components";
import { AI_CONVERT_LIMIT, getStepNumber, PRIMARY_BUTTON_STYLES, SECONDARY_BUTTON_STYLES } from "@/constants";
import { type ConvertChoice, type ConvertSnapshot, type Drawing, STEP } from "@/types";
import { isEmptyPixels } from "@/utils";

interface ConvertPageProps {
  /** 그림판에서 그린 그림 */
  drawing: Drawing;
  /** 그림판에서 만든 도안. 그림을 다 못 그렸어도 도안 그대로 출력할 수 있도록 함께 보여줌 */
  guide: Drawing | null;
  /** 남은 AI 변환 횟수. 이전으로 갔다 와도 유지되도록 페이지에서 관리 */
  convertRemaining: number;
  /** 이전에 변환해 둔 결과 (같은 그림일 때만 전달) */
  initialSnapshot: ConvertSnapshot | null;
  onConverted: () => void;
  onBack: (snapshot: ConvertSnapshot) => void;
  /** 선택한 그림(내 그림, 도안 또는 AI 변환)으로 다음 단계 진행. 돌아왔을 때를 위해 변환 결과도 함께 전달 */
  onNext: (drawing: Drawing, snapshot: ConvertSnapshot) => void;
}

type ConvertStatus = "idle" | "loading" | "blocked" | "limit" | "error";

const cardStyles = "flex w-full flex-col gap-3 rounded-3xl p-3 text-left sm:p-4";
const cardShadow = "shadow-[5px_5px_10px_var(--neu-dark),-5px_-5px_10px_var(--neu-light)]";

interface ChoiceCardProps {
  title: string;
  className?: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}

/** 비교해서 고를 수 있는 그림 카드. 선택되면 브랜드 포인트 색으로 표시 */
const ChoiceCard = ({ title, className = "", selected, disabled = false, onSelect, children }: ChoiceCardProps) => (
  <button
    type="button"
    onClick={onSelect}
    disabled={disabled}
    aria-pressed={selected}
    className={`${cardStyles} ${className} cursor-pointer transition-all duration-200 enabled:active:scale-[0.98] disabled:cursor-default ${
      selected
        ? "bg-accent shadow-[5px_5px_10px_var(--accent-dark),-5px_-5px_10px_var(--accent-light)]"
        : `bg-background ${cardShadow}`
    }`}
  >
    <span className="flex items-center justify-between gap-2 px-1">
      <span
        className={`truncate text-sm ${selected ? "font-bold text-ink" : "font-semibold text-muted"}`}
      >
        {title}
      </span>
      {/* 좁은 화면에서는 제목과 겹치지 않게 숨기고, 선택 상태는 배경색으로 구분 */}
      {selected && (
        <span className="hidden shrink-0 text-xs font-semibold text-ink sm:inline">선택됨</span>
      )}
    </span>
    {children}
  </button>
);

/**
 * 처음 고를 그림. 고른 도안이 지워졌거나 고른 결과가 없으면 내 그림으로, 아무것도 안 그렸는데 도안이 있으면 도안으로
 * 결과 순번이 어긋나면 카드는 하나도 선택되지 않은 채 내 그림이 쓰이므로, 들어올 때 범위를 확인함
 */
const getInitialChoice = (
  snapshot: ConvertSnapshot | null,
  guide: Drawing | null,
  isEmptyDrawing: boolean,
): ConvertChoice => {
  if (snapshot) {
    const { choice, results } = snapshot;
    if (choice === "guide") return guide ? "guide" : "original";
    if (typeof choice === "number") return choice < results.length ? choice : "original";
    return choice;
  }
  return guide && isEmptyDrawing ? "guide" : "original";
};

const ConvertPage = ({
  drawing,
  guide,
  convertRemaining,
  initialSnapshot,
  onConverted,
  onBack,
  onNext,
}: ConvertPageProps) => {
  // AI가 다듬은 결과. 다시 다듬을 때마다 쌓이고, 사용자는 내 그림을 포함해 그중 하나를 고름
  const [results, setResults] = useState<Drawing[]>(initialSnapshot?.results ?? []);
  const [choice, setChoice] = useState<ConvertChoice>(() =>
    getInitialChoice(initialSnapshot, guide, isEmptyPixels(drawing.pixels)),
  );
  const [status, setStatus] = useState<ConvertStatus>("idle");
  // 화면이 갱신되기 전에 버튼을 연달아 눌러도 요청이 한 번만 가도록 막음 (비용·횟수 중복 방지)
  const isRequestingRef = useRef(false);

  // 지금 고른 그림. AI로 다듬을 때도, 다음 단계로 넘길 때도 이 그림을 씀
  // 도안은 그림판 크기와 다를 수 있으므로 도안 크기 그대로 둠
  const selectedDrawing: Drawing =
    choice === "guide" ? (guide ?? drawing) : choice === "original" ? drawing : (results[choice] ?? drawing);

  const hasResult = results.length > 0;
  const isLoading = status === "loading";
  // 시간이 끝나 빈 그림으로 넘어온 경우처럼 다듬을 게 없으면 비용이 들지 않게 막음
  const isEmptySelected = isEmptyPixels(selectedDrawing.pixels);
  const canConvert = convertRemaining > 0 && !isLoading && !isEmptySelected;
  // 아직 결과가 없거나 다듬는 중이면 빈 카드 자리를 하나 더 보여줌
  const showPendingCard = !hasResult || isLoading;
  const cardCount = 1 + (guide ? 1 : 0) + results.length + (showPendingCard ? 1 : 0);
  // 도안이 있으면 처음부터 고를 수 있는 그림이 둘이라, 다듬지 않아도 골라서 다음으로 넘어감
  const hasChoices = hasResult || guide !== null;

  const handleConvert = async () => {
    if (!canConvert || isRequestingRef.current) return;

    isRequestingRef.current = true;
    setStatus("loading");
    try {
      // 내 그림뿐 아니라 고른 도안이나 앞서 다듬은 결과도 다시 다듬을 수 있음
      const pixels = await convertDrawing(selectedDrawing);
      // 실패한 요청은 차감하지 않고, 성공해서 비용이 든 경우에만 횟수를 씀
      onConverted();
      // 새 결과를 바로 선택해 보여줌 (다듬는 중에는 결과가 바뀌지 않으므로 현재 개수가 새 순번)
      setChoice(results.length);
      setResults((prev) => [...prev, { size: selectedDrawing.size, pixels }]);
      setStatus("idle");
    } catch (error) {
      if (error instanceof AIBlockedError) setStatus("blocked");
      else if (error instanceof RateLimitError) setStatus("limit");
      else setStatus("error");
    } finally {
      isRequestingRef.current = false;
    }
  };

  // 거절·실패 안내는 그때 고른 그림에 대한 것이라, 다른 그림을 고르면 지움 (하루 횟수 초과는 그림과 무관하므로 남김)
  const handleSelect = (nextChoice: ConvertChoice) => {
    setChoice(nextChoice);
    setStatus((prev) => (prev === "blocked" || prev === "error" ? "idle" : prev));
  };

  const handleNext = () => {
    onNext(selectedDrawing, { results, choice });
  };

  return (
    <StepCard size="wide">
      <StepHeader
        current={getStepNumber(STEP.CONVERT)}
        title="AI로 다듬으실 건가요?"
        description={
          hasResult
            ? "내 그림과 AI가 다듬은 그림을 비교하고 마음에 드는 걸 골라주세요."
            : guide
              ? "내 그림과 AI 도안 중 출력할 그림을 고르거나, 고른 그림을 AI로 다듬어보세요."
              : "원하면 AI가 내 그림을 더 깔끔하게 다듬어줘요."
        }
        onBack={() => onBack({ results, choice })}
        backDisabled={isLoading}
      />

      <div
        className={`grid w-full grid-cols-2 gap-4 sm:gap-6 ${
          cardCount > 2 ? "max-w-4xl sm:grid-cols-3" : "max-w-3xl"
        }`}
      >
        <ChoiceCard title="내 그림" selected={choice === "original"} onSelect={() => handleSelect("original")}>
          <PixelPreview drawing={drawing} label="내가 그린 그림" />
        </ChoiceCard>

        {guide && (
          <ChoiceCard
            title="AI 도안"
            selected={choice === "guide"}
            disabled={isLoading}
            onSelect={() => handleSelect("guide")}
          >
            <PixelPreview drawing={guide} label="AI 도안" />
          </ChoiceCard>
        )}

        {results.map((result, index) => (
          <ChoiceCard
            key={index}
            title={`AI 다듬기 ${index + 1}`}
            // 새로 다듬어진 결과가 튕기듯 나타남
            className="motion-safe:animate-pop"
            selected={choice === index}
            disabled={isLoading}
            onSelect={() => handleSelect(index)}
          >
            <PixelPreview drawing={result} label={`AI가 다듬은 그림 ${index + 1}`} />
          </ChoiceCard>
        ))}

        {/* 아직 결과가 없거나 다듬는 중인 자리. 고를 수 없으므로 버튼이 아닌 카드로 표시 */}
        {showPendingCard && (
          <div className={`${cardStyles} bg-background ${cardShadow}`}>
            <span className="truncate px-1 text-sm font-semibold text-muted">
              AI 다듬기 {results.length + 1}
            </span>
            <div
              role={isLoading ? "status" : undefined}
              className="relative flex aspect-square w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl bg-white/60 text-subtle"
            >
              {/* 다듬는 동안 카드 위로 빛이 지나가며 진행 중임을 보여줌 */}
              {isLoading && (
                <span
                  aria-hidden
                  className="absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,0.9)_50%,transparent_70%)] bg-size-[200%_100%] motion-safe:animate-shimmer"
                />
              )}
              <Icon name="sparkles" className={`size-8 ${isLoading ? "animate-pulse" : ""}`} />
              <span className="px-2 text-center text-xs font-medium sm:text-sm">
                {isLoading ? (
                  <>
                    AI가 다듬는 중이에요
                    <br />
                    10~20초 정도 걸려요
                  </>
                ) : (
                  "아직 다듬지 않았어요"
                )}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="flex w-full max-w-3xl flex-col items-center gap-3">
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={handleConvert} disabled={!canConvert} className={PRIMARY_BUTTON_STYLES}>
            <Icon name="sparkles" className="size-4" />
            {hasResult ? "한 번 더 다듬기" : "AI로 다듬기"}
          </button>
          {!hasChoices && (
            <button type="button" onClick={handleNext} disabled={isLoading} className={SECONDARY_BUTTON_STYLES}>
              괜찮아요, 그대로 할게요
            </button>
          )}
          {hasResult && (
            <button
              type="button"
              onClick={() => handleSelect("original")}
              disabled={isLoading || choice === "original"}
              className={SECONDARY_BUTTON_STYLES}
            >
              <Icon name="undo" className="size-4" />
              되돌리기
            </button>
          )}
        </div>
        <span className="text-xs font-medium text-subtle">
          AI로 다듬기 {convertRemaining}/{AI_CONVERT_LIMIT}회 남음
        </span>
        {isEmptySelected && (
          <p className="text-xs font-medium text-muted" role="status">
            {choice === "original" ? "그린 그림이 없어서" : "고른 그림이 비어 있어서"} AI로 다듬을 수 없어요.
          </p>
        )}
        {status === "blocked" && (
          <p className="text-xs font-medium text-danger" role="alert">
            이 그림은 AI로 다듬을 수 없어요. 고른 그림 그대로 진행해주세요.
          </p>
        )}
        {status === "limit" && (
          <p className="text-xs font-medium text-danger" role="alert">
            오늘 AI를 쓸 수 있는 횟수가 모두 찼어요. 고른 그림 그대로 진행해주세요.
          </p>
        )}
        {status === "error" && (
          <p className="text-xs font-medium text-danger" role="alert">
            다듬지 못했어요. 잠시 후 다시 시도하거나 그대로 진행해주세요.
          </p>
        )}
      </div>

      {hasChoices && (
        <StepButton variant="next" onClick={handleNext} disabled={isLoading}>
          다음
        </StepButton>
      )}
    </StepCard>
  );
};

export default ConvertPage;
