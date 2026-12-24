import { StepCard, StepHeader } from "@/components";
import { BATTLE_WAITING_TTL_SECONDS, SECONDARY_BUTTON_STYLES } from "@/constants";
import { useMessages } from "@/i18n";

interface BattleWaitingPageProps {
  code: string;
  onCancel: () => void;
}

/** 방장이 상대가 코드를 입력하기를 기다리는 화면. 상대가 들어오면 바로 주제가 공개됨 */
const BattleWaitingPage = ({ code, onCancel }: BattleWaitingPageProps) => {
  const m = useMessages();
  const t = m.battle.waiting;

  return (
    // 5단계 표시가 들어가도록 넓은 카드를 씀
    <StepCard size="wide">
      <StepHeader
        current={1}
        steps={m.battle.steps}
        title={t.title}
        description={t.description}
      />

      <div className="flex flex-col items-center gap-4">
        <span className="text-sm font-semibold text-muted">{t.code}</span>
        <div className="flex gap-2 sm:gap-3" aria-label={t.codeLabel(code)}>
          {code.split("").map((digit, index) => (
            <span
              key={index}
              aria-hidden
              className="flex h-16 w-12 items-center justify-center rounded-2xl bg-background text-4xl font-black text-ink tabular-nums shadow-[5px_5px_10px_var(--neu-dark),-5px_-5px_10px_var(--neu-light)] sm:h-20 sm:w-16 sm:text-5xl"
            >
              {digit}
            </span>
          ))}
        </div>
        <p className="flex items-center gap-2 text-sm font-medium text-muted" role="status">
          <span className="size-2 rounded-full bg-(--accent-dark) motion-safe:animate-pulse" />
          {t.revealHint}
        </p>
        <p className="text-xs text-subtle">
          {t.ttlHint(BATTLE_WAITING_TTL_SECONDS / 60)}
        </p>
      </div>

      <button type="button" onClick={onCancel} className={SECONDARY_BUTTON_STYLES}>
        {t.close}
      </button>
    </StepCard>
  );
};

export default BattleWaitingPage;
