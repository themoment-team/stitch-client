import { randomInt } from "node:crypto";
import type { Drawing } from "@/types";
import { isEmptyPixels } from "@/utils/pixel";
import { drawingToPng } from "./pixelPng";

const OPENAI_URL = "https://api.openai.com/v1/responses";
// 그림 두 장을 보고 점수만 매기면 되므로 이미지를 읽을 수 있는 작고 저렴한 모델로 충분함
// 배포 환경에 빈 값으로 등록돼도 기본 모델을 쓰도록 빈 문자열도 기본값으로 처리
const MODEL = process.env.OPENAI_JUDGE_MODEL?.trim() || "gpt-4o-mini";
const TIMEOUT_MS = 30_000;
/** AI에 보낼 이미지에서 한 칸의 크기(px). 16칸이면 512px로, 칸 경계가 또렷하면서 토큰이 적게 드는 크기 */
const IMAGE_TARGET_SIZE = 512;
const COMMENT_MAX_LENGTH = 60;
const EMPTY_COMMENT = "아무것도 그리지 않았어요.";

export interface JudgeEntry {
  score: number;
  comment: string;
}

export interface Judgement {
  first: JudgeEntry;
  second: JudgeEntry;
  /** null이면 무승부 (둘 다 빈 그림) */
  winner: "first" | "second" | null;
}

const ENTRY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    score: { type: "integer", description: "0 to 100" },
    comment: { type: "string", description: "One short friendly sentence in Korean" },
  },
  required: ["score", "comment"],
} as const;

/** AI가 이 형식의 JSON으로만 답하도록 강제 (Structured Outputs) */
const RESPONSE_FORMAT = {
  type: "json_schema",
  name: "battle_judgement",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: { first: ENTRY_SCHEMA, second: ENTRY_SCHEMA, winner: { type: "string", enum: ["first", "second"] } },
    required: ["first", "second", "winner"],
  },
} as const;

// 두 그림을 같은 기준으로 보도록 기준을 한 번에 주고, 점수가 같으면 승자를 정할 수 없으므로 동점을 피하게 함
const buildPrompt = (topic: string, size: number, seconds: number) =>
  `You are the judge of a ${seconds}-second pixel art drawing battle. Two players drew the same topic on a ${size}x${size} pixel canvas.
Topic: "${topic}" (written in Korean; interpret it the way a Korean speaker would).

Score each drawing from 0 to 100 with exactly the same standard:
- Topic fit (most important, about 70%): how clearly a viewer can tell it is "${topic}".
- Completeness and effort (about 30%): how finished and carefully drawn it looks.
These are tiny pixel drawings made in ${seconds} seconds on a white background. Do not penalize low resolution or simple style.
A blank or almost blank drawing gets 0 to 5. A drawing of something unrelated gets under 30.
Avoid giving the same score; "winner" must be the drawing with the higher score.
For each drawing, write "comment" as one short, kind sentence in Korean (해요체, under 40 characters) that mentions something specific about it.`;

interface ResponsesOutput {
  output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[];
  usage?: { input_tokens: number; output_tokens: number };
}

const toDataUrl = (drawing: Drawing) =>
  `data:image/png;base64,${drawingToPng(drawing, Math.max(1, Math.floor(IMAGE_TARGET_SIZE / drawing.size))).toString("base64")}`;

const clampScore = (value: unknown) => {
  const score = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
  return Math.min(100, Math.max(0, score));
};

const cleanComment = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, COMMENT_MAX_LENGTH) : "잘 그렸어요.";

/** OpenAI에 두 그림을 보내 점수·한 줄 평·승자를 받음. 실패하면 예외를 던지고, 다시 채점할지는 호출한 쪽이 정함 */
const requestJudgement = async (
  topic: string,
  seconds: number,
  first: Drawing,
  second: Drawing,
): Promise<{ first: JudgeEntry; second: JudgeEntry; winner: "first" | "second" }> => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY가 설정되지 않았습니다.");

  const response = await fetch(OPENAI_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      store: false,
      temperature: 0.2,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: buildPrompt(topic, first.size, seconds) },
            { type: "input_text", text: "First drawing:" },
            { type: "input_image", image_url: toDataUrl(first), detail: "low" },
            { type: "input_text", text: "Second drawing:" },
            { type: "input_image", image_url: toDataUrl(second), detail: "low" },
          ],
        },
      ],
      text: { format: RESPONSE_FORMAT },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(`OpenAI 채점 요청 실패: ${response.status} ${JSON.stringify(error)}`);
  }

  const { output, usage }: ResponsesOutput = await response.json();
  if (usage) console.info(`OpenAI judge usage: input ${usage.input_tokens}, output ${usage.output_tokens} tokens`);

  const content = output?.find(({ type }) => type === "message")?.content ?? [];
  const text = content.find(({ type }) => type === "output_text")?.text;
  if (!text) throw new Error(`OpenAI 채점 응답에 결과가 없습니다: ${JSON.stringify(content)}`);

  const parsed = JSON.parse(text) as Record<string, Record<string, unknown> | string>;
  const toEntry = (value: unknown): JudgeEntry => {
    const entry = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
    return { score: clampScore(entry.score), comment: cleanComment(entry.comment) };
  };
  return {
    first: toEntry(parsed.first),
    second: toEntry(parsed.second),
    winner: parsed.winner === "second" ? "second" : "first",
  };
};

/**
 * 같은 주제로 그린 두 그림을 채점
 * - 둘 다 빈 그림이면 AI를 부르지 않고 무승부
 * - 한쪽만 빈 그림이면 그 그림은 0점으로 고정하고, 그린 쪽이 이김
 * - AI는 먼저 보여준 그림을 더 좋게 보는 경향이 있어, 보여주는 순서를 무작위로 섞은 뒤 되돌림
 * - 점수가 같으면 AI가 고른 승자를 따름
 */
export const judgeDrawings = async (
  topic: string,
  seconds: number,
  first: Drawing,
  second: Drawing,
): Promise<Judgement> => {
  const isFirstEmpty = isEmptyPixels(first.pixels);
  const isSecondEmpty = isEmptyPixels(second.pixels);
  const empty: JudgeEntry = { score: 0, comment: EMPTY_COMMENT };

  if (isFirstEmpty && isSecondEmpty) return { first: empty, second: empty, winner: null };

  const swap = randomInt(2) === 1;
  const judged = swap
    ? await requestJudgement(topic, seconds, second, first)
    : await requestJudgement(topic, seconds, first, second);
  const firstEntry = isFirstEmpty ? empty : swap ? judged.second : judged.first;
  const secondEntry = isSecondEmpty ? empty : swap ? judged.first : judged.second;
  const aiWinner = swap ? (judged.winner === "first" ? "second" : "first") : judged.winner;

  let winner: "first" | "second";
  if (isFirstEmpty) winner = "second";
  else if (isSecondEmpty) winner = "first";
  else if (firstEntry.score !== secondEntry.score) winner = firstEntry.score > secondEntry.score ? "first" : "second";
  else winner = aiWinner;

  return { first: firstEntry, second: secondEntry, winner };
};
