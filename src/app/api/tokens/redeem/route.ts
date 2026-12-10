import { NextResponse } from 'next/server';
import { requireStaffUser } from '@/lib/auth';
import { getTodayDateString } from '@/lib/config';
import { getStore } from '@/lib/store';

export async function POST(request: Request) {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json(
      { ok: false, code: 'UNAUTHORIZED', message: 'Staff authorization required to redeem tokens.' },
      { status: 401 }
    );
  }

  let body: { token_id?: string; lab_date?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid JSON body.' }, { status: 400 });
  }

  const tokenId = (body.token_id ?? '').trim();
  if (!tokenId) {
    return NextResponse.json({ ok: false, message: 'token_id is required.' }, { status: 400 });
  }

  const todayDate =
    body.lab_date && /^\d{4}-\d{2}-\d{2}$/.test(body.lab_date)
      ? body.lab_date
      : getTodayDateString();

  const store = getStore();
  const result = await store.redeemTokenAtomically(tokenId, todayDate, staff.email);

  if (result.ok) {
    return NextResponse.json(result, { status: 200 });
  }

  const statusMap: Record<string, number> = {
    NOT_FOUND: 404,
    ALREADY_REDEEMED: 409,
    EXPIRED: 410,
    WRONG_DATE: 400,
  };
  return NextResponse.json(result, { status: statusMap[result.code ?? ''] ?? 400 });
}
