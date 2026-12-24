import { StepCard, StepHeader } from "@/components";
import { PRIMARY_BUTTON_STYLES, SECONDARY_BUTTON_STYLES } from "@/constants";
import { useMessages } from "@/i18n";

interface NoticeAction {
  label: string;
  onClick: () => void;
}

interface BattleNoticePageProps {
  /** 1부터 시작하는 대결 단계 */
  step: number;
  title: string;
  description?: string;
  /** 무언가를 기다리는 중이면 진행 표시를 띄움 */
  loading?: boolean;
  primaryAction?: NoticeAction;
  secondaryAction?: NoticeAction;
}

/** AI 채점 중, 방이 닫힘, 채점 실패처럼 안내 문구와 버튼만 있는 대결 화면 */
const BattleNoticePage = ({
  step,
  title,
  description,
  loading = false,
  primaryAction,
  secondaryAction,
}: BattleNoticePageProps) => {
  const m = useMessages();
  return (
    // 5단계 표시가 들어가도록 넓은 카드를 씀
    <StepCard size="wide">
      <StepHeader current={step} steps={m.battle.steps} title={title} />

      {loading && (
        <div role="status" aria-label={title} className="grid grid-cols-3 gap-2">
          {Array.from({ length: 9 }, (_, index) => (
            <span
              key={index}
              className="size-4 rounded-[4px] bg-(--accent-dark) motion-safe:animate-pixel-blink"
              // 칸마다 깜빡이는 시점을 어긋나게 해 픽셀이 차례로 채워지는 것처럼 보이게 함
              style={{ animationDelay: `${(index % 3) * 0.3 + Math.floor(index / 3) * 0.15}s` }}
            />
          ))}
        </div>
      )}

      {description && <p className="text-sm font-medium text-muted sm:text-base">{description}</p>}

      {(primaryAction || secondaryAction) && (
        <div className="flex flex-wrap justify-center gap-3">
          {primaryAction && (
            <button type="button" onClick={primaryAction.onClick} className={PRIMARY_BUTTON_STYLES}>
              {primaryAction.label}
            </button>
          )}
          {secondaryAction && (
            <button type="button" onClick={secondaryAction.onClick} className={SECONDARY_BUTTON_STYLES}>
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </StepCard>
  );
};

export default BattleNoticePage;
