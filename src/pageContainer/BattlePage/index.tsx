import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { BattleRequestError, claimBattleReward, leaveBattleRoom, submitBattleDrawing } from "@/apis";
import { AI_CONVERT_LIMIT, BATTLE_SUBMIT_GRACE_SECONDS } from "@/constants";
import { useBattleRoom, useConfirmBeforeUnload } from "@/hooks";
import { useMessages } from "@/i18n";
import type { BattleRoomState, BattleSession, ConvertSnapshot, Drawing, Pixels } from "@/types";
import {
  clearBattleSession,
  createEmptyPixels,
  readBattleDrawing,
  readBattleSession,
  saveBattleDrawing,
  saveBattleSession,
} from "@/utils";
import BattleDrawPage, { type BattleSubmitStatus } from "../BattleDrawPage";
import BattleLobbyPage from "../BattleLobbyPage";
import BattleNoticePage from "../BattleNoticePage";
import BattleResultPage, { type RewardClaimStatus } from "../BattleResultPage";
import BattleWaitingPage from "../BattleWaitingPage";
import ConvertPage from "../ConvertPage";
import PrintPage from "../PrintPage";

/** 자동 제출이 네트워크 오류로 실패했을 때 다시 보내기까지 기다리는 시간(ms) */
const SUBMIT_RETRY_MS = 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface BattleRoomFlowProps {
  session: BattleSession;
  /** 방을 만들거나 들어갈 때 받은 상태. 새로고침으로 돌아왔다면 null이고 첫 조회로 채움 */
  initialRoom: BattleRoomState | null;
  onRestart: () => void;
  onExit: () => void;
}

/** 방에 들어간 뒤의 흐름. 서버의 방 상태를 그대로 따라 화면을 바꾸고, 승자는 기존 다듬기·출력 단계로 이어짐 */
const BattleRoomFlow = ({ session, initialRoom, onRestart, onExit }: BattleRoomFlowProps) => {
  const m = useMessages();
  const t = m.battle.room;
  const { room, clockOffset, error } = useBattleRoom(session, initialRoom);
  const [submitStatus, setSubmitStatus] = useState<BattleSubmitStatus>("idle");
  // 화면이 갱신되기 전에 제출이 두 번 불려도(버튼과 자동 제출이 겹치는 등) 한 번만 보냄
  const isSubmittingRef = useRef(false);
  const [claimStatus, setClaimStatus] = useState<RewardClaimStatus>("idle");

  // 승자의 출력 단계. 혼자 만들기의 다듬기·출력 화면을 그대로 씀
  const [rewardStep, setRewardStep] = useState<"convert" | "print" | null>(null);
  const [rewardDrawing, setRewardDrawing] = useState<Drawing | null>(null);
  const [convertRemaining, setConvertRemaining] = useState(AI_CONVERT_LIMIT);
  const [convertSnapshot, setConvertSnapshot] = useState<ConvertSnapshot | null>(null);
  const [finalDrawing, setFinalDrawing] = useState<Drawing | null>(null);
  const [saved, setSaved] = useState<{ pixels: Pixels; id: string } | null>(null);

  // 새로고침했을 때 서버에 이미 제출이 기록돼 있으면 제출한 것으로 봄
  const effectiveSubmitStatus: BattleSubmitStatus = room?.submitted[room.role] ? "submitted" : submitStatus;
  const isDrawing = room?.status === "playing" && effectiveSubmitStatus !== "submitted";
  useConfirmBeforeUnload(isDrawing || rewardStep !== null);

  const endsAt = room?.endsAt ?? null;
  const handleSubmit = useCallback(
    async (pixels: Pixels) => {
      if (isSubmittingRef.current || endsAt === null) return;
      isSubmittingRef.current = true;
      setSubmitStatus("submitting");
      // 서버가 제출을 받아 주는 마감(종료 + 유예)까지만 다시 보냄
      const deadline = endsAt - clockOffset + BATTLE_SUBMIT_GRACE_SECONDS * 1000;

      for (;;) {
        try {
          await submitBattleDrawing(session, pixels);
          setSubmitStatus("submitted");
          break;
        } catch (submitError) {
          // 서버가 판단해 거절한 경우(마감이 지났거나 이미 채점이 시작됨)는 다시 보내도 같으므로 멈춤
          if (submitError instanceof BattleRequestError && submitError.status < 500) {
            setSubmitStatus(submitError.status === 409 || submitError.status === 410 ? "late" : "error");
            break;
          }
          if (Date.now() + SUBMIT_RETRY_MS > deadline) {
            setSubmitStatus("error");
            break;
          }
          await wait(SUBMIT_RETRY_MS);
        }
      }
      isSubmittingRef.current = false;
    },
    [session, endsAt, clockOffset],
  );

  const handleDrawingChange = useCallback(
    (pixels: Pixels) => saveBattleDrawing(session.roomId, pixels),
    [session.roomId],
  );

  const handleClaimReward = async () => {
    setClaimStatus("loading");
    try {
      setRewardDrawing(await claimBattleReward(session));
      setClaimStatus("idle");
      setRewardStep("convert");
    } catch {
      setClaimStatus("error");
    }
  };

  const handleCancel = () => {
    // 닫기 요청이 실패해도 방은 기다리는 시간이 지나면 저절로 닫히므로 화면은 바로 처음으로 돌림
    leaveBattleRoom(session).catch(() => {});
    onRestart();
  };

  if (rewardStep === "convert" && rewardDrawing) {
    return (
      <ConvertPage
        drawing={rewardDrawing}
        guide={null}
        convertRemaining={convertRemaining}
        initialSnapshot={convertSnapshot}
        onConverted={() => setConvertRemaining((prev) => Math.max(0, prev - 1))}
        onBack={(snapshot) => {
          setConvertSnapshot(snapshot);
          setRewardStep(null);
        }}
        onNext={(selected, snapshot) => {
          setConvertSnapshot(snapshot);
          setFinalDrawing(selected);
          setRewardStep("print");
        }}
      />
    );
  }
  if (rewardStep === "print" && finalDrawing) {
    return (
      <PrintPage
        drawing={finalDrawing}
        savedId={saved?.pixels === finalDrawing.pixels ? saved.id : null}
        onSaved={(id) => setSaved({ pixels: finalDrawing.pixels, id })}
        onBack={() => setRewardStep("convert")}
        onRestart={onExit}
      />
    );
  }

  const restartActions = {
    primaryAction: { label: t.again, onClick: onRestart },
    secondaryAction: { label: t.home, onClick: onExit },
  };

  if (error === "notFound") {
    return <BattleNoticePage step={1} title={t.notFoundTitle} description={t.notFoundDescription} {...restartActions} />;
  }
  if (!room) {
    return <BattleNoticePage step={1} title={t.connecting} loading />;
  }

  switch (room.status) {
    case "waiting":
      return <BattleWaitingPage code={room.code} onCancel={handleCancel} />;
    case "playing":
      if (room.topic === null || room.startsAt === null || room.endsAt === null) break;
      return (
        <BattleDrawPage
          topic={room.topic}
          duration={room.duration}
          // 서버 시각 기준 시각을 내 시계로 옮겨, 두 노트북의 타이머가 같은 순간에 끝나게 함
          startsAt={room.startsAt - clockOffset}
          endsAt={room.endsAt - clockOffset}
          initialDrawing={{
            size: room.size,
            pixels: readBattleDrawing(room.id, room.size * room.size) ?? createEmptyPixels(room.size),
          }}
          isOpponentSubmitted={room.submitted[room.role === "host" ? "guest" : "host"]}
          submitStatus={effectiveSubmitStatus}
          onDrawingChange={handleDrawingChange}
          onSubmit={handleSubmit}
        />
      );
    case "judging":
      return (
        <BattleNoticePage
          step={4}
          title={t.judgingTitle}
          description={t.judgingDescription(m.battle.topics[room.topic ?? ""] ?? room.topic ?? "")}
          loading
        />
      );
    case "finished":
      if (!room.result || room.topic === null) break;
      return (
        <BattleResultPage
          topic={room.topic}
          role={room.role}
          result={room.result}
          claimStatus={claimStatus}
          onClaimReward={handleClaimReward}
          onRestart={onRestart}
          onExit={onExit}
        />
      );
    case "failed":
      return (
        <BattleNoticePage
          step={4}
          title={t.failedTitle}
          description={t.failedDescription}
          {...restartActions}
        />
      );
    case "cancelled":
      return (
        <BattleNoticePage
          step={1}
          title={t.cancelledTitle}
          description={t.cancelledDescription}
          {...restartActions}
        />
      );
  }
  return <BattleNoticePage step={1} title={t.connecting} loading />;
};

/** 같이 하기 전체 흐름. 방에 들어가기 전에는 로비를, 들어간 뒤에는 방 상태에 맞는 화면을 보여줌 */
const BattlePage = () => {
  const router = useRouter();
  // 새로고침해도 같은 방으로 돌아오도록 탭에 보관한 참가자 정보로 시작 (서버에서 그리지 않는 화면이라 바로 읽을 수 있음)
  const [session, setSession] = useState<BattleSession | null>(readBattleSession);
  const [initialRoom, setInitialRoom] = useState<BattleRoomState | null>(null);

  const handleEnter = ({ session: nextSession, room }: { session: BattleSession; room: BattleRoomState }) => {
    saveBattleSession(nextSession);
    setInitialRoom(room);
    setSession(nextSession);
  };

  const handleRestart = () => {
    clearBattleSession();
    setInitialRoom(null);
    setSession(null);
  };

  const handleExit = () => {
    clearBattleSession();
    router.push("/");
  };

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
      {session ? (
        // 방이 바뀌면 제출·출력 상태를 모두 새로 시작
        <BattleRoomFlow
          key={session.roomId}
          session={session}
          initialRoom={initialRoom}
          onRestart={handleRestart}
          onExit={handleExit}
        />
      ) : (
        <BattleLobbyPage onEnter={handleEnter} onBack={() => router.push("/")} />
      )}
    </div>
  );
};

export default BattlePage;
