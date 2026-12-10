import { NextResponse } from 'next/server';
import { requireStaffUser } from '@/lib/auth';
import { getAppBaseUrl } from '@/lib/config';
import { getStore } from '@/lib/store';
import { computeTotpCode, getTotpWindowInfo } from '@/lib/totp';

export async function GET(
  request: Request,
  context: { params: Promise<{ lectureId: string }> }
) {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  const { lectureId } = await context.params;
  const store = getStore();
  const session = await store.getSession(lectureId);
  if (!session) {
    return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
  }

  const nowMs = Date.now();
  const code = computeTotpCode(session.totp_secret, session.step_seconds, nowMs);
  const windowInfo = getTotpWindowInfo(session.step_seconds, nowMs);

  const origin = new URL(request.url).origin;
  const baseUrl = getAppBaseUrl(origin);
  const claimUrl = `${baseUrl}/claim?session=${encodeURIComponent(
    session.lecture_id
  )}&code=${encodeURIComponent(code)}`;

  const tokens = await store.listAllTokens(session.lecture_id);

  return NextResponse.json({
    lecture_id: session.lecture_id,
    title: session.title,
    is_active: session.is_active,
    valid_for_lab_date: session.valid_for_lab_date,
    step_seconds: session.step_seconds,
    code,
    claim_url: claimUrl,
    seconds_remaining: windowInfo.secondsRemaining,
    expires_at_ms: windowInfo.expiresAtMs,
    claimed_count: tokens.length,
  });
}
