import { createHash, randomBytes, randomInt } from "node:crypto";
import {
  BATTLE_CODE_LENGTH,
  BATTLE_DRAW_SECONDS,
  BATTLE_GRID_SIZE,
  BATTLE_SUBMIT_GRACE_SECONDS,
  BATTLE_TOPIC_REVEAL_SECONDS,
  BATTLE_TOPICS,
  BATTLE_WAITING_TTL_SECONDS,
} from "@/constants";
import type {
  BattleEntry,
  BattleRole,
  BattleRoomState,
  BattleSession,
  BattleStatus,
  Drawing,
  GridSize,
  Pixels,
} from "@/types";
import { createEmptyPixels } from "@/utils/pixel";
import { judgeDrawings } from "./battleJudge";
import { isValidDrawing } from "./drawingStore";
import { getSupabase } from "./supabase";

/**
 * 같이 하기(2인 대결) 방의 상태를 DB에 두고 진행시킴
 * Vercel 함수는 요청마다 다른 인스턴스에서 돌 수 있어 메모리에 방을 들고 있을 수 없으므로,
 * 모든 상태 변경은 "지금 상태가 X일 때만 바꿈" 조건을 붙인 UPDATE 한 번으로 처리해 두 요청이 동시에 와도 한쪽만 성공하게 함
 */

const ROOMS = "battle_rooms";
const SUBMISSIONS = "battle_submissions";
const ROOM_COLUMNS =
  "id, code, status, size, duration_seconds, topic, host_token_hash, guest_token_hash, starts_at, ends_at, judging_started_at, judge_attempts, winner, created_at";
const UNIQUE_VIOLATION = "23505";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 기다리는 방 코드가 겹치면 새 코드로 다시 시도하는 횟수. 기다리는 방이 수천 개가 아니면 거의 한 번에 됨 */
const CODE_ATTEMPTS = 10;
/**
 * 제출 마감(종료 + 유예) 뒤 채점을 시작하기 전에 더 기다리는 시간(ms)
 * 서버 인스턴스끼리 시계가 조금 어긋나도, 마감 직전에 받은 제출을 채점이 빠뜨리지 않게 함
 */
const JUDGE_START_DELAY_MS = 2000;
/** 채점을 맡은 요청이 이 시간 안에 끝내지 못하면(함수가 중간에 종료되는 등) 다른 요청이 이어받음 */
const JUDGE_STALE_MS = 60_000;
/** 채점을 이만큼 실패하면 더 시도하지 않고 failed로 둠 */
const MAX_JUDGE_ATTEMPTS = 3;

interface RoomRow {
  id: string;
  code: string;
  status: BattleStatus;
  size: GridSize;
  duration_seconds: number;
  topic: string | null;
  host_token_hash: string;
  guest_token_hash: string | null;
  starts_at: string | null;
  ends_at: string | null;
  judging_started_at: string | null;
  judge_attempts: number;
  winner: BattleRole | null;
  created_at: string;
}

interface SubmissionRow {
  role: BattleRole;
  pixels: Pixels;
  score: number | null;
  comment: string | null;
}

/** 클라이언트에 그대로 돌려줄 수 있는 오류. status는 HTTP 상태 */
export class BattleError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 410,
    message: string,
  ) {
    super(message);
  }
}

const ROOM_NOT_FOUND = "방을 찾을 수 없어요.";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const createToken = () => randomBytes(24).toString("base64url");
const createCode = () => String(randomInt(10 ** BATTLE_CODE_LENGTH)).padStart(BATTLE_CODE_LENGTH, "0");
const pickTopic = () => BATTLE_TOPICS[randomInt(BATTLE_TOPICS.length)];
const toTime = (value: string | null) => (value === null ? null : Date.parse(value));

const findRoom = async (id: string): Promise<RoomRow | null> => {
  // uuid가 아닌 값으로 조회하면 DB가 형식 오류를 내므로 미리 거름
  if (!UUID_PATTERN.test(id)) return null;
  const { data, error } = await getSupabase().from(ROOMS).select(ROOM_COLUMNS).eq("id", id).maybeSingle<RoomRow>();
  if (error) throw error;
  return data;
};

/** 토큰으로 이 방의 참가자인지 확인하고 역할을 돌려줌. 방이 없거나 참가자가 아니면 같은 404로 답해 방이 있는지도 드러내지 않음 */
const authenticate = async (id: string, token: string): Promise<{ room: RoomRow; role: BattleRole }> => {
  const room = token ? await findRoom(id) : null;
  if (!room) throw new BattleError(404, ROOM_NOT_FOUND);

  const tokenHash = hashToken(token);
  if (room.host_token_hash === tokenHash) return { room, role: "host" };
  if (room.guest_token_hash === tokenHash) return { room, role: "guest" };
  throw new BattleError(404, ROOM_NOT_FOUND);
};

/** 기다리는 시간이 지난 방을 닫아, 그 방의 코드를 새 방이 쓸 수 있게 하고 늦게 입력한 코드로 들어가지 않게 함 */
const expireWaitingRooms = async () => {
  const expiredBefore = new Date(Date.now() - BATTLE_WAITING_TTL_SECONDS * 1000).toISOString();
  const { error } = await getSupabase()
    .from(ROOMS)
    .update({ status: "cancelled" })
    .eq("status", "waiting")
    .lt("created_at", expiredBefore);
  if (error) throw error;
};

const toEntry = (room: RoomRow, submission: SubmissionRow | undefined): BattleEntry => ({
  drawing: { size: room.size, pixels: submission?.pixels ?? createEmptyPixels(room.size) },
  score: submission?.score ?? 0,
  comment: submission?.comment ?? "",
});

/** 참가자 한 명에게 보여줄 방 상태. 상대의 그림과 점수는 결과가 나온 뒤에만 담음 */
const buildState = async (room: RoomRow, role: BattleRole): Promise<BattleRoomState> => {
  let submissions: SubmissionRow[] = [];
  if (room.status !== "waiting" && room.status !== "cancelled") {
    const columns = room.status === "finished" ? "role, pixels, score, comment" : "role";
    const { data, error } = await getSupabase().from(SUBMISSIONS).select(columns).eq("room_id", room.id);
    if (error) throw error;
    submissions = data as unknown as SubmissionRow[];
  }
  const findSubmission = (target: BattleRole) => submissions.find((submission) => submission.role === target);

  return {
    id: room.id,
    code: room.code,
    role,
    status: room.status,
    size: room.size,
    duration: room.duration_seconds,
    topic: room.topic,
    startsAt: toTime(room.starts_at),
    endsAt: toTime(room.ends_at),
    submitted: { host: findSubmission("host") !== undefined, guest: findSubmission("guest") !== undefined },
    result:
      room.status === "finished"
        ? {
            winner: room.winner,
            host: toEntry(room, findSubmission("host")),
            guest: toEntry(room, findSubmission("guest")),
          }
        : null,
    serverNow: Date.now(),
  };
};

/** 방을 만들고 방장으로 입장 */
export const createRoom = async (): Promise<{ session: BattleSession; room: BattleRoomState }> => {
  await expireWaitingRooms();
  const token = createToken();

  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const { data, error } = await getSupabase()
      .from(ROOMS)
      .insert({
        code: createCode(),
        size: BATTLE_GRID_SIZE,
        duration_seconds: BATTLE_DRAW_SECONDS,
        host_token_hash: hashToken(token),
      })
      .select(ROOM_COLUMNS)
      .single<RoomRow>();
    // 기다리는 방끼리 코드가 겹치면 부분 유니크 인덱스에 걸리므로 새 코드로 다시 시도
    if (error?.code === UNIQUE_VIOLATION) continue;
    if (error) throw error;
    return { session: { roomId: data.id, token }, room: await buildState(data, "host") };
  }
  throw new Error("겹치지 않는 방 코드를 만들지 못했습니다.");
};

/** 코드로 방에 들어감. 들어가는 순간 주제와 두 사람이 함께 쓸 시작·종료 시각이 정해짐 */
export const joinRoom = async (code: string): Promise<{ session: BattleSession; room: BattleRoomState }> => {
  await expireWaitingRooms();
  const supabase = getSupabase();
  const { data: room, error } = await supabase
    .from(ROOMS)
    .select(ROOM_COLUMNS)
    .eq("code", code)
    .eq("status", "waiting")
    .maybeSingle<RoomRow>();
  if (error) throw error;
  if (!room) throw new BattleError(404, "코드에 맞는 방이 없어요. 코드를 다시 확인해주세요.");

  const token = createToken();
  const startsAt = Date.now() + BATTLE_TOPIC_REVEAL_SECONDS * 1000;
  const endsAt = startsAt + room.duration_seconds * 1000;
  // 두 사람이 같은 코드를 동시에 입력해도 아직 아무도 들어오지 않은 방일 때만 바뀌므로 한 명만 들어감
  const { data: joined, error: joinError } = await supabase
    .from(ROOMS)
    .update({
      status: "playing",
      guest_token_hash: hashToken(token),
      topic: pickTopic(),
      starts_at: new Date(startsAt).toISOString(),
      ends_at: new Date(endsAt).toISOString(),
    })
    .eq("id", room.id)
    .eq("status", "waiting")
    .is("guest_token_hash", null)
    .select(ROOM_COLUMNS)
    .maybeSingle<RoomRow>();
  if (joinError) throw joinError;
  if (!joined) throw new BattleError(409, "이미 다른 사람이 들어간 방이에요.");

  return { session: { roomId: joined.id, token }, room: await buildState(joined, "guest") };
};

/** 채점을 시작해야 하는 상태인지. 마감이 지났는데 아직 그리기 상태이거나, 채점을 맡은 요청이 멈춘 경우 */
const needsJudging = (room: RoomRow, now: number) => {
  if (room.status === "playing") {
    const endsAt = toTime(room.ends_at);
    return endsAt !== null && now > endsAt + BATTLE_SUBMIT_GRACE_SECONDS * 1000 + JUDGE_START_DELAY_MS;
  }
  if (room.status === "judging") {
    const startedAt = toTime(room.judging_started_at);
    return startedAt === null || now - startedAt > JUDGE_STALE_MS;
  }
  return false;
};

/**
 * 참가자가 주기적으로 불러 가는 방 상태
 * 상대가 창을 닫아 제출이 오지 않아도 남은 사람이 결과를 받을 수 있도록, 조회할 때 마감이 지났으면 채점을 시작하라고 알려 줌
 */
export const getRoomState = async (
  id: string,
  token: string,
): Promise<{ room: BattleRoomState; shouldJudge: boolean }> => {
  const auth = await authenticate(id, token);
  let { room } = auth;
  const now = Date.now();

  if (room.status === "waiting" && now - Date.parse(room.created_at) > BATTLE_WAITING_TTL_SECONDS * 1000) {
    const { data, error } = await getSupabase()
      .from(ROOMS)
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "waiting")
      .select(ROOM_COLUMNS)
      .maybeSingle<RoomRow>();
    if (error) throw error;
    // 그사이 상대가 들어왔다면 바뀌지 않으므로 다시 읽음
    room = data ?? (await findRoom(id)) ?? room;
  }

  return { room: await buildState(room, auth.role), shouldJudge: needsJudging(room, now) };
};

/** 그림을 제출. 한 사람이 한 번만 낼 수 있고, 이미 냈으면 다시 저장하지 않고 성공으로 처리(자동 제출을 다시 보낸 경우) */
export const submitDrawing = async (
  id: string,
  token: string,
  pixels: unknown,
): Promise<{ bothSubmitted: boolean }> => {
  const { room, role } = await authenticate(id, token);
  if (!isValidDrawing({ size: room.size, pixels })) throw new BattleError(400, "그림이 올바르지 않아요.");

  const startsAt = toTime(room.starts_at);
  const endsAt = toTime(room.ends_at);
  if (room.status !== "playing" || startsAt === null || endsAt === null) {
    throw new BattleError(409, "지금은 제출할 수 없어요.");
  }
  const now = Date.now();
  if (now < startsAt) throw new BattleError(409, "아직 그리기가 시작되지 않았어요.");
  if (now > endsAt + BATTLE_SUBMIT_GRACE_SECONDS * 1000) throw new BattleError(410, "제출 시간이 지났어요.");

  const supabase = getSupabase();
  const { error } = await supabase.from(SUBMISSIONS).insert({ room_id: id, role, pixels });
  if (error && error.code !== UNIQUE_VIOLATION) throw error;

  const { count, error: countError } = await supabase
    .from(SUBMISSIONS)
    .select("role", { count: "exact", head: true })
    .eq("room_id", id);
  if (countError) throw countError;
  return { bothSubmitted: count === 2 };
};

/**
 * 두 그림을 채점해 승패를 확정함. 응답을 보낸 뒤(after) 실행되므로 예외를 던지지 않고 결과를 DB에 남김
 * 여러 요청이 동시에 불러도 "그리기 중이거나, 채점이 멈춘 방"을 채점 중으로 바꾸는 데 성공한 요청 하나만 채점함
 */
export const runJudging = async (id: string) => {
  const supabase = getSupabase();
  const startedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - JUDGE_STALE_MS).toISOString();

  const { data: room, error } = await supabase
    .from(ROOMS)
    .update({ status: "judging", judging_started_at: startedAt })
    .eq("id", id)
    .or(`status.eq.playing,and(status.eq.judging,judging_started_at.lt."${staleBefore}")`)
    .select(ROOM_COLUMNS)
    .maybeSingle<RoomRow>();
  if (error) {
    console.error("채점을 시작하지 못했습니다.", error);
    return;
  }
  // 다른 요청이 이미 채점 중이거나 끝냈음
  if (!room) return;

  const attempts = room.judge_attempts + 1;
  // 그사이 멈춘 것으로 보고 다른 요청이 이어받았다면, 늦게 끝난 이 요청은 결과를 덮어쓰지 않음
  const updateIfStillJudging = (values: Record<string, unknown>) =>
    supabase.from(ROOMS).update(values).eq("id", id).eq("status", "judging").eq("judging_started_at", startedAt);

  try {
    const { data, error: submissionError } = await supabase
      .from(SUBMISSIONS)
      .select("role, pixels")
      .eq("room_id", id);
    if (submissionError) throw submissionError;

    const submissions = data as Pick<SubmissionRow, "role" | "pixels">[];
    // 제출하지 못한 사람(창을 닫는 등)은 빈 그림으로 채점
    const drawingOf = (role: BattleRole): Drawing => ({
      size: room.size,
      pixels: submissions.find((submission) => submission.role === role)?.pixels ?? createEmptyPixels(room.size),
    });
    const host = drawingOf("host");
    const guest = drawingOf("guest");
    const judgement = await judgeDrawings(room.topic ?? "", room.duration_seconds, host, guest);

    const { error: saveError } = await supabase.from(SUBMISSIONS).upsert(
      [
        { room_id: id, role: "host", pixels: host.pixels, ...judgement.first },
        { room_id: id, role: "guest", pixels: guest.pixels, ...judgement.second },
      ],
      { onConflict: "room_id,role" },
    );
    if (saveError) throw saveError;

    const winner = judgement.winner === null ? null : judgement.winner === "first" ? "host" : "guest";
    const { error: finishError } = await updateIfStillJudging({
      status: "finished",
      winner,
      judge_attempts: attempts,
    });
    if (finishError) throw finishError;
  } catch (judgeError) {
    console.error(`대결 채점 실패 (${attempts}/${MAX_JUDGE_ATTEMPTS}회)`, judgeError);
    // 횟수가 남았으면 채점 시작 시각을 아주 옛날로 돌려, 다음 조회에서 바로 다시 채점하게 함
    const { error: failError } = await updateIfStillJudging(
      attempts >= MAX_JUDGE_ATTEMPTS
        ? { status: "failed", judge_attempts: attempts }
        : { judging_started_at: new Date(0).toISOString(), judge_attempts: attempts },
    );
    if (failError) console.error("채점 실패를 기록하지 못했습니다.", failError);
  }
};

/** 승자인지 서버에서 확인한 뒤, 출력 단계에서 쓸 원본 그림을 돌려줌 (클라이언트가 다른 그림으로 바꿔치기할 수 없음) */
export const claimReward = async (id: string, token: string): Promise<Drawing> => {
  const { room, role } = await authenticate(id, token);
  if (room.status !== "finished" || room.winner !== role) {
    throw new BattleError(403, "승자만 스티커를 만들 수 있어요.");
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from(SUBMISSIONS)
    .select("pixels")
    .eq("room_id", id)
    .eq("role", role)
    .single<Pick<SubmissionRow, "pixels">>();
  if (error) throw error;

  // 처음 출력 단계로 넘어간 시각만 남김. 새로고침해 다시 받아도 같은 그림이라 막지 않음
  const { error: claimError } = await supabase
    .from(ROOMS)
    .update({ reward_claimed_at: new Date().toISOString() })
    .eq("id", id)
    .is("reward_claimed_at", null);
  if (claimError) console.error("출력 기록을 남기지 못했습니다.", claimError);

  return { size: room.size, pixels: data.pixels };
};

/** 방장이 상대를 기다리다 나가면 방을 닫아 코드로 들어오지 못하게 함. 대결이 시작된 뒤에는 남은 사람이 계속 진행함 */
export const leaveRoom = async (id: string, token: string) => {
  const { room, role } = await authenticate(id, token);
  if (role !== "host" || room.status !== "waiting") return;

  const { error } = await getSupabase().from(ROOMS).update({ status: "cancelled" }).eq("id", id).eq("status", "waiting");
  if (error) throw error;
};
