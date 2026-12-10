import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getTodayDateString, isDemoMode } from './config';
import { generateTotpSecret } from './totp';
import type {
  AttendanceToken,
  LectureSession,
  RedeemTokenResult,
  RosterEntry,
} from './types';

export interface CreateSessionInput {
  lecture_id: string;
  title: string;
  step_seconds?: number;
  valid_for_lab_date: string;
  allow_any_date?: boolean;
  enforce_roster?: boolean;
  is_active?: boolean;
  created_by?: string | null;
}

export interface DataStore {
  listSessions(): Promise<LectureSession[]>;
  getSession(lectureId: string): Promise<LectureSession | null>;
  upsertSession(input: CreateSessionInput): Promise<LectureSession>;
  updateSession(
    lectureId: string,
    patch: Partial<
      Pick<
        LectureSession,
        | 'title'
        | 'valid_for_lab_date'
        | 'allow_any_date'
        | 'enforce_roster'
        | 'is_active'
        | 'step_seconds'
      >
    >
  ): Promise<LectureSession | null>;

  getTokenById(tokenId: string): Promise<AttendanceToken | null>;
  getTokenForStudentLecture(
    studentEmail: string,
    lectureId: string
  ): Promise<AttendanceToken | null>;
  listTokensForStudent(studentEmail: string): Promise<AttendanceToken[]>;
  listAllTokens(lectureId?: string): Promise<AttendanceToken[]>;
  createToken(token: AttendanceToken): Promise<{ created: boolean; token: AttendanceToken }>;
  redeemTokenAtomically(
    tokenId: string,
    todayDate: string,
    redeemedBy: string
  ): Promise<RedeemTokenResult>;
  revokeToken(tokenId: string): Promise<AttendanceToken | null>;

  listRoster(): Promise<RosterEntry[]>;
  isStudentInRoster(studentEmail: string): Promise<RosterEntry | null>;
  upsertRoster(entries: Omit<RosterEntry, 'created_at'>[]): Promise<number>;
  clearRoster(): Promise<void>;

  isStaffInDb(email: string): Promise<{ isStaff: boolean; role?: 'PROFESSOR' | 'TA' }>;
}

function formatRedeemedTime(iso?: string | null): string {
  if (!iso) return 'earlier';
  try {
    const timeZone = process.env.APP_TIMEZONE || 'UTC';
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

// ============================================================================
// Local File-Backed Store (Demo Mode & Local Development)
// ============================================================================

interface LocalDbShape {
  sessions: LectureSession[];
  tokens: AttendanceToken[];
  roster: RosterEntry[];
}

class LocalFileStore implements DataStore {
  private filePath: string;
  private lock: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath =
      filePath ?? path.join(process.cwd(), '.data', 'db.json');
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.lock;
    this.lock = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private createSeedDb(): LocalDbShape {
    const today = getTodayDateString();
    return {
      sessions: [
        {
          lecture_id: 'LECTURE_12',
          title: 'Lecture 12 — Distributed Systems & Consensus',
          totp_secret: generateTotpSecret(),
          step_seconds: 30,
          valid_for_lab_date: today,
          allow_any_date: false,
          enforce_roster: false,
          is_active: true,
          created_by: 'prof@uni.edu',
          created_at: new Date().toISOString(),
        },
      ],
      tokens: [],
      roster: [
        {
          student_email: 'alex@uni.edu',
          full_name: 'Alex Morgan',
          course_code: 'CS-401',
          created_at: new Date().toISOString(),
        },
        {
          student_email: 'sam@uni.edu',
          full_name: 'Samira Patel',
          course_code: 'CS-401',
          created_at: new Date().toISOString(),
        },
      ],
    };
  }

  private async readDb(): Promise<LocalDbShape> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as LocalDbShape;
      return {
        sessions: parsed.sessions ?? [],
        tokens: parsed.tokens ?? [],
        roster: parsed.roster ?? [],
      };
    } catch {
      const seed = this.createSeedDb();
      await this.writeDb(seed);
      return seed;
    }
  }

  private async writeDb(db: LocalDbShape): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(db, null, 2), 'utf8');
  }

  async listSessions(): Promise<LectureSession[]> {
    const db = await this.readDb();
    return [...db.sessions].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getSession(lectureId: string): Promise<LectureSession | null> {
    const db = await this.readDb();
    return db.sessions.find((s) => s.lecture_id === lectureId) ?? null;
  }

  async upsertSession(input: CreateSessionInput): Promise<LectureSession> {
    return this.withLock(async () => {
      const db = await this.readDb();
      const idx = db.sessions.findIndex((s) => s.lecture_id === input.lecture_id);
      if (idx >= 0) {
        const existing = db.sessions[idx];
        const updated: LectureSession = {
          ...existing,
          title: input.title,
          step_seconds: input.step_seconds ?? existing.step_seconds,
          valid_for_lab_date: input.valid_for_lab_date,
          allow_any_date: input.allow_any_date ?? existing.allow_any_date,
          enforce_roster: input.enforce_roster ?? existing.enforce_roster,
          is_active: input.is_active ?? existing.is_active,
        };
        db.sessions[idx] = updated;
        await this.writeDb(db);
        return updated;
      }

      const created: LectureSession = {
        lecture_id: input.lecture_id,
        title: input.title,
        totp_secret: generateTotpSecret(),
        step_seconds: input.step_seconds ?? 30,
        valid_for_lab_date: input.valid_for_lab_date,
        allow_any_date: input.allow_any_date ?? false,
        enforce_roster: input.enforce_roster ?? false,
        is_active: input.is_active ?? true,
        created_by: input.created_by ?? null,
        created_at: new Date().toISOString(),
      };
      db.sessions.push(created);
      await this.writeDb(db);
      return created;
    });
  }

  async updateSession(
    lectureId: string,
    patch: Partial<
      Pick<
        LectureSession,
        | 'title'
        | 'valid_for_lab_date'
        | 'allow_any_date'
        | 'enforce_roster'
        | 'is_active'
        | 'step_seconds'
      >
    >
  ): Promise<LectureSession | null> {
    return this.withLock(async () => {
      const db = await this.readDb();
      const idx = db.sessions.findIndex((s) => s.lecture_id === lectureId);
      if (idx < 0) return null;
      db.sessions[idx] = { ...db.sessions[idx], ...patch };
      await this.writeDb(db);
      return db.sessions[idx];
    });
  }

  async getTokenById(tokenId: string): Promise<AttendanceToken | null> {
    const db = await this.readDb();
    return db.tokens.find((t) => t.token_id === tokenId) ?? null;
  }

  async getTokenForStudentLecture(
    studentEmail: string,
    lectureId: string
  ): Promise<AttendanceToken | null> {
    const db = await this.readDb();
    const norm = studentEmail.trim().toLowerCase();
    return (
      db.tokens.find(
        (t) => t.student_email.toLowerCase() === norm && t.lecture_id === lectureId
      ) ?? null
    );
  }

  async listTokensForStudent(studentEmail: string): Promise<AttendanceToken[]> {
    const db = await this.readDb();
    const norm = studentEmail.trim().toLowerCase();
    return db.tokens
      .filter((t) => t.student_email.toLowerCase() === norm)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async listAllTokens(lectureId?: string): Promise<AttendanceToken[]> {
    const db = await this.readDb();
    const filtered = lectureId
      ? db.tokens.filter((t) => t.lecture_id === lectureId)
      : db.tokens;
    return [...filtered].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async createToken(
    token: AttendanceToken
  ): Promise<{ created: boolean; token: AttendanceToken }> {
    return this.withLock(async () => {
      const db = await this.readDb();
      const normEmail = token.student_email.trim().toLowerCase();
      const existing = db.tokens.find(
        (t) =>
          t.student_email.toLowerCase() === normEmail &&
          t.lecture_id === token.lecture_id
      );
      if (existing) {
        return { created: false, token: existing };
      }
      const normalizedToken: AttendanceToken = {
        ...token,
        student_email: normEmail,
      };
      db.tokens.push(normalizedToken);
      await this.writeDb(db);
      return { created: true, token: normalizedToken };
    });
  }

  async redeemTokenAtomically(
    tokenId: string,
    todayDate: string,
    redeemedBy: string
  ): Promise<RedeemTokenResult> {
    return this.withLock(async () => {
      const db = await this.readDb();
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
          message: `Already Redeemed at ${formatRedeemedTime(token.redeemed_at)}.`,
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
      const allowAnyDate = session?.allow_any_date ?? false;
      if (!allowAnyDate && token.valid_for_lab_date !== todayDate) {
        return {
          ok: false,
          code: 'WRONG_DATE',
          token,
          message: `Wrong lab date — valid for ${token.valid_for_lab_date}, today is ${todayDate}.`,
        };
      }

      const updated: AttendanceToken = {
        ...token,
        status: 'REDEEMED',
        redeemed_at: new Date().toISOString(),
        redeemed_by: redeemedBy,
      };
      db.tokens[idx] = updated;
      await this.writeDb(db);

      const displayName = updated.student_name || updated.student_email;
      return {
        ok: true,
        code: 'REDEEMED_OK',
        token: updated,
        message: `Redeemed for ${displayName} — ${updated.lecture_id} Token Used.`,
      };
    });
  }

  async revokeToken(tokenId: string): Promise<AttendanceToken | null> {
    return this.withLock(async () => {
      const db = await this.readDb();
      const idx = db.tokens.findIndex((t) => t.token_id === tokenId);
      if (idx < 0) return null;
      db.tokens[idx] = { ...db.tokens[idx], status: 'EXPIRED' };
      await this.writeDb(db);
      return db.tokens[idx];
    });
  }

  async listRoster(): Promise<RosterEntry[]> {
    const db = await this.readDb();
    return [...db.roster].sort((a, b) =>
      a.student_email.localeCompare(b.student_email)
    );
  }

  async isStudentInRoster(studentEmail: string): Promise<RosterEntry | null> {
    const db = await this.readDb();
    const norm = studentEmail.trim().toLowerCase();
    return db.roster.find((r) => r.student_email.toLowerCase() === norm) ?? null;
  }

  async upsertRoster(
    entries: Omit<RosterEntry, 'created_at'>[]
  ): Promise<number> {
    return this.withLock(async () => {
      const db = await this.readDb();
      const map = new Map<string, RosterEntry>(
        db.roster.map((r) => [r.student_email.toLowerCase(), r])
      );
      for (const entry of entries) {
        const email = entry.student_email.trim().toLowerCase();
        if (!email) continue;
        map.set(email, {
          student_email: email,
          full_name: entry.full_name.trim() || email,
          course_code: entry.course_code.trim() || 'DEFAULT',
          created_at: map.get(email)?.created_at ?? new Date().toISOString(),
        });
      }
      db.roster = Array.from(map.values());
      await this.writeDb(db);
      return entries.length;
    });
  }

  async clearRoster(): Promise<void> {
    return this.withLock(async () => {
      const db = await this.readDb();
      db.roster = [];
      await this.writeDb(db);
    });
  }

  async isStaffInDb(): Promise<{ isStaff: boolean; role?: 'PROFESSOR' | 'TA' }> {
    return { isStaff: false };
  }
}

// ============================================================================
// Supabase PostgreSQL Store (Production)
// ============================================================================

class SupabaseStore implements DataStore {
  private client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async listSessions(): Promise<LectureSession[]> {
    const { data, error } = await this.client
      .from('sessions')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as LectureSession[];
  }

  async getSession(lectureId: string): Promise<LectureSession | null> {
    const { data, error } = await this.client
      .from('sessions')
      .select('*')
      .eq('lecture_id', lectureId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as LectureSession) ?? null;
  }

  async upsertSession(input: CreateSessionInput): Promise<LectureSession> {
    const existing = await this.getSession(input.lecture_id);
    if (existing) {
      const { data, error } = await this.client
        .from('sessions')
        .update({
          title: input.title,
          step_seconds: input.step_seconds ?? existing.step_seconds,
          valid_for_lab_date: input.valid_for_lab_date,
          allow_any_date: input.allow_any_date ?? existing.allow_any_date,
          enforce_roster: input.enforce_roster ?? existing.enforce_roster,
          is_active: input.is_active ?? existing.is_active,
        })
        .eq('lecture_id', input.lecture_id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as LectureSession;
    }

    const { data, error } = await this.client
      .from('sessions')
      .insert({
        lecture_id: input.lecture_id,
        title: input.title,
        totp_secret: generateTotpSecret(),
        step_seconds: input.step_seconds ?? 30,
        valid_for_lab_date: input.valid_for_lab_date,
        allow_any_date: input.allow_any_date ?? false,
        enforce_roster: input.enforce_roster ?? false,
        is_active: input.is_active ?? true,
        created_by: input.created_by ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as LectureSession;
  }

  async updateSession(
    lectureId: string,
    patch: Partial<
      Pick<
        LectureSession,
        | 'title'
        | 'valid_for_lab_date'
        | 'allow_any_date'
        | 'enforce_roster'
        | 'is_active'
        | 'step_seconds'
      >
    >
  ): Promise<LectureSession | null> {
    const { data, error } = await this.client
      .from('sessions')
      .update(patch)
      .eq('lecture_id', lectureId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as LectureSession) ?? null;
  }

  async getTokenById(tokenId: string): Promise<AttendanceToken | null> {
    const { data, error } = await this.client
      .from('tokens')
      .select('*')
      .eq('token_id', tokenId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as AttendanceToken) ?? null;
  }

  async getTokenForStudentLecture(
    studentEmail: string,
    lectureId: string
  ): Promise<AttendanceToken | null> {
    const { data, error } = await this.client
      .from('tokens')
      .select('*')
      .eq('student_email', studentEmail.trim().toLowerCase())
      .eq('lecture_id', lectureId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as AttendanceToken) ?? null;
  }

  async listTokensForStudent(studentEmail: string): Promise<AttendanceToken[]> {
    const { data, error } = await this.client
      .from('tokens')
      .select('*')
      .eq('student_email', studentEmail.trim().toLowerCase())
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as AttendanceToken[];
  }

  async listAllTokens(lectureId?: string): Promise<AttendanceToken[]> {
    let query = this.client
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

  async createToken(
    token: AttendanceToken
  ): Promise<{ created: boolean; token: AttendanceToken }> {
    const normEmail = token.student_email.trim().toLowerCase();
    const { data, error } = await this.client
      .from('tokens')
      .insert({ ...token, student_email: normEmail })
      .select()
      .single();

    if (error) {
      // Unique constraint violation (23505) -> student already claimed for this lecture
      if (error.code === '23505') {
        const existing = await this.getTokenForStudentLecture(
          normEmail,
          token.lecture_id
        );
        if (existing) {
          return { created: false, token: existing };
        }
      }
      throw new Error(error.message);
    }
    return { created: true, token: data as AttendanceToken };
  }

  async redeemTokenAtomically(
    tokenId: string,
    todayDate: string,
    redeemedBy: string
  ): Promise<RedeemTokenResult> {
    const cleanId = tokenId.trim();
    const token = await this.getTokenById(cleanId);
    if (!token) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        message: 'Invalid QR code — attendance token not found.',
      };
    }

    if (token.status === 'REDEEMED') {
      return {
        ok: false,
        code: 'ALREADY_REDEEMED',
        token,
        message: `Already Redeemed at ${formatRedeemedTime(token.redeemed_at)}.`,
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

    const session = await this.getSession(token.lecture_id);
    const allowAnyDate = session?.allow_any_date ?? false;
    if (!allowAnyDate && token.valid_for_lab_date !== todayDate) {
      return {
        ok: false,
        code: 'WRONG_DATE',
        token,
        message: `Wrong lab date — valid for ${token.valid_for_lab_date}, today is ${todayDate}.`,
      };
    }

    const { data: updated, error } = await this.client
      .from('tokens')
      .update({
        status: 'REDEEMED',
        redeemed_at: new Date().toISOString(),
        redeemed_by: redeemedBy,
      })
      .eq('token_id', cleanId)
      .eq('status', 'ACTIVE')
      .select()
      .maybeSingle();

    if (error) throw new Error(error.message);

    if (!updated) {
      // Another TA redeemed it concurrently
      const latest = await this.getTokenById(cleanId);
      return {
        ok: false,
        code: 'ALREADY_REDEEMED',
        token: latest ?? token,
        message: `Already Redeemed at ${formatRedeemedTime(latest?.redeemed_at)}.`,
      };
    }

    const redeemedToken = updated as AttendanceToken;
    const displayName = redeemedToken.student_name || redeemedToken.student_email;
    return {
      ok: true,
      code: 'REDEEMED_OK',
      token: redeemedToken,
      message: `Redeemed for ${displayName} — ${redeemedToken.lecture_id} Token Used.`,
    };
  }

  async revokeToken(tokenId: string): Promise<AttendanceToken | null> {
    const { data, error } = await this.client
      .from('tokens')
      .update({ status: 'EXPIRED' })
      .eq('token_id', tokenId)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as AttendanceToken) ?? null;
  }

  async listRoster(): Promise<RosterEntry[]> {
    const { data, error } = await this.client
      .from('roster')
      .select('*')
      .order('student_email', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as RosterEntry[];
  }

  async isStudentInRoster(studentEmail: string): Promise<RosterEntry | null> {
    const { data, error } = await this.client
      .from('roster')
      .select('*')
      .eq('student_email', studentEmail.trim().toLowerCase())
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as RosterEntry) ?? null;
  }

  async upsertRoster(
    entries: Omit<RosterEntry, 'created_at'>[]
  ): Promise<number> {
    if (entries.length === 0) return 0;
    const rows = entries.map((e) => ({
      student_email: e.student_email.trim().toLowerCase(),
      full_name: e.full_name.trim() || e.student_email.trim().toLowerCase(),
      course_code: e.course_code.trim() || 'DEFAULT',
    }));
    const { error } = await this.client
      .from('roster')
      .upsert(rows, { onConflict: 'student_email' });
    if (error) throw new Error(error.message);
    return rows.length;
  }

  async clearRoster(): Promise<void> {
    const { error } = await this.client
      .from('roster')
      .delete()
      .neq('student_email', '');
    if (error) throw new Error(error.message);
  }

  async isStaffInDb(
    email: string
  ): Promise<{ isStaff: boolean; role?: 'PROFESSOR' | 'TA' }> {
    const { data, error } = await this.client
      .from('staff_users')
      .select('role')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();
    if (error || !data) return { isStaff: false };
    return { isStaff: true, role: data.role as 'PROFESSOR' | 'TA' };
  }
}

let cachedLocalStore: LocalFileStore | null = null;
let cachedSupabaseStore: SupabaseStore | null = null;

export function getStore(): DataStore {
  if (isDemoMode()) {
    if (!cachedLocalStore) {
      cachedLocalStore = new LocalFileStore();
    }
    return cachedLocalStore;
  }

  if (!cachedSupabaseStore) {
    cachedSupabaseStore = new SupabaseStore(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return cachedSupabaseStore;
}

export { LocalFileStore, SupabaseStore };
