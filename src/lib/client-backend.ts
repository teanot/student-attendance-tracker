'use client';

import {
  deriveDisplayNameFromEmail,
  getAllowedEmailDomains,
  getAppBaseUrl,
  getStaffPin,
  getTodayDateString,
  isConfiguredStaffEmail,
  isDemoMode,
  isEmailAllowed,
} from './config';
import { getSupabaseBrowserClient } from './supabase-browser';
import {
  computeTotpCodeWeb,
  generateTokenIdWeb,
  generateTotpSecretWeb,
  getTotpWindowInfoWeb,
  verifyTotpCodeWeb,
} from './totp-web';
import type {
  AttendanceToken,
  AuthUser,
  LectureSession,
  PublicLectureSession,
  RedeemTokenResult,
  RosterEntry,
} from './types';

export interface AuthState {
  user: AuthUser | null;
  isStaff: boolean;
  demoMode: boolean;
  allowedDomains: string[];
  hasStaffPinConfigured: boolean;
}

export interface QrPayload {
  lecture_id: string;
  title: string;
  is_active: boolean;
  valid_for_lab_date: string;
  step_seconds: number;
  code: string;
  claim_url: string;
  seconds_remaining: number;
  claimed_count: number;
}

export interface EnrichedToken extends AttendanceToken {
  lecture_title?: string;
}

const DEMO_DB_KEY = 'attendpass_demo_db_v2';
const DEMO_USER_KEY = 'attendpass_demo_user_v1';
const DEMO_STAFF_PIN_KEY = 'attendpass_staff_pin_unlocked_v1';

interface DemoDb {
  sessions: LectureSession[];
  tokens: AttendanceToken[];
  roster: RosterEntry[];
}

function loadDemoDb(): DemoDb {
  const raw = localStorage.getItem(DEMO_DB_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DemoDb;
      return {
        sessions: parsed.sessions ?? [],
        tokens: parsed.tokens ?? [],
        roster: parsed.roster ?? [],
      };
    } catch {
      // Fall through to seed
    }
  }

  const today = getTodayDateString();
  const seed: DemoDb = {
    sessions: [
      {
        lecture_id: 'LECTURE_12',
        title: 'Lecture 12 — Distributed Systems & Consensus',
        // Deterministic secret in Demo Mode so scanning from a phone works without Supabase
        totp_secret: 'attendpass-demo-lecture-12-secret-key',
        step_seconds: 30,
        valid_for_lab_date: today,
        allow_any_date: false,
        enforce_roster: false,
        is_active: true,
        created_by: 'prof@haw-hamburg.de',
        created_at: new Date().toISOString(),
      },
    ],
    tokens: [],
    roster: [
      {
        student_email: 'alex.morgan@haw-hamburg.de',
        full_name: 'Alex Morgan',
        course_code: 'CS-401',
        created_at: new Date().toISOString(),
      },
      {
        student_email: 'samira.patel@haw-hamburg.de',
        full_name: 'Samira Patel',
        course_code: 'CS-401',
        created_at: new Date().toISOString(),
      },
    ],
  };
  saveDemoDb(seed);
  return seed;
}

function saveDemoDb(db: DemoDb) {
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
}

function toPublicSession(s: LectureSession): PublicLectureSession {
  return {
    lecture_id: s.lecture_id,
    title: s.title,
    step_seconds: s.step_seconds,
    valid_for_lab_date: s.valid_for_lab_date,
    allow_any_date: s.allow_any_date,
    enforce_roster: s.enforce_roster,
    is_active: s.is_active,
    created_at: s.created_at,
  };
}

function buildClaimUrl(lectureId: string, code: string): string {
  const baseUrl = getAppBaseUrl();
  return `${baseUrl}/claim/?session=${encodeURIComponent(
    lectureId
  )}&code=${encodeURIComponent(code)}`;
}

// ============================================================================
// Auth
// ============================================================================

export function subscribeAuthChanges(onChange: () => void): () => void {
  window.addEventListener('attendpass-auth-changed', onChange);
  const sb = getSupabaseBrowserClient();
  const { data: sub } = sb
    ? sb.auth.onAuthStateChange((event) => {
        if (
          event === 'SIGNED_IN' ||
          event === 'SIGNED_OUT' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED'
        ) {
          onChange();
        }
      })
    : { data: null };

  return () => {
    window.removeEventListener('attendpass-auth-changed', onChange);
    sub?.subscription.unsubscribe();
  };
}

export async function getAuthState(): Promise<AuthState> {
  const demo = isDemoMode();
  const allowedDomains = getAllowedEmailDomains();
  const hasStaffPinConfigured = demo && Boolean(getStaffPin());

  if (demo) {
    const rawUser = localStorage.getItem(DEMO_USER_KEY);
    const user: AuthUser | null = rawUser ? JSON.parse(rawUser) : null;
    const pinUnlocked = localStorage.getItem(DEMO_STAFF_PIN_KEY) === 'true';
    const isStaff =
      pinUnlocked ||
      Boolean(user && (user.role === 'PROFESSOR' || user.role === 'TA'));
    return {
      user,
      isStaff,
      demoMode: true,
      allowedDomains,
      hasStaffPinConfigured,
    };
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return {
      user: null,
      isStaff: false,
      demoMode: false,
      allowedDomains,
      hasStaffPinConfigured: false,
    };
  }

  const {
    data: { user: sbUser },
  } = await supabase.auth.getUser();

  if (!sbUser?.email) {
    return {
      user: null,
      isStaff: false,
      demoMode: false,
      allowedDomains,
      hasStaffPinConfigured: false,
    };
  }

  const email = sbUser.email.toLowerCase();
  if (!isEmailAllowed(email)) {
    await supabase.auth.signOut();
    return {
      user: null,
      isStaff: false,
      demoMode: false,
      allowedDomains,
      hasStaffPinConfigured: false,
    };
  }

  const { data: staffRow } = await supabase
    .from('staff_users')
    .select('role')
    .eq('email', email)
    .maybeSingle();

  const role =
    (staffRow?.role as 'PROFESSOR' | 'TA' | undefined) ?? 'STUDENT';
  const name =
    (sbUser.user_metadata?.full_name as string | undefined) ||
    deriveDisplayNameFromEmail(email);

  return {
    user: { email, name, role },
    isStaff: role === 'PROFESSOR' || role === 'TA',
    demoMode: false,
    allowedDomains,
    hasStaffPinConfigured: false,
  };
}

export async function demoLogin(
  email: string,
  name?: string
): Promise<{ ok: boolean; error?: string; user?: AuthUser }> {
  const norm = email.trim().toLowerCase();
  if (!isEmailAllowed(norm)) {
    const allowed = getAllowedEmailDomains().map((d) => `@${d}`).join(', ');
    return {
      ok: false,
      error: `Access restricted to university email addresses (${allowed}).`,
    };
  }

  const role = isConfiguredStaffEmail(norm)
    ? norm.startsWith('prof')
      ? 'PROFESSOR'
      : 'TA'
    : 'STUDENT';
  const user: AuthUser = {
    email: norm,
    name: name?.trim() || deriveDisplayNameFromEmail(norm),
    role,
  };
  localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
  return { ok: true, user };
}

export function unlockDemoStaffPin(pin: string): { ok: boolean; error?: string } {
  const configured = getStaffPin();
  if (!configured || pin.trim() !== configured) {
    return { ok: false, error: 'Incorrect Staff PIN.' };
  }
  localStorage.setItem(DEMO_STAFF_PIN_KEY, 'true');
  return { ok: true };
}

export async function signOut(): Promise<void> {
  if (isDemoMode()) {
    localStorage.removeItem(DEMO_USER_KEY);
    localStorage.removeItem(DEMO_STAFF_PIN_KEY);
    return;
  }
  const supabase = getSupabaseBrowserClient();
  await supabase?.auth.signOut();
}

// ============================================================================
// Sessions & Projector QR
// ============================================================================

export async function listSessions(): Promise<PublicLectureSession[]> {
  if (isDemoMode()) {
    return loadDemoDb()
      .sessions.map(toPublicSession)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const supabase = getSupabaseBrowserClient()!;
  const { data, error } = await supabase
    .from('sessions')
    .select(
      'lecture_id, title, step_seconds, valid_for_lab_date, allow_any_date, enforce_roster, is_active, created_at'
    )
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as PublicLectureSession[];
}

export async function upsertSession(input: {
  lecture_id: string;
  title: string;
  valid_for_lab_date: string;
  step_seconds?: number;
  allow_any_date?: boolean;
  enforce_roster?: boolean;
}): Promise<PublicLectureSession> {
  const rawId = input.lecture_id
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_');
  const title = input.title.trim() || rawId;
  const stepSeconds = Math.min(120, Math.max(10, input.step_seconds || 30));

  if (isDemoMode()) {
    const db = loadDemoDb();
    const idx = db.sessions.findIndex((s) => s.lecture_id === rawId);
    if (idx >= 0) {
      db.sessions[idx] = {
        ...db.sessions[idx],
        title,
        valid_for_lab_date: input.valid_for_lab_date,
        step_seconds: stepSeconds,
        allow_any_date: input.allow_any_date ?? db.sessions[idx].allow_any_date,
        enforce_roster: input.enforce_roster ?? db.sessions[idx].enforce_roster,
      };
      saveDemoDb(db);
      return toPublicSession(db.sessions[idx]);
    }

    const created: LectureSession = {
      lecture_id: rawId,
      title,
      totp_secret: generateTotpSecretWeb(),
      step_seconds: stepSeconds,
      valid_for_lab_date: input.valid_for_lab_date,
      allow_any_date: Boolean(input.allow_any_date),
      enforce_roster: Boolean(input.enforce_roster),
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.sessions.push(created);
    saveDemoDb(db);
    return toPublicSession(created);
  }

  const supabase = getSupabaseBrowserClient()!;
  const { data, error } = await supabase
    .from('sessions')
    .upsert(
      {
        lecture_id: rawId,
        title,
        valid_for_lab_date: input.valid_for_lab_date,
        step_seconds: stepSeconds,
        allow_any_date: Boolean(input.allow_any_date),
        enforce_roster: Boolean(input.enforce_roster),
      },
      { onConflict: 'lecture_id' }
    )
    .select(
      'lecture_id, title, step_seconds, valid_for_lab_date, allow_any_date, enforce_roster, is_active, created_at'
    )
    .single();
  if (error) throw new Error(error.message);
  return data as PublicLectureSession;
}

export async function updateSessionField(
  lectureId: string,
  patch: Partial<
    Pick<PublicLectureSession, 'is_active' | 'enforce_roster' | 'allow_any_date'>
  >
): Promise<void> {
  if (isDemoMode()) {
    const db = loadDemoDb();
    const idx = db.sessions.findIndex((s) => s.lecture_id === lectureId);
    if (idx >= 0) {
      db.sessions[idx] = { ...db.sessions[idx], ...patch };
      saveDemoDb(db);
    }
    return;
  }

  const supabase = getSupabaseBrowserClient()!;
  const { error } = await supabase
    .from('sessions')
    .update(patch)
    .eq('lecture_id', lectureId);
  if (error) throw new Error(error.message);
}

export async function getLectureQrPayload(
  lectureId: string
): Promise<QrPayload | null> {
  if (isDemoMode()) {
    const db = loadDemoDb();
    const session = db.sessions.find((s) => s.lecture_id === lectureId);
    if (!session) return null;
    const nowMs = Date.now();
    const code = await computeTotpCodeWeb(
      session.totp_secret,
      session.step_seconds,
      nowMs
    );
    const info = getTotpWindowInfoWeb(session.step_seconds, nowMs);
    const claimedCount = db.tokens.filter(
      (t) => t.lecture_id === lectureId
    ).length;

    return {
      lecture_id: session.lecture_id,
      title: session.title,
      is_active: session.is_active,
      valid_for_lab_date: session.valid_for_lab_date,
      step_seconds: session.step_seconds,
      code,
      claim_url: buildClaimUrl(session.lecture_id, code),
      seconds_remaining: info.secondsRemaining,
      claimed_count: claimedCount,
    };
  }

  const supabase = getSupabaseBrowserClient()!;
  const { data, error } = await supabase.rpc('get_lecture_qr_payload', {
    p_lecture_id: lectureId,
  });
  if (error || !data?.ok) return null;

  return {
    lecture_id: data.lecture_id,
    title: data.title,
    is_active: data.is_active,
    valid_for_lab_date: data.valid_for_lab_date,
    step_seconds: data.step_seconds,
    code: data.code,
    claim_url: buildClaimUrl(data.lecture_id, data.code),
    seconds_remaining: data.seconds_remaining,
    claimed_count: data.claimed_count,
  };
}

// ============================================================================
// Tokens (Claim, List, Redeem, Expire)
// ============================================================================

export async function claimToken(
  lectureId: string,
  code: string
): Promise<{
  ok: boolean;
  alreadyClaimed?: boolean;
  token?: AttendanceToken;
  sessionTitle?: string;
  error?: string;
}> {
  if (isDemoMode()) {
    const auth = await getAuthState();
    if (!auth.user) {
      return { ok: false, error: 'Please sign in with your university email first.' };
    }
    if (!isEmailAllowed(auth.user.email)) {
      return { ok: false, error: 'University email domain not allowed.' };
    }

    const db = loadDemoDb();
    const session = db.sessions.find((s) => s.lecture_id === lectureId.trim());
    if (!session) {
      return { ok: false, error: `Lecture session "${lectureId}" was not found.` };
    }
    if (!session.is_active) {
      return { ok: false, error: 'This lecture session is closed for token claims.' };
    }

    const existing = db.tokens.find(
      (t) =>
        t.student_email.toLowerCase() === auth.user!.email.toLowerCase() &&
        t.lecture_id === session.lecture_id
    );
    if (existing) {
      return {
        ok: true,
        alreadyClaimed: true,
        token: existing,
        sessionTitle: session.title,
      };
    }

    const valid = await verifyTotpCodeWeb(
      session.totp_secret,
      code,
      session.step_seconds,
      1
    );
    if (!valid) {
      return {
        ok: false,
        error:
          'This QR code has expired or is invalid. Please scan the live projector screen again.',
      };
    }

    let studentName = auth.user.name;
    if (session.enforce_roster) {
      const rosterEntry = db.roster.find(
        (r) => r.student_email.toLowerCase() === auth.user!.email.toLowerCase()
      );
      if (!rosterEntry) {
        return {
          ok: false,
          error: `${auth.user.email} is not on the enrolled course roster.`,
        };
      }
      studentName = rosterEntry.full_name || studentName;
    }

    const created: AttendanceToken = {
      token_id: generateTokenIdWeb(),
      student_email: auth.user.email.toLowerCase(),
      student_name: studentName,
      lecture_id: session.lecture_id,
      valid_for_lab_date: session.valid_for_lab_date,
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      redeemed_at: null,
      redeemed_by: null,
    };
    db.tokens.push(created);
    saveDemoDb(db);

    return {
      ok: true,
      alreadyClaimed: false,
      token: created,
      sessionTitle: session.title,
    };
  }

  const supabase = getSupabaseBrowserClient()!;
  const { data, error } = await supabase.rpc('claim_attendance_token', {
    p_lecture_id: lectureId.trim(),
    p_code: code.trim(),
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  return data;
}

export async function listMyTokens(): Promise<EnrichedToken[]> {
  if (isDemoMode()) {
    const auth = await getAuthState();
    if (!auth.user) return [];
    const db = loadDemoDb();
    const titleMap = new Map(db.sessions.map((s) => [s.lecture_id, s.title]));
    return db.tokens
      .filter((t) => t.student_email.toLowerCase() === auth.user!.email.toLowerCase())
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((t) => ({
        ...t,
        lecture_title: titleMap.get(t.lecture_id) ?? t.lecture_id,
      }));
  }

  const supabase = getSupabaseBrowserClient()!;
  const { data, error } = await supabase
    .from('tokens')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as EnrichedToken[];
}

export async function redeemToken(
  tokenId: string,
  labDate: string
): Promise<RedeemTokenResult> {
  if (isDemoMode()) {
    const db = loadDemoDb();
    const idx = db.tokens.findIndex((t) => t.token_id === tokenId.trim());
    if (idx < 0) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        message: 'Invalid QR code — attendance token not found.',
      };
    }
    const token = db.tokens[idx];
    if (token.status === 'REDEEMED') {
      return {
        ok: false,
        code: 'ALREADY_REDEEMED',
        token,
        message: `Already Redeemed at ${
          token.redeemed_at
            ? new Date(token.redeemed_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'earlier'
        }.`,
      };
    }
    if (token.status === 'EXPIRED') {
      return {
        ok: false,
        code: 'EXPIRED',
        token,
        message: 'This token has expired and can no longer be redeemed.',
      };
    }

    const session = db.sessions.find((s) => s.lecture_id === token.lecture_id);
    if (!session?.allow_any_date && token.valid_for_lab_date !== labDate) {
      return {
        ok: false,
        code: 'WRONG_DATE',
        token,
        message: `Wrong lab date — valid for ${token.valid_for_lab_date}, today is ${labDate}.`,
      };
    }

    const auth = await getAuthState();
    const updated: AttendanceToken = {
      ...token,
      status: 'REDEEMED',
      redeemed_at: new Date().toISOString(),
      redeemed_by: auth.user?.email ?? 'staff@haw-hamburg.de',
    };
    db.tokens[idx] = updated;
    saveDemoDb(db);

    return {
      ok: true,
      code: 'REDEEMED_OK',
      token: updated,
      message: `Redeemed for ${updated.student_name || updated.student_email} — ${
        updated.lecture_id
      } Token Used.`,
    };
  }

  const supabase = getSupabaseBrowserClient()!;
  const { data, error } = await supabase.rpc('redeem_attendance_token', {
    p_token_id: tokenId.trim(),
    p_today: labDate || getTodayDateString(),
  });
  if (error) {
    return { ok: false, code: 'INTERNAL_ERROR', message: error.message };
  }
  return data as RedeemTokenResult;
}

export async function listAllTokens(
  lectureId?: string
): Promise<AttendanceToken[]> {
  if (isDemoMode()) {
    const db = loadDemoDb();
    const filtered = lectureId
      ? db.tokens.filter((t) => t.lecture_id === lectureId)
      : db.tokens;
    return [...filtered].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  const supabase = getSupabaseBrowserClient()!;
  let query = supabase
    .from('tokens')
    .select('*')
    .order('created_at', { ascending: false });
  if (lectureId) {
    query = query.eq('lecture_id', lectureId);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as AttendanceToken[];
}

export async function expireToken(tokenId: string): Promise<void> {
  if (isDemoMode()) {
    const db = loadDemoDb();
    const idx = db.tokens.findIndex((t) => t.token_id === tokenId);
    if (idx >= 0) {
      db.tokens[idx] = { ...db.tokens[idx], status: 'EXPIRED' };
      saveDemoDb(db);
    }
    return;
  }

  const supabase = getSupabaseBrowserClient()!;
  const { error } = await supabase
    .from('tokens')
    .update({ status: 'EXPIRED' })
    .eq('token_id', tokenId);
  if (error) throw new Error(error.message);
}

// ============================================================================
// Roster (CSV Upload)
// ============================================================================

export async function listRoster(): Promise<RosterEntry[]> {
  if (isDemoMode()) {
    return [...loadDemoDb().roster].sort((a, b) =>
      a.student_email.localeCompare(b.student_email)
    );
  }
  const supabase = getSupabaseBrowserClient()!;
  const { data, error } = await supabase
    .from('roster')
    .select('*')
    .order('student_email', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as RosterEntry[];
}

export async function uploadRosterCsv(
  csvText: string
): Promise<{ ok: boolean; count?: number; error?: string }> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const entries: { student_email: string; full_name: string; course_code: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length === 0) continue;
    if (
      i === 0 &&
      (cols[0].toLowerCase().includes('email') ||
        cols[0].toLowerCase() === 'student_email')
    ) {
      continue;
    }
    const email = cols[0].toLowerCase();
    if (!email.includes('@')) continue;
    entries.push({
      student_email: email,
      full_name: cols[1] || deriveDisplayNameFromEmail(email),
      course_code: cols[2] || 'DEFAULT',
    });
  }

  if (entries.length === 0) {
    return { ok: false, error: 'No valid student_email rows found in CSV.' };
  }

  if (isDemoMode()) {
    const db = loadDemoDb();
    const map = new Map(db.roster.map((r) => [r.student_email.toLowerCase(), r]));
    for (const e of entries) {
      map.set(e.student_email, {
        ...e,
        created_at: map.get(e.student_email)?.created_at ?? new Date().toISOString(),
      });
    }
    db.roster = Array.from(map.values());
    saveDemoDb(db);
    return { ok: true, count: entries.length };
  }

  const supabase = getSupabaseBrowserClient()!;
  const { error } = await supabase
    .from('roster')
    .upsert(entries, { onConflict: 'student_email' });
  if (error) return { ok: false, error: error.message };
  return { ok: true, count: entries.length };
}

export async function clearRoster(): Promise<void> {
  if (isDemoMode()) {
    const db = loadDemoDb();
    db.roster = [];
    saveDemoDb(db);
    return;
  }
  const supabase = getSupabaseBrowserClient()!;
  const { error } = await supabase
    .from('roster')
    .delete()
    .neq('student_email', '');
  if (error) throw new Error(error.message);
}
