-- 출력 단계에서 저장하는 최종 그림. QR로 들어온 다운로드 페이지(/share/{id})에서 읽음
create table if not exists public.drawings (
  id uuid primary key default gen_random_uuid(),
  size smallint not null check (size in (16, 20, 32, 40, 60, 64)),
  -- 칸마다 색상(hex) 또는 빈 칸(null)을 담은 배열
  pixels jsonb not null,
  created_at timestamptz not null default now()
);

-- 정책을 두지 않아 공개 키(anon)로는 읽고 쓸 수 없고, 서버의 service role 키로만 접근
alter table public.drawings enable row level security;

-- 캔버스 크기를 16·32칸에서 16~64칸 6가지로 늘림. 이미 만든 테이블에도 적용되도록 제약을 다시 둠
alter table public.drawings drop constraint if exists drawings_size_check;
alter table public.drawings add constraint drawings_size_check check (size in (16, 20, 32, 40, 60, 64));

-- 오래된 그림을 기간으로 찾아 정리할 때 전체를 훑지 않도록 저장 시각에 인덱스를 둠
create index if not exists drawings_created_at_idx on public.drawings (created_at);

-- API 요청 횟수 기록. 비용이 드는 AI 호출과 DB 저장이 무제한으로 일어나지 않도록 하루 단위로 셈
-- key: 요청한 IP의 해시값, 전체 합계는 '*'
create table if not exists public.api_usage (
  scope text not null,
  key text not null,
  day date not null,
  count integer not null default 0,
  primary key (scope, key, day)
);

alter table public.api_usage enable row level security;

-- IP별 한도와 전체 한도를 함께 확인하고, 둘 다 남아 있을 때만 1회 차감 (동시에 요청이 몰려도 한도를 넘지 않음)
create or replace function public.consume_api_quota(
  p_scope text,
  p_key text,
  p_key_limit integer,
  p_total_limit integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  insert into api_usage (scope, key, day, count) values (p_scope, p_key, today, 1)
  on conflict (scope, key, day) do update set count = api_usage.count + 1
  where api_usage.count < p_key_limit;
  if not found then
    return false;
  end if;

  insert into api_usage (scope, key, day, count) values (p_scope, '*', today, 1)
  on conflict (scope, key, day) do update set count = api_usage.count + 1
  where api_usage.count < p_total_limit;
  if not found then
    -- 전체 한도가 찼으면 앞에서 올린 IP별 횟수를 되돌림
    update api_usage set count = count - 1 where scope = p_scope and key = p_key and day = today;
    return false;
  end if;

  return true;
end;
$$;

-- 서버의 service role 키로만 호출할 수 있도록 공개 키에서는 실행 권한을 뺌
revoke execute on function public.consume_api_quota(text, text, integer, integer) from public, anon, authenticated;

-- 한도 확인에는 오늘 기록만 쓰므로, 비용 확인용으로 30일만 남기고 지난 기록은 매일 지움
-- 한국 시간 새벽 4시(UTC 19시)에 실행. 같은 이름으로 다시 실행하면 기존 작업을 덮어씀
create extension if not exists pg_cron;

select cron.schedule(
  'cleanup-api-usage',
  '0 19 * * *',
  $$delete from public.api_usage where day < (now() at time zone 'Asia/Seoul')::date - 30$$
);

-- ─────────────────────────────────────────────────────────────
-- 같이 하기(2인 대결)
-- 두 노트북은 서로 직접 연결하지 않고, 서버(API)를 거쳐 이 두 테이블의 상태를 함께 봄
-- 시각은 모두 서버(API)가 정해 저장하고, 클라이언트는 응답의 서버 시각과 자기 시계의 차이를 보정해 타이머를 띄움
-- ─────────────────────────────────────────────────────────────

-- 대결 방. 상태 흐름: waiting(상대 기다림) → playing(주제 공개·그리기) → judging(AI 채점) → finished(결과)
-- 채점을 여러 번 실패하면 failed, 방장이 나가거나 기다리는 시간이 지나면 cancelled
create table if not exists public.battle_rooms (
  id uuid primary key default gen_random_uuid(),
  -- 상대가 입장할 때 입력하는 4자리 숫자. 기다리는 방끼리만 겹치지 않으면 되므로 아래 부분 유니크 인덱스로 막음
  code text not null check (code ~ '^[0-9]{4}$'),
  status text not null default 'waiting'
    check (status in ('waiting', 'playing', 'judging', 'finished', 'failed', 'cancelled')),
  size smallint not null check (size in (16, 20, 32, 40, 60, 64)),
  duration_seconds smallint not null check (duration_seconds between 10 and 600),
  -- 상대가 입장하는 순간 서버가 무작위로 고름
  topic text,
  -- 참가자 확인용 토큰의 해시. 토큰 원문은 각 노트북에만 있음
  host_token_hash text not null,
  guest_token_hash text,
  -- 두 사람에게 똑같이 내려주는 그리기 시작·종료 시각
  starts_at timestamptz,
  ends_at timestamptz,
  -- 채점을 맡은 요청이 시작한 시각. 오래 끝나지 않으면 다른 요청이 이어받아 다시 채점함
  judging_started_at timestamptz,
  judge_attempts smallint not null default 0,
  -- finished인데 null이면 무승부(둘 다 빈 그림)
  winner text check (winner in ('host', 'guest')),
  -- 승자가 출력 단계로 넘어간 시각
  reward_claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists battle_rooms_waiting_code_idx on public.battle_rooms (code) where status = 'waiting';
create index if not exists battle_rooms_created_at_idx on public.battle_rooms (created_at);

alter table public.battle_rooms enable row level security;

-- 참가자별 제출 그림과 채점 결과. (방, 역할)이 기본 키라 같은 사람이 두 번 제출할 수 없음
create table if not exists public.battle_submissions (
  room_id uuid not null references public.battle_rooms (id) on delete cascade,
  role text not null check (role in ('host', 'guest')),
  -- 칸마다 색상(hex) 또는 빈 칸(null)을 담은 배열 (drawings.pixels와 같은 형식)
  pixels jsonb not null,
  score smallint check (score between 0 and 100),
  comment text,
  submitted_at timestamptz not null default now(),
  primary key (room_id, role)
);

alter table public.battle_submissions enable row level security;

-- 대결 기록은 결과를 보고 나면 필요 없으므로 하루 지난 방은 매일 지움 (제출 그림은 cascade로 함께 지워짐)
-- 한국 시간 새벽 4시 10분(UTC 19시 10분)에 실행
select cron.schedule(
  'cleanup-battle-rooms',
  '10 19 * * *',
  $$delete from public.battle_rooms where created_at < now() - interval '1 day'$$
);
