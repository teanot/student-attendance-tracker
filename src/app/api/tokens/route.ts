import { NextResponse } from 'next/server';
import { requireStaffUser } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function GET(request: Request) {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const lectureId = searchParams.get('lecture_id') || undefined;
  const store = getStore();
  const tokens = await store.listAllTokens(lectureId);

  return NextResponse.json({ tokens });
}
