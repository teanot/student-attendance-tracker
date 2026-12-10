import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getAllowedEmailDomains, isEmailAllowed } from '@/lib/config';
import { getStore } from '@/lib/store';
import { generateTokenId, verifyTotpCode } from '@/lib/totp';

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, code: 'UNAUTHORIZED', error: 'Please sign in with your university email first.' },
      { status: 401 }
    );
  }

  if (!isEmailAllowed(user.email)) {
    const allowed = getAllowedEmailDomains().map((d) => `@${d}`).join(', ');
    return NextResponse.json(
      {
        ok: false,
        code: 'DOMAIN_NOT_ALLOWED',
        error: `Only university email addresses (${allowed}) may claim attendance tokens.`,
      },
      { status: 403 }
    );
  }

  let body: { session?: string; code?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const lectureId = (body.session ?? '').trim();
  const code = (body.code ?? '').trim();
  if (!lectureId || !code) {
    return NextResponse.json(
      { ok: false, error: 'Both session and code are required.' },
      { status: 400 }
    );
  }

  const store = getStore();
  const session = await store.getSession(lectureId);
  if (!session) {
    return NextResponse.json(
      { ok: false, code: 'SESSION_NOT_FOUND', error: `Lecture session "${lectureId}" was not found.` },
      { status: 404 }
    );
  }

  if (!session.is_active) {
    return NextResponse.json(
      { ok: false, code: 'SESSION_INACTIVE', error: 'This lecture session is closed for token claims.' },
      { status: 403 }
    );
  }

  // Rule 1: Does this student already have a token for this lecture?
  const existing = await store.getTokenForStudentLecture(user.email, lectureId);
  if (existing) {
    return NextResponse.json({
      ok: true,
      alreadyClaimed: true,
      token: existing,
      sessionTitle: session.title,
    });
  }

  // Rule 2: Is the rotating TOTP code valid within the time window?
  const codeValid = verifyTotpCode(session.totp_secret, code, session.step_seconds, 1);
  if (!codeValid) {
    return NextResponse.json(
      {
        ok: false,
        code: 'INVALID_TOTP',
        error: 'This QR code has expired or is invalid. Please scan the live projector screen again.',
      },
      { status: 400 }
    );
  }

  // Rule 3: Optional course roster check
  let studentName = user.name;
  if (session.enforce_roster) {
    const rosterEntry = await store.isStudentInRoster(user.email);
    if (!rosterEntry) {
      return NextResponse.json(
        {
          ok: false,
          code: 'NOT_IN_ROSTER',
          error: `${user.email} is not on the enrolled course roster for this lecture.`,
        },
        { status: 403 }
      );
    }
    studentName = rosterEntry.full_name || studentName;
  }

  const result = await store.createToken({
    token_id: generateTokenId(),
    student_email: user.email,
    student_name: studentName,
    lecture_id: session.lecture_id,
    valid_for_lab_date: session.valid_for_lab_date,
    status: 'ACTIVE',
    created_at: new Date().toISOString(),
    redeemed_at: null,
    redeemed_by: null,
  });

  return NextResponse.json(
    {
      ok: true,
      alreadyClaimed: !result.created,
      token: result.token,
      sessionTitle: session.title,
    },
    { status: result.created ? 201 : 200 }
  );
}
