-- =============================================================================
-- AttendPass — GitHub Pages + Supabase (Auth + PostgreSQL RPCs) Schema
-- Run this entire script in your Supabase SQL Editor.
-- =============================================================================

create extension if not exists pgcrypto;

-- 1. App Settings (University Email Domain)
create table if not exists public.app_settings (
  key text primary key,
  value text not null
);

insert into public.app_settings (key, value)
values ('allowed_email_domain', 'haw-hamburg.de')
on conflict (key) do nothing;

-- 2. Staff Users (Professors & TAs — add your staff emails here!)
create table if not exists public.staff_users (
  email text primary key,
  role text not null check (role in ('PROFESSOR', 'TA')),
  full_name text,
  created_at timestamptz not null default now()
);

-- Example: uncomment and replace with your HAW Hamburg staff emails
-- insert into public.staff_users (email, role, full_name)
-- values ('prof@haw-hamburg.de', 'PROFESSOR', 'Prof. Example')
-- on conflict (email) do nothing;

-- 3. Lecture Sessions
create table if not exists public.sessions (
  lecture_id text primary key,
  title text not null,
  totp_secret text not null default encode(gen_random_bytes(32), 'hex'),
  step_seconds integer not null default 30 check (step_seconds between 10 and 120),
  valid_for_lab_date date not null,
  allow_any_date boolean not null default false,
  enforce_roster boolean not null default false,
  is_active boolean not null default true,
  created_by text,
  created_at timestamptz not null default now()
);

-- 4. Optional Course Roster (CSV Upload)
create table if not exists public.roster (
  student_email text primary key,
  full_name text not null,
  course_code text not null default 'DEFAULT',
  created_at timestamptz not null default now()
);

-- 5. Single-Use Attendance Tokens
create table if not exists public.tokens (
  token_id text primary key,
  student_email text not null,
  student_name text,
  lecture_id text not null references public.sessions(lecture_id) on delete cascade,
  valid_for_lab_date date not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REDEEMED', 'EXPIRED')),
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by text,
  constraint tokens_unique_student_lecture unique (student_email, lecture_id)
);

create index if not exists idx_tokens_student_email on public.tokens (student_email);
create index if not exists idx_tokens_lecture_id on public.tokens (lecture_id);
create index if not exists idx_tokens_status on public.tokens (status);

-- =============================================================================
-- Helper Functions & TOTP (executed securely inside Postgres)
-- =============================================================================

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff_users
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function public.compute_totp_code(
  p_secret text,
  p_step_seconds integer default 30,
  p_step_offset integer default 0,
  p_now timestamptz default now()
)
returns text
language plpgsql
immutable
as $$
declare
  v_step bigint;
  v_counter bytea;
  v_hmac bytea;
  v_offset int;
  v_binary int;
  v_otp int;
begin
  v_step := floor(extract(epoch from p_now) / p_step_seconds)::bigint + p_step_offset;
  -- Convert 64-bit big-endian integer to 8-byte bytea
  v_counter := decode(lpad(to_hex(v_step), 16, '0'), 'hex');
  v_hmac := hmac(v_counter, convert_to(p_secret, 'utf8'), 'sha256');
  v_offset := get_byte(v_hmac, 31) & 15;
  v_binary :=
    ((get_byte(v_hmac, v_offset) & 127) << 24) |
    ((get_byte(v_hmac, v_offset + 1) & 255) << 16) |
    ((get_byte(v_hmac, v_offset + 2) & 255) << 8) |
    (get_byte(v_hmac, v_offset + 3) & 255);
  v_otp := v_binary % 1000000;
  return lpad(v_otp::text, 6, '0');
end;
$$;

-- =============================================================================
-- RPC 1: Get Rotating QR Code for Projector (Staff Only)
-- =============================================================================
create or replace function public.get_lecture_qr_payload(p_lecture_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.sessions%rowtype;
  v_now timestamptz := now();
  v_epoch bigint;
  v_code text;
  v_seconds_remaining int;
  v_claimed_count int;
begin
  if not public.is_staff() then
    return jsonb_build_object('ok', false, 'error', 'Staff authorization required.');
  end if;

  select * into v_session from public.sessions where lecture_id = p_lecture_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Session not found.');
  end if;

  v_epoch := floor(extract(epoch from v_now))::bigint;
  v_code := public.compute_totp_code(v_session.totp_secret, v_session.step_seconds, 0, v_now);
  v_seconds_remaining := v_session.step_seconds - (v_epoch % v_session.step_seconds)::int;
  if v_seconds_remaining <= 0 then
    v_seconds_remaining := v_session.step_seconds;
  end if;

  select count(*) into v_claimed_count from public.tokens where lecture_id = p_lecture_id;

  return jsonb_build_object(
    'ok', true,
    'lecture_id', v_session.lecture_id,
    'title', v_session.title,
    'is_active', v_session.is_active,
    'valid_for_lab_date', v_session.valid_for_lab_date,
    'step_seconds', v_session.step_seconds,
    'code', v_code,
    'seconds_remaining', v_seconds_remaining,
    'claimed_count', v_claimed_count
  );
end;
$$;

-- =============================================================================
-- RPC 2: Student Claims a Single-Use Attendance Token
-- =============================================================================
create or replace function public.claim_attendance_token(
  p_lecture_id text,
  p_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_domain text;
  v_allowed_raw text;
  v_session public.sessions%rowtype;
  v_existing public.tokens%rowtype;
  v_roster public.roster%rowtype;
  v_now timestamptz := now();
  v_code_current text;
  v_code_prev text;
  v_token_id text;
  v_student_name text;
  v_created public.tokens%rowtype;
begin
  v_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  if v_email = '' then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'error', 'Please sign in first.');
  end if;

  select value into v_allowed_raw from public.app_settings where key = 'allowed_email_domain';
  v_allowed_raw := lower(coalesce(v_allowed_raw, 'haw-hamburg.de'));
  v_domain := split_part(v_email, '@', 2);

  if v_allowed_raw <> '*' and not (v_domain = any(string_to_array(replace(v_allowed_raw, ' ', ''), ','))) then
    return jsonb_build_object(
      'ok', false,
      'code', 'DOMAIN_NOT_ALLOWED',
      'error', 'Only @' || v_allowed_raw || ' university emails may claim tokens.'
    );
  end if;

  select * into v_session from public.sessions where lecture_id = trim(p_lecture_id);
  if not found then
    return jsonb_build_object('ok', false, 'code', 'SESSION_NOT_FOUND', 'error', 'Lecture session not found.');
  end if;

  if not v_session.is_active then
    return jsonb_build_object('ok', false, 'code', 'SESSION_INACTIVE', 'error', 'This lecture session is closed.');
  end if;

  -- Check if student already claimed a token for this lecture
  select * into v_existing
  from public.tokens
  where lower(student_email) = v_email and lecture_id = v_session.lecture_id;

  if found then
    return jsonb_build_object(
      'ok', true,
      'alreadyClaimed', true,
      'token', to_jsonb(v_existing),
      'sessionTitle', v_session.title
    );
  end if;

  -- Verify rotating TOTP code (current window or 1 prior window)
  v_code_current := public.compute_totp_code(v_session.totp_secret, v_session.step_seconds, 0, v_now);
  v_code_prev := public.compute_totp_code(v_session.totp_secret, v_session.step_seconds, -1, v_now);

  if trim(p_code) <> v_code_current and trim(p_code) <> v_code_prev then
    return jsonb_build_object(
      'ok', false,
      'code', 'INVALID_TOTP',
      'error', 'This QR code has expired or is invalid. Please scan the live projector screen again.'
    );
  end if;

  v_student_name := coalesce(
    nullif(auth.jwt() -> 'user_metadata' ->> 'full_name', ''),
    initcap(replace(split_part(v_email, '@', 1), '.', ' '))
  );

  if v_session.enforce_roster then
    select * into v_roster from public.roster where lower(student_email) = v_email;
    if not found then
      return jsonb_build_object(
        'ok', false,
        'code', 'NOT_IN_ROSTER',
        'error', v_email || ' is not on the enrolled course roster.'
      );
    end if;
    v_student_name := coalesce(nullif(v_roster.full_name, ''), v_student_name);
  end if;

  v_token_id := 'tok_' || encode(gen_random_bytes(6), 'hex');

  insert into public.tokens (
    token_id, student_email, student_name, lecture_id, valid_for_lab_date, status
  ) values (
    v_token_id, v_email, v_student_name, v_session.lecture_id, v_session.valid_for_lab_date, 'ACTIVE'
  )
  returning * into v_created;

  return jsonb_build_object(
    'ok', true,
    'alreadyClaimed', false,
    'token', to_jsonb(v_created),
    'sessionTitle', v_session.title
  );
end;
$$;

-- =============================================================================
-- RPC 3: TA / Professor Atomically Redeems & Burns a Token
-- =============================================================================
create or replace function public.redeem_attendance_token(
  p_token_id text,
  p_today date default current_date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_email text;
  v_token public.tokens%rowtype;
  v_session public.sessions%rowtype;
  v_updated public.tokens%rowtype;
begin
  if not public.is_staff() then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Staff authorization required.');
  end if;

  v_staff_email := lower(coalesce(auth.jwt() ->> 'email', 'staff'));

  select * into v_token from public.tokens where token_id = trim(p_token_id);
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Invalid QR code — attendance token not found.');
  end if;

  if v_token.status = 'REDEEMED' then
    return jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_REDEEMED',
      'token', to_jsonb(v_token),
      'message', 'Already Redeemed at ' || to_char(v_token.redeemed_at at time zone 'Europe/Berlin', 'HH24:MI') || '.'
    );
  end if;

  if v_token.status = 'EXPIRED' then
    return jsonb_build_object(
      'ok', false,
      'code', 'EXPIRED',
      'token', to_jsonb(v_token),
      'message', 'This token has expired and can no longer be redeemed.'
    );
  end if;

  select * into v_session from public.sessions where lecture_id = v_token.lecture_id;
  if not coalesce(v_session.allow_any_date, false) and v_token.valid_for_lab_date <> p_today then
    return jsonb_build_object(
      'ok', false,
      'code', 'WRONG_DATE',
      'token', to_jsonb(v_token),
      'message', 'Wrong lab date — valid for ' || v_token.valid_for_lab_date::text || ', today is ' || p_today::text || '.'
    );
  end if;

  update public.tokens
  set status = 'REDEEMED',
      redeemed_at = now(),
      redeemed_by = v_staff_email
  where token_id = trim(p_token_id)
    and status = 'ACTIVE'
  returning * into v_updated;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_REDEEMED',
      'token', to_jsonb(v_token),
      'message', 'Already Redeemed concurrently.'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'REDEEMED_OK',
    'token', to_jsonb(v_updated),
    'message', 'Redeemed for ' || coalesce(v_updated.student_name, v_updated.student_email) || ' — ' || v_updated.lecture_id || ' Token Used.'
  );
end;
$$;

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================

alter table public.app_settings enable row level security;
alter table public.staff_users enable row level security;
alter table public.sessions enable row level security;
alter table public.roster enable row level security;
alter table public.tokens enable row level security;

-- Staff check
create policy "Users can view own staff entry"
  on public.staff_users for select to authenticated
  using (lower(email) = lower(auth.jwt() ->> 'email'));

-- Sessions: staff can manage all; students never read totp_secret directly
create policy "Staff can manage sessions"
  on public.sessions for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- Roster: staff only
create policy "Staff can manage roster"
  on public.roster for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- Tokens: students see own tokens; staff can see and expire all tokens
create policy "Students view own tokens"
  on public.tokens for select to authenticated
  using (lower(student_email) = lower(auth.jwt() ->> 'email'));

create policy "Staff manage all tokens"
  on public.tokens for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());
