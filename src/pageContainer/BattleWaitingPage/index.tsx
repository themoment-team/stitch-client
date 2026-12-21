import { StepCard, StepHeader } from "@/components";
import { BATTLE_STEPS, BATTLE_WAITING_TTL_SECONDS, SECONDARY_BUTTON_STYLES } from "@/constants";

interface BattleWaitingPageProps {
  code: string;
  onCancel: () => void;
}

/** 방장이 상대가 코드를 입력하기를 기다리는 화면. 상대가 들어오면 바로 주제가 공개됨 */
const BattleWaitingPage = ({ code, onCancel }: BattleWaitingPageProps) => {
  return (
    // 5단계 표시가 들어가도록 넓은 카드를 씀
    <StepCard size="wide">
      <StepHeader
        current={1}
        steps={BATTLE_STEPS}
        title="상대를 기다리고 있어요"
        description="다른 노트북에서 같이 하기를 누르고 이 코드를 입력해주세요."
      />

      <div className="flex flex-col items-center gap-4">
        <span className="text-sm font-semibold text-muted">방 코드</span>
        <div className="flex gap-2 sm:gap-3" aria-label={`방 코드 ${code.split("").join(" ")}`}>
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
          상대가 들어오면 바로 주제가 공개돼요
        </p>
        <p className="text-xs text-subtle">
          {BATTLE_WAITING_TTL_SECONDS / 60}분 동안 아무도 들어오지 않으면 방이 닫혀요.
        </p>
      </div>

      <button type="button" onClick={onCancel} className={SECONDARY_BUTTON_STYLES}>
        방 닫기
      </button>
    </StepCard>
  );
};

export default BattleWaitingPage;
