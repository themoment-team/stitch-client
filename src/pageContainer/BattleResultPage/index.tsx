import { Icon, PixelPreview, StepCard, StepHeader } from "@/components";
import { PRIMARY_BUTTON_STYLES, SECONDARY_BUTTON_STYLES } from "@/constants";
import { useMessages } from "@/i18n";
import type { BattleEntry, BattleResult, BattleRole } from "@/types";

/** 승자가 출력 단계로 넘어가는 요청의 상태 */
export type RewardClaimStatus = "idle" | "loading" | "error";

interface BattleResultPageProps {
  topic: string;
  role: BattleRole;
  result: BattleResult;
  claimStatus: RewardClaimStatus;
  /** 승자만 누를 수 있음. 서버에서 승자인지 다시 확인한 뒤 출력 단계로 넘어감 */
  onClaimReward: () => void;
  /** 같은 노트북에서 새 대결을 시작 */
  onRestart: () => void;
  onExit: () => void;
}

type Outcome = "win" | "lose" | "draw";

const getOutcome = (winner: BattleRole | null, role: BattleRole): Outcome => {
  if (winner === null) return "draw";
  return winner === role ? "win" : "lose";
};

interface ResultCardProps {
  label: string;
  entry: BattleEntry;
  outcome: Outcome;
}

const ResultCard = ({ label, entry, outcome }: ResultCardProps) => {
  const t = useMessages().battle.result;
  const isWinner = outcome === "win";
  return (
    <div
      className={`flex w-full flex-col gap-3 rounded-3xl p-3 text-left motion-safe:animate-pop sm:p-4 ${
        isWinner
          ? "bg-accent shadow-[5px_5px_10px_var(--accent-dark),-5px_-5px_10px_var(--accent-light)]"
          : "bg-background shadow-[5px_5px_10px_var(--neu-dark),-5px_-5px_10px_var(--neu-light)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="truncate text-sm font-bold text-ink">{label}</span>
        <span
          className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
            isWinner ? "bg-ink text-background" : "bg-ink/10 text-muted"
          }`}
        >
          {isWinner && <Icon name="trophy" className="size-3.5" />}
          {t[outcome].badge}
        </span>
      </div>
      <PixelPreview drawing={entry.drawing} label={t.drawingLabel(label)} />
      <div className="flex flex-col gap-1 px-1">
        <span className="text-2xl font-black text-ink tabular-nums">
          {entry.score}
          <span className="ml-0.5 text-sm font-semibold text-muted">{t.points}</span>
        </span>
        <p className="text-sm font-medium text-muted">{entry.comment}</p>
      </div>
    </div>
  );
};

/** 같이 하기 5단계. 두 그림과 점수·한 줄 평·승패를 보여주고, 승자만 출력 단계로 넘어갈 수 있음 */
const BattleResultPage = ({
  topic,
  role,
  result,
  claimStatus,
  onClaimReward,
  onRestart,
  onExit,
}: BattleResultPageProps) => {
  const m = useMessages();
  const t = m.battle.result;
  const opponentRole: BattleRole = role === "host" ? "guest" : "host";
  const myOutcome = getOutcome(result.winner, role);
  const opponentOutcome = getOutcome(result.winner, opponentRole);
  const isWinner = myOutcome === "win";

  return (
    <StepCard size="wide">
      <StepHeader
        current={5}
        steps={m.battle.steps}
        title={t[myOutcome].title}
        description={t.description(m.battle.topics[topic] ?? topic)}
      />

      <div className="grid w-full max-w-3xl grid-cols-2 gap-4 sm:gap-6">
        <ResultCard label={t.me} entry={result[role]} outcome={myOutcome} />
        <ResultCard label={t.opponent} entry={result[opponentRole]} outcome={opponentOutcome} />
      </div>

      <div className="flex w-full max-w-3xl flex-col items-center gap-3">
        <p className="text-sm font-medium text-muted">
          {isWinner ? t.winHint : myOutcome === "draw" ? t.drawHint : t.loseHint}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {isWinner && (
            <button
              type="button"
              onClick={onClaimReward}
              disabled={claimStatus === "loading"}
              className={PRIMARY_BUTTON_STYLES}
            >
              <Icon name="printer" className="size-4" />
              {claimStatus === "loading" ? t.claiming : t.claim}
            </button>
          )}
          <button type="button" onClick={onRestart} className={isWinner ? SECONDARY_BUTTON_STYLES : PRIMARY_BUTTON_STYLES}>
            {m.battle.room.again}
          </button>
          <button type="button" onClick={onExit} className={SECONDARY_BUTTON_STYLES}>
            {m.battle.room.home}
          </button>
        </div>
        {claimStatus === "error" && (
          <p className="text-xs font-medium text-danger" role="alert">
            {t.claimError}
          </p>
        )}
      </div>
    </StepCard>
  );
};

export default BattleResultPage;
