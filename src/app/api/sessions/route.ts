import { NextResponse } from 'next/server';
import { requireStaffUser } from '@/lib/auth';
import { getTodayDateString } from '@/lib/config';
import { getStore } from '@/lib/store';
import type { LectureSession, PublicLectureSession } from '@/lib/types';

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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lectureId = searchParams.get('lecture_id');
  const store = getStore();

  if (lectureId) {
    const session = await store.getSession(lectureId);
    if (!session) {
      return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
    }
    return NextResponse.json({ session: toPublicSession(session) });
  }

  const sessions = await store.listSessions();
  return NextResponse.json({
    sessions: sessions.map(toPublicSession),
  });
}

export async function POST(request: Request) {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  let body: {
    lecture_id?: string;
    title?: string;
    step_seconds?: number;
    valid_for_lab_date?: string;
    allow_any_date?: boolean;
    enforce_roster?: boolean;
    is_active?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const rawId = (body.lecture_id ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
  if (!rawId) {
    return NextResponse.json({ error: 'lecture_id is required.' }, { status: 400 });
  }

  const title = (body.title ?? '').trim() || rawId;
  const stepSeconds = Math.min(120, Math.max(10, Number(body.step_seconds) || 30));
  const validDate =
    body.valid_for_lab_date && /^\d{4}-\d{2}-\d{2}$/.test(body.valid_for_lab_date)
      ? body.valid_for_lab_date
      : getTodayDateString();

  const store = getStore();
  const session = await store.upsertSession({
    lecture_id: rawId,
    title,
    step_seconds: stepSeconds,
    valid_for_lab_date: validDate,
    allow_any_date: Boolean(body.allow_any_date),
    enforce_roster: Boolean(body.enforce_roster),
    is_active: body.is_active ?? true,
    created_by: staff.email,
  });

  return NextResponse.json({ session: toPublicSession(session) }, { status: 201 });
}
