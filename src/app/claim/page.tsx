'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Ticket } from 'lucide-react';
import { AuthGate } from '@/components/AuthGate';
import { TokenPassCard } from '@/components/TokenPassCard';
import type { AttendanceToken, AuthUser } from '@/lib/types';

interface AuthState {
  user: AuthUser | null;
  demoMode: boolean;
  allowedDomains: string[];
  ssoProvider: string | null;
  ssoLabel: string;
}

function ClaimContent() {
  const searchParams = useSearchParams();
  const session = searchParams.get('session') ?? '';
  const code = searchParams.get('code') ?? '';

  const [auth, setAuth] = useState<AuthState | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimedToken, setClaimedToken] = useState<AttendanceToken | null>(null);
  const [sessionTitle, setSessionTitle] = useState<string>('');
  const [alreadyClaimed, setAlreadyClaimed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAuth = useCallback(async () => {
    const res = await fetch('/api/auth/me');
    const data = await res.json();
    setAuth(data);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((data) => {
        if (active) setAuth(data);
      });
    return () => {
      active = false;
    };
  }, []);

  const attemptClaim = useCallback(async () => {
    if (!session || !code) return;
    setClaiming(true);
    setError(null);
    try {
      const res = await fetch('/api/tokens/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session, code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not claim attendance token.');
        return;
      }
      setClaimedToken(data.token);
      setSessionTitle(data.sessionTitle || session);
      setAlreadyClaimed(Boolean(data.alreadyClaimed));
    } catch {
      setError('Network error while claiming token.');
    } finally {
      setClaiming(false);
    }
  }, [session, code]);

  useEffect(() => {
    if (!auth?.user || !session || !code || claimedToken || error) return;
    let active = true;
    fetch('/api/tokens/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, code }),
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok || !data.ok) {
          setError(data.error || 'Could not claim attendance token.');
          return;
        }
        setClaimedToken(data.token);
        setSessionTitle(data.sessionTitle || session);
        setAlreadyClaimed(Boolean(data.alreadyClaimed));
      })
      .catch(() => {
        if (active) setError('Network error while claiming token.');
      });
    return () => {
      active = false;
    };
  }, [auth?.user, session, code, claimedToken, error]);

  if (!session || !code) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-3 text-lg font-semibold">Missing Lecture QR Parameters</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Scan the live QR code on the classroom projector to open this page with a valid{' '}
          <code className="font-mono">session</code> and rotating{' '}
          <code className="font-mono">code</code>.
        </p>
        <Link
          href="/passes"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <Ticket className="h-4 w-4" />
          View My Passes
        </Link>
      </div>
    );
  }

  if (!auth) {
    return (
      <div className="text-center text-sm text-slate-500">
        Checking university session...
      </div>
    );
  }

  if (!auth.user) {
    const redirectPath = `/claim?session=${encodeURIComponent(
      session
    )}&code=${encodeURIComponent(code)}`;

    return (
      <div className="space-y-4">
        <div className="mx-auto max-w-md rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-center text-xs font-medium text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200">
          Claiming attendance token for <strong>{session}</strong>
        </div>
        <AuthGate
          demoMode={auth.demoMode}
          allowedDomains={auth.allowedDomains}
          ssoProvider={auth.ssoProvider}
          ssoLabel={auth.ssoLabel}
          redirectPath={redirectPath}
          onSuccess={loadAuth}
          title="Student Sign In to Claim Pass"
        />
      </div>
    );
  }

  if (claiming) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-medium">Verifying rotating lecture code...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm dark:border-rose-900 dark:bg-slate-900">
        <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
        <h2 className="mt-3 text-lg font-semibold text-rose-700 dark:text-rose-400">
          Claim Failed
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{error}</p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={attemptClaim}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Retry
          </button>
          <Link
            href="/passes"
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            My Passes
          </Link>
        </div>
      </div>
    );
  }

  if (claimedToken) {
    return (
      <div className="space-y-5">
        <div className="mx-auto flex max-w-sm items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            {alreadyClaimed
              ? 'You already claimed this lecture pass — here is your QR code.'
              : 'Attendance pass issued! Show this QR code to your TA at lab.'}
          </span>
        </div>

        <TokenPassCard token={claimedToken} lectureTitle={sessionTitle} />

        <div className="text-center">
          <Link
            href="/passes"
            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            View all my passes →
          </Link>
        </div>
      </div>
    );
  }

  return null;
}

export default function ClaimPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <Suspense
        fallback={
          <div className="text-center text-sm text-slate-500">Loading claim...</div>
        }
      >
        <ClaimContent />
      </Suspense>
    </div>
  );
}
