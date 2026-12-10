import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { createGoogleWalletSaveUrl } from '@/lib/google-wallet';
import { getStore } from '@/lib/store';

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { token_id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const tokenId = (body.token_id ?? '').trim();
  if (!tokenId) {
    return NextResponse.json({ error: 'token_id is required.' }, { status: 400 });
  }

  const store = getStore();
  const token = await store.getTokenById(tokenId);
  if (!token || token.student_email.toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: 'Token not found for your account.' }, { status: 404 });
  }

  const session = await store.getSession(token.lecture_id);
  const result = await createGoogleWalletSaveUrl(
    token,
    session?.title ?? token.lecture_id
  );

  return NextResponse.json(result);
}
