import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getStore } from '@/lib/store';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const store = getStore();
  const [tokens, sessions] = await Promise.all([
    store.listTokensForStudent(user.email),
    store.listSessions(),
  ]);

  const titleByLecture = new Map(sessions.map((s) => [s.lecture_id, s.title]));
  const enriched = tokens.map((t) => ({
    ...t,
    lecture_title: titleByLecture.get(t.lecture_id) ?? t.lecture_id,
  }));

  return NextResponse.json({ tokens: enriched });
}
