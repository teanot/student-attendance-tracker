'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Ticket } from 'lucide-react';
import { AuthGate } from '@/components/AuthGate';
import { TokenPassCard } from '@/components/TokenPassCard';
import type { AttendanceToken, AuthUser } from '@/lib/types';

interface EnrichedToken extends AttendanceToken {
  lecture_title?: string;
}

interface AuthState {
  user: AuthUser | null;
  demoMode: boolean;
  allowedDomains: string[];
  ssoProvider: string | null;
  ssoLabel: string;
}

export default function MyPassesPage() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [tokens, setTokens] = useState<EnrichedToken[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAuth = useCallback(async () => {
    const res = await fetch('/api/auth/me');
    const data = await res.json();
    setAuth(data);
  }, []);

  const loadTokens = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/tokens/mine');
      if (res.ok) {
        const data = await res.json();
        setTokens(data.tokens ?? []);
      }
    } finally {
      setLoading(false);
    }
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

  useEffect(() => {
    if (!auth?.user) return;
    let active = true;
    fetch('/api/tokens/mine')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setTokens(data.tokens ?? []);
      });
    return () => {
      active = false;
    };
  }, [auth?.user]);

  if (!auth) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-slate-500">
        Loading passes...
      </div>
    );
  }

  if (!auth.user) {
    return (
      <div className="px-4 py-10">
        <AuthGate
          demoMode={auth.demoMode}
          allowedDomains={auth.allowedDomains}
          ssoProvider={auth.ssoProvider}
          ssoLabel={auth.ssoLabel}
          redirectPath="/passes"
          onSuccess={loadAuth}
          title="Sign In to View Your Passes"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            My Attendance Passes
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Signed in as {auth.user.email}. Show an ACTIVE QR code to your TA at lab.
          </p>
        </div>

        <button
          type="button"
          onClick={loadTokens}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {tokens.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold">No Attendance Passes Yet</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Scan the rotating QR code on your professor&apos;s lecture projector to claim
            your first lab pass.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {tokens.map((t) => (
            <TokenPassCard
              key={t.token_id}
              token={t}
              lectureTitle={t.lecture_title}
            />
          ))}
        </div>
      )}
    </div>
  );
}
