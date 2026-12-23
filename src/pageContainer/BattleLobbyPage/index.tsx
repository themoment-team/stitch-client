import { useState } from "react";
import { BattleRequestError, createBattleRoom, joinBattleRoom, RateLimitError } from "@/apis";
import { Icon, StepCard, StepHeader } from "@/components";
import {
  BATTLE_CODE_LENGTH,
  BATTLE_DRAW_SECONDS,
  PRIMARY_BUTTON_STYLES,
  SECONDARY_BUTTON_STYLES,
} from "@/constants";
import { type Messages, useMessages } from "@/i18n";
import type { BattleRoomState, BattleSession } from "@/types";

interface BattleLobbyPageProps {
  /** 방을 만들었거나 들어갔을 때 */
  onEnter: (entered: { session: BattleSession; room: BattleRoomState }) => void;
  onBack: () => void;
}

type LobbyStatus = "idle" | "creating" | "joining";

const inputStyles =
  "w-full min-w-0 rounded-2xl bg-background px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] text-ink tabular-nums shadow-[inset_3px_3px_6px_var(--neu-dark),inset_-3px_-3px_6px_var(--neu-light)] outline-none placeholder:tracking-normal placeholder:text-base placeholder:font-normal placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-(--accent-dark) disabled:opacity-40";

/**
 * 서버는 한국어 안내를 보내므로, 화면 언어에 맞게 사람이 마주칠 수 있는 경우만 상태 코드로 골라 보여줌
 * (코드 형식 오류는 입력칸이 숫자·자릿수를 맞춘 뒤에만 보내므로 생기지 않음)
 */
const getErrorMessage = (error: unknown, t: Messages["battle"]["lobby"]) => {
  if (error instanceof RateLimitError) return t.dailyLimit;
  if (error instanceof BattleRequestError && error.status === 404) return t.codeNotFound;
  if (error instanceof BattleRequestError && error.status === 409) return t.roomFull;
  return t.error;
};

/** 같이 하기 1단계. 방을 만들거나, 상대가 만든 방의 코드를 입력해 들어감 */
const BattleLobbyPage = ({ onEnter, onBack }: BattleLobbyPageProps) => {
  const m = useMessages();
  const t = m.battle.lobby;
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
      setErrorMessage(getErrorMessage(error, t));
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
        steps={m.battle.steps}
        title={t.title}
        description={t.description(BATTLE_DRAW_SECONDS)}
        onBack={onBack}
        backDisabled={isBusy}
      />

      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <section className="flex w-full flex-col gap-3 text-left">
          <h2 className="text-sm font-semibold text-muted">{t.createHeading}</h2>
          <button
            type="button"
            onClick={() => enter("creating", createBattleRoom)}
            disabled={isBusy}
            className={PRIMARY_BUTTON_STYLES}
          >
            <Icon name="users" className="size-5" />
            {status === "creating" ? t.creating : t.create}
          </button>
        </section>

        <div className="flex w-full items-center gap-3 text-xs font-medium text-subtle" aria-hidden>
          <span className="h-px flex-1 bg-hairline" />
          {t.or}
          <span className="h-px flex-1 bg-hairline" />
        </div>

        <form className="flex w-full flex-col gap-3 text-left" onSubmit={handleJoin}>
          <label htmlFor="battle-code" className="text-sm font-semibold text-muted">
            {t.joinHeading}
          </label>
          <input
            id="battle-code"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={code}
            // 숫자만 남기고 자릿수를 넘으면 자름
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, BATTLE_CODE_LENGTH))}
            placeholder={t.codePlaceholder(BATTLE_CODE_LENGTH)}
            disabled={isBusy}
            className={inputStyles}
          />
          <button type="submit" disabled={isBusy || !isCodeComplete} className={SECONDARY_BUTTON_STYLES}>
            {status === "joining" ? t.joining : t.join}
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
