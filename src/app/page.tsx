"use client";

import { useState } from "react";
import { AI_CONVERT_LIMIT, AI_DRAFT_LIMIT, DRAW_TIME_LIMIT } from "@/constants";
import { useConfirmBeforeUnload } from "@/hooks";
import { ConvertPage, DrawPage, PrintPage, SizePage, StartPage } from "@/pageContainer";
import {
  type ConvertSnapshot,
  DEFAULT_GRID_SIZE,
  type Drawing,
  type GridSize,
  type Pixels,
  STEP,
  type Step,
} from "@/types";
import { createEmptyPixels, isEmptyPixels } from "@/utils";

interface StitchFlowProps {
  onRestart: () => void;
}

const StitchFlow = ({ onRestart }: StitchFlowProps) => {
  const [step, setStep] = useState<Step>(STEP.START);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [guide, setGuide] = useState<Drawing | null>(null);
  // 그림판 제한 시간은 그림판에서 시작 버튼을 누를 때 한 번만 시작하고, 이전으로 갔다 와도 초기화하지 않음
  const [drawEndAt, setDrawEndAt] = useState<number | null>(null);
  // AI 사용 횟수도 이전으로 갔다 와도 초기화되지 않도록 여기서 관리
  const [aiDraftRemaining, setAIDraftRemaining] = useState(AI_DRAFT_LIMIT);
  const [convertRemaining, setConvertRemaining] = useState(AI_CONVERT_LIMIT);
  // 변환 결과와 그 결과를 만든 그림·도안. 도안도 다듬을 수 있으므로 그림판에서 그림이나 도안을 고치면 결과는 버림
  const [convertSnapshot, setConvertSnapshot] = useState<{
    source: Drawing;
    guide: Drawing | null;
    snapshot: ConvertSnapshot;
  } | null>(null);
  const [finalDrawing, setFinalDrawing] = useState<Drawing | null>(null);
  // DB에 저장한 그림과 id. 출력에서 이전으로 갔다가 같은 그림으로 돌아오면 다시 저장하지 않음
  const [saved, setSaved] = useState<{ pixels: Pixels; id: string } | null>(null);

  // 단계를 진행 중이거나, 시작 화면으로 돌아왔어도 그려 둔 그림·도안이 남아 있으면 새로고침·페이지 이탈 전에 확인 창을 띄움
  // 출력 단계는 그림이 DB에 저장된 뒤에도 켜 둠. 새로고침하면 출력 화면 자체가 처음으로 돌아가 다시 인쇄할 수 없기 때문
  const hasWork = (drawing !== null && !isEmptyPixels(drawing.pixels)) || guide !== null;
  useConfirmBeforeUnload(step !== STEP.START || hasWork);

  const handleStart = () => {
    setStep(STEP.SIZE);
  };

  const handleSizeSelected = (size: GridSize) => {
    // 시간이 끝난 뒤에는 다시 그릴 수 없으므로, 크기가 달라도 그리던 그림을 지우지 않음 (크기 고르기 화면에서도 막음)
    const isTimeOver = drawEndAt !== null && Date.now() >= drawEndAt;
    // 다른 크기를 고르면 그리던 그림과 도안은 그 크기에 맞지 않으므로 새 캔버스로 시작
    if (drawing?.size !== size && !(isTimeOver && hasWork)) {
      setDrawing({ size, pixels: createEmptyPixels(size) });
      setGuide(null);
    }
    setStep(STEP.DRAW);
  };

  const handleTimerStart = () => {
    setDrawEndAt((prev) => prev ?? Date.now() + DRAW_TIME_LIMIT * 1000);
  };

  const saveDrawing = (currentDrawing: Drawing, currentGuide: Drawing | null) => {
    setDrawing(currentDrawing);
    setGuide(currentGuide);
  };

  const handleBackToSize = (currentDrawing: Drawing, currentGuide: Drawing | null) => {
    saveDrawing(currentDrawing, currentGuide);
    setStep(STEP.SIZE);
  };

  const handleDrawComplete = (completedDrawing: Drawing, currentGuide: Drawing | null) => {
    saveDrawing(completedDrawing, currentGuide);
    setStep(STEP.CONVERT);
  };

  const handleAIDraftUsed = () => {
    setAIDraftRemaining((prev) => Math.max(0, prev - 1));
  };

  const handleConverted = () => {
    setConvertRemaining((prev) => Math.max(0, prev - 1));
  };

  const handleBackToDraw = (snapshot: ConvertSnapshot) => {
    if (drawing) setConvertSnapshot({ source: drawing, guide, snapshot });
    setStep(STEP.DRAW);
  };

  const handleConvertComplete = (selectedDrawing: Drawing, snapshot: ConvertSnapshot) => {
    if (drawing) setConvertSnapshot({ source: drawing, guide, snapshot });
    setFinalDrawing(selectedDrawing);
    setStep(STEP.PRINT);
  };

  const handleSaved = (id: string) => {
    if (finalDrawing) setSaved({ pixels: finalDrawing.pixels, id });
  };

  // 그릴 그림 없이 그리기 단계가 되는 경로가 생겨도, 이전 버튼조차 없는 빈 화면 대신 크기 고르기를 보여줌
  const shownStep = step === STEP.DRAW && !drawing ? STEP.SIZE : step;

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
      {shownStep === STEP.START && <StartPage onStart={handleStart} />}
      {shownStep === STEP.SIZE && (
        <SizePage
          initialSize={drawing?.size ?? DEFAULT_GRID_SIZE}
          endAt={drawEndAt}
          hasWork={hasWork}
          onBack={() => setStep(STEP.START)}
          onNext={handleSizeSelected}
        />
      )}
      {shownStep === STEP.DRAW && drawing && (
        <DrawPage
          endAt={drawEndAt}
          onTimerStart={handleTimerStart}
          initialDrawing={drawing}
          initialGuide={guide}
          aiDraftRemaining={aiDraftRemaining}
          onAIDraftUsed={handleAIDraftUsed}
          onBack={handleBackToSize}
          onNext={handleDrawComplete}
        />
      )}
      {shownStep === STEP.CONVERT && drawing && (
        <ConvertPage
          drawing={drawing}
          guide={guide}
          convertRemaining={convertRemaining}
          // 그림과 도안을 고치지 않았다면(같은 객체) 이전 변환 결과를 그대로 보여줌
          initialSnapshot={
            convertSnapshot?.source === drawing && convertSnapshot.guide === guide ? convertSnapshot.snapshot : null
          }
          onConverted={handleConverted}
          onBack={handleBackToDraw}
          onNext={handleConvertComplete}
        />
      )}
      {shownStep === STEP.PRINT && finalDrawing && (
        <PrintPage
          drawing={finalDrawing}
          // 고른 그림이 같으면(같은 픽셀 배열) 저장해 둔 id를 그대로 씀
          savedId={saved?.pixels === finalDrawing.pixels ? saved.id : null}
          onSaved={handleSaved}
          onBack={() => setStep(STEP.CONVERT)}
          onRestart={onRestart}
        />
      )}
    </div>
  );
};

export default function Home() {
  // 처음으로 돌아가면 key를 바꿔 그림·타이머·AI 횟수 등 모든 상태를 새로 시작
  const [sessionKey, setSessionKey] = useState(0);

  return <StitchFlow key={sessionKey} onRestart={() => setSessionKey((prev) => prev + 1)} />;
}
