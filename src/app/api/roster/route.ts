import { NextResponse } from 'next/server';
import { requireStaffUser } from '@/lib/auth';
import { deriveDisplayNameFromEmail } from '@/lib/config';
import { getStore } from '@/lib/store';

function parseRosterCsv(csvText: string) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const entries: { student_email: string; full_name: string; course_code: string }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length === 0) continue;

    // Skip header row if detected
    if (
      i === 0 &&
      (cols[0].toLowerCase().includes('email') || cols[0].toLowerCase() === 'student_email')
    ) {
      continue;
    }

    const email = cols[0].toLowerCase();
    if (!email.includes('@')) continue;

    const fullName = cols[1] || deriveDisplayNameFromEmail(email);
    const courseCode = cols[2] || 'DEFAULT';
    entries.push({
      student_email: email,
      full_name: fullName,
      course_code: courseCode,
    });
  }

  return entries;
}

export async function GET() {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  const store = getStore();
  const roster = await store.listRoster();
  return NextResponse.json({ roster });
}

export async function POST(request: Request) {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  let body: { csv?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const entries = parseRosterCsv(body.csv ?? '');
  if (entries.length === 0) {
    return NextResponse.json(
      { error: 'No valid student_email rows found in CSV.' },
      { status: 400 }
    );
  }

  const store = getStore();
  const count = await store.upsertRoster(entries);
  return NextResponse.json({ ok: true, count });
}

export async function DELETE() {
  const staff = await requireStaffUser();
  if (!staff) {
    return NextResponse.json({ error: 'Staff authorization required.' }, { status: 401 });
  }

  const store = getStore();
  await store.clearRoster();
  return NextResponse.json({ ok: true });
}
