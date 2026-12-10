import { NextResponse } from 'next/server';
import {
  DEMO_COOKIE_NAME,
  resolveUserRole,
  signDemoSession,
} from '@/lib/auth';
import {
  deriveDisplayNameFromEmail,
  getAllowedEmailDomains,
  isDemoMode,
  isEmailAllowed,
} from '@/lib/config';

export async function POST(request: Request) {
  if (!isDemoMode()) {
    return NextResponse.json(
      { error: 'Demo login is disabled when Supabase Auth is active.' },
      { status: 403 }
    );
  }

  let body: { email?: string; name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const email = (body.email ?? '').trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ error: 'Email is required.' }, { status: 400 });
  }

  if (!isEmailAllowed(email)) {
    const allowed = getAllowedEmailDomains().map((d) => `@${d}`).join(', ');
    return NextResponse.json(
      {
        error: `Access restricted to university email addresses (${allowed}).`,
      },
      { status: 403 }
    );
  }

  const role = await resolveUserRole(email);
  const name = body.name?.trim() || deriveDisplayNameFromEmail(email);
  const user = { email, name, role };
  const token = await signDemoSession(user);

  const response = NextResponse.json({ user });
  response.cookies.set(DEMO_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
