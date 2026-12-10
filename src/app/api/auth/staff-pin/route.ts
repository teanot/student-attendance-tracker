import { NextResponse } from 'next/server';
import { STAFF_PIN_COOKIE_NAME } from '@/lib/auth';
import { getStaffPin } from '@/lib/config';

export async function POST(request: Request) {
  const configuredPin = getStaffPin();
  if (!configuredPin) {
    return NextResponse.json(
      { error: 'Staff PIN unlock is not configured on this server.' },
      { status: 400 }
    );
  }

  let body: { pin?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if ((body.pin ?? '').trim() !== configuredPin) {
    return NextResponse.json({ error: 'Incorrect Staff PIN.' }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(STAFF_PIN_COOKIE_NAME, configuredPin, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return response;
}
