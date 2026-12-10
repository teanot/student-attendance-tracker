import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { SignJWT, jwtVerify } from 'jose';
import {
  deriveDisplayNameFromEmail,
  getStaffPin,
  isConfiguredStaffEmail,
  isDemoMode,
} from './config';
import { getStore } from './store';
import type { AuthUser, UserRole } from './types';

export const DEMO_COOKIE_NAME = 'attendance_demo_session';
export const STAFF_PIN_COOKIE_NAME = 'attendance_staff_pin';

function getSessionSecret(): Uint8Array {
  const secret =
    process.env.DEMO_SESSION_SECRET ||
    'dev-only-attendance-token-secret-change-in-prod';
  return new TextEncoder().encode(secret);
}

export async function signDemoSession(user: AuthUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSessionSecret());
}

export async function verifyDemoSession(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSessionSecret());
    const email = typeof payload.email === 'string' ? payload.email : null;
    const name = typeof payload.name === 'string' ? payload.name : null;
    const role = typeof payload.role === 'string' ? (payload.role as UserRole) : 'STUDENT';
    if (!email) return null;
    return {
      email: email.toLowerCase(),
      name: name || deriveDisplayNameFromEmail(email),
      role,
    };
  } catch {
    return null;
  }
}

export async function resolveUserRole(email: string): Promise<UserRole> {
  const norm = email.trim().toLowerCase();
  if (isConfiguredStaffEmail(norm)) {
    return norm.startsWith('prof') ? 'PROFESSOR' : 'TA';
  }
  const store = getStore();
  const dbStaff = await store.isStaffInDb(norm);
  if (dbStaff.isStaff && dbStaff.role) {
    return dbStaff.role;
  }
  return 'STUDENT';
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();

  if (isDemoMode()) {
    const token = cookieStore.get(DEMO_COOKIE_NAME)?.value;
    if (!token) return null;
    return verifyDemoSession(token);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Server Components cannot set cookies; middleware/route handlers handle refresh.
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    return null;
  }

  const email = user.email.toLowerCase();
  const fullName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    deriveDisplayNameFromEmail(email);
  const role = await resolveUserRole(email);

  return {
    email,
    name: fullName,
    role,
  };
}

export async function hasValidStaffPinCookie(): Promise<boolean> {
  const configuredPin = getStaffPin();
  if (!configuredPin) return false;
  const cookieStore = await cookies();
  const pinCookie = cookieStore.get(STAFF_PIN_COOKIE_NAME)?.value;
  return pinCookie === configuredPin;
}

export async function requireStaffUser(): Promise<AuthUser | null> {
  const user = await getCurrentUser();
  if (user && (user.role === 'PROFESSOR' || user.role === 'TA')) {
    return user;
  }

  if (await hasValidStaffPinCookie()) {
    return {
      email: user?.email ?? 'staff-pin@local',
      name: user?.name ?? 'Course Staff',
      role: 'TA',
    };
  }

  return null;
}
