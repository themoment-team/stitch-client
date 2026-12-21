import { useState } from "react";
import { BattleRequestError, createBattleRoom, joinBattleRoom, RateLimitError } from "@/apis";
import { Icon, StepCard, StepHeader } from "@/components";
import {
  BATTLE_CODE_LENGTH,
  BATTLE_DRAW_SECONDS,
  BATTLE_STEPS,
  PRIMARY_BUTTON_STYLES,
  SECONDARY_BUTTON_STYLES,
} from "@/constants";
import type { BattleRoomState, BattleSession } from "@/types";

interface BattleLobbyPageProps {
  /** 방을 만들었거나 들어갔을 때 */
  onEnter: (entered: { session: BattleSession; room: BattleRoomState }) => void;
  onBack: () => void;
}

type LobbyStatus = "idle" | "creating" | "joining";

const inputStyles =
  "w-full min-w-0 rounded-2xl bg-background px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] text-ink tabular-nums shadow-[inset_3px_3px_6px_var(--neu-dark),inset_-3px_-3px_6px_var(--neu-light)] outline-none placeholder:tracking-normal placeholder:text-base placeholder:font-normal placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-(--accent-dark) disabled:opacity-40";

const getErrorMessage = (error: unknown) => {
  if (error instanceof RateLimitError) return "오늘 만들 수 있는 방이 모두 찼어요. 내일 다시 이용해주세요.";
  if (error instanceof BattleRequestError && error.status < 500) return error.message;
  return "연결하지 못했어요. 잠시 후 다시 시도해주세요.";
};

/** 같이 하기 1단계. 방을 만들거나, 상대가 만든 방의 코드를 입력해 들어감 */
const BattleLobbyPage = ({ onEnter, onBack }: BattleLobbyPageProps) => {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<LobbyStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isBusy = status !== "idle";
  const isCodeComplete = code.length === BATTLE_CODE_LENGTH;

  const enter = async (nextStatus: LobbyStatus, request: () => ReturnType<typeof createBattleRoom>) => {
    if (isBusy) return;
    setStatus(nextStatus);
    setErrorMessage(null);
    try {
      onEnter(await request());
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
      setStatus("idle");
    }
  };

  const handleJoin = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isCodeComplete) enter("joining", () => joinBattleRoom(code));
  };

  return (
    // 5단계 표시가 들어가도록 넓은 카드를 쓰고, 입력 영역은 좁게 가운데 둠
    <StepCard size="wide">
      <StepHeader
        current={1}
        steps={BATTLE_STEPS}
        title="같이 하기"
        description={`같은 주제를 ${BATTLE_DRAW_SECONDS}초 동안 그리고, AI 채점에서 이긴 사람만 스티커를 만들어요.`}
        onBack={onBack}
        backDisabled={isBusy}
      />

      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <section className="flex w-full flex-col gap-3 text-left">
          <h2 className="text-sm font-semibold text-muted">방을 만들고 상대를 기다릴게요</h2>
          <button
            type="button"
            onClick={() => enter("creating", createBattleRoom)}
            disabled={isBusy}
            className={PRIMARY_BUTTON_STYLES}
          >
            <Icon name="users" className="size-5" />
            {status === "creating" ? "방을 만드는 중" : "방 만들기"}
          </button>
        </section>

        <div className="flex w-full items-center gap-3 text-xs font-medium text-subtle" aria-hidden>
          <span className="h-px flex-1 bg-hairline" />
          또는
          <span className="h-px flex-1 bg-hairline" />
        </div>

        <form className="flex w-full flex-col gap-3 text-left" onSubmit={handleJoin}>
          <label htmlFor="battle-code" className="text-sm font-semibold text-muted">
            상대가 알려준 코드로 들어갈게요
          </label>
          <input
            id="battle-code"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={code}
            // 숫자만 남기고 자릿수를 넘으면 자름
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, BATTLE_CODE_LENGTH))}
            placeholder={`숫자 ${BATTLE_CODE_LENGTH}자리`}
            disabled={isBusy}
            className={inputStyles}
          />
          <button type="submit" disabled={isBusy || !isCodeComplete} className={SECONDARY_BUTTON_STYLES}>
            {status === "joining" ? "들어가는 중" : "입장하기"}
          </button>
        </form>

        {errorMessage && (
          <p className="text-sm font-medium text-danger" role="alert">
            {errorMessage}
          </p>
        )}
      </div>
    </StepCard>
  );
};

export default BattleLobbyPage;
