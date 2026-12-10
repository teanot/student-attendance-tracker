import { NextResponse } from 'next/server';
import { requireStaffUser } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tokenId: string }> }
) {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  const { tokenId } = await context.params;
  let body: { action?: 'expire' };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (body.action !== 'expire') {
    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  }

  const store = getStore();
  const updated = await store.revokeToken(tokenId);
  if (!updated) {
    return NextResponse.json({ error: 'Token not found.' }, { status: 404 });
  }

  return NextResponse.json({ token: updated });
}
