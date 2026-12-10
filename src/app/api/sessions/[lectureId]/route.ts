import { NextResponse } from 'next/server';
import { requireStaffUser } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ lectureId: string }> }
) {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  const { lectureId } = await context.params;
  let body: {
    title?: string;
    valid_for_lab_date?: string;
    allow_any_date?: boolean;
    enforce_roster?: boolean;
    is_active?: boolean;
    step_seconds?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const patch: Parameters<ReturnType<typeof getStore>['updateSession']>[1] = {};
  if (typeof body.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim();
  }
  if (
    typeof body.valid_for_lab_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.valid_for_lab_date)
  ) {
    patch.valid_for_lab_date = body.valid_for_lab_date;
  }
  if (typeof body.allow_any_date === 'boolean') {
    patch.allow_any_date = body.allow_any_date;
  }
  if (typeof body.enforce_roster === 'boolean') {
    patch.enforce_roster = body.enforce_roster;
  }
  if (typeof body.is_active === 'boolean') {
    patch.is_active = body.is_active;
  }
  if (typeof body.step_seconds === 'number') {
    patch.step_seconds = Math.min(120, Math.max(10, body.step_seconds));
  }

  const store = getStore();
  const updated = await store.updateSession(lectureId, patch);
  if (!updated) {
    return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
  }

  return NextResponse.json({
    session: {
      lecture_id: updated.lecture_id,
      title: updated.title,
      step_seconds: updated.step_seconds,
      valid_for_lab_date: updated.valid_for_lab_date,
      allow_any_date: updated.allow_any_date,
      enforce_roster: updated.enforce_roster,
      is_active: updated.is_active,
      created_at: updated.created_at,
    },
  });
}
