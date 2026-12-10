-- QR Code + Student Login Attendance Token System
-- Run this in your Supabase SQL Editor to initialize the database.

-- 1. Lecture Sessions
create table if not exists public.sessions (
  lecture_id text primary key,
  title text not null,
  totp_secret text not null,
  step_seconds integer not null default 30 check (step_seconds between 10 and 120),
  valid_for_lab_date date not null,
  allow_any_date boolean not null default false,
  enforce_roster boolean not null default false,
  is_active boolean not null default true,
  created_by text,
  created_at timestamptz not null default now()
);

-- 2. Optional Course Roster (CSV Upload)
create table if not exists public.roster (
  student_email text primary key,
  full_name text not null,
  course_code text not null default 'DEFAULT',
  created_at timestamptz not null default now()
);

-- 3. Single-Use Attendance Tokens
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

-- 4. Staff Users (Professors & TAs)
create table if not exists public.staff_users (
  email text primary key,
  role text not null check (role in ('PROFESSOR', 'TA')),
  full_name text,
  created_at timestamptz not null default now()
);

-- 5. Row Level Security (RLS)
alter table public.sessions enable row level security;
alter table public.roster enable row level security;
alter table public.tokens enable row level security;
alter table public.staff_users enable row level security;

-- Students can read their own tokens (API routes use service_role for minting/redeeming
-- so totp_secret on sessions is never exposed to clients).
create policy "Students can view own tokens"
  on public.tokens
  for select
  to authenticated
  using (lower(student_email) = lower(auth.jwt() ->> 'email'));

-- Staff can view staff_users
create policy "Authenticated users can check own staff status"
  on public.staff_users
  for select
  to authenticated
  using (lower(email) = lower(auth.jwt() ->> 'email'));
