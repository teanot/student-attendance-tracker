import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { DEMO_COOKIE_NAME, STAFF_PIN_COOKIE_NAME } from '@/lib/auth';
import { isDemoMode } from '@/lib/config';

export async function POST() {
  const cookieStore = await cookies();

  if (!isDemoMode()) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && anonKey) {
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          },
        },
      });
      await supabase.auth.signOut();
    }
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.delete(DEMO_COOKIE_NAME);
  response.cookies.delete(STAFF_PIN_COOKIE_NAME);
  return response;
}
