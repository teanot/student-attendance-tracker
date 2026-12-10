'use client';

import { useState } from 'react';
import { Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';

interface AuthGateProps {
  demoMode: boolean;
  allowedDomains: string[];
  ssoProvider?: string | null;
  ssoLabel?: string;
  redirectPath?: string;
  onSuccess?: () => void;
  title?: string;
  subtitle?: string;
}

export function AuthGate({
  demoMode,
  allowedDomains,
  ssoProvider,
  ssoLabel = 'University SSO',
  redirectPath = '/passes',
  onSuccess,
  title = 'University Sign In',
  subtitle,
}: AuthGateProps) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const domainHint = allowedDomains.includes('*')
    ? 'any email'
    : allowedDomains.map((d) => `@${d}`).join(' or ');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (demoMode) {
        const res = await fetch('/api/auth/demo-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, name }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Sign in failed.');
          return;
        }
        onSuccess?.();
        return;
      }

      const normalized = email.trim().toLowerCase();
      if (!allowedDomains.includes('*')) {
        const domain = normalized.split('@')[1] ?? '';
        if (!allowedDomains.includes(domain)) {
          setError(`Please use your university email (${domainHint}).`);
          return;
        }
      }

      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError('Supabase client is not configured.');
        return;
      }

      const callbackUrl = `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(
        redirectPath
      )}`;

      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: normalized,
        options: {
          emailRedirectTo: callbackUrl,
          data: name.trim() ? { full_name: name.trim() } : undefined,
        },
      });

      if (otpError) {
        setError(otpError.message);
        return;
      }

      setMagicLinkSent(true);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError('Supabase client is not configured.');
        return;
      }
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: otpCode.trim(),
        type: 'email',
      });
      if (verifyError) {
        setError(verifyError.message);
        return;
      }
      onSuccess?.();
    } finally {
      setLoading(false);
    }
  }

  async function handleSsoLogin() {
    setError(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !ssoProvider) return;

    const callbackUrl = `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(
      redirectPath
    )}`;

    const { error: ssoError } = await supabase.auth.signInWithOAuth({
      provider: ssoProvider as Parameters<typeof supabase.auth.signInWithOAuth>[0]['provider'],
      options: { redirectTo: callbackUrl },
    });
    if (ssoError) {
      setError(ssoError.message);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {subtitle || `Restricted to ${domainHint} email addresses`}
          </p>
        </div>
      </div>

      {demoMode && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>Demo Mode Active:</strong> Instant sign-in without email delivery.
            Try <code className="font-mono">alex@{allowedDomains[0] || 'uni.edu'}</code>{' '}
            (student) or <code className="font-mono">prof@{allowedDomains[0] || 'uni.edu'}</code>{' '}
            (staff).
          </div>
        </div>
      )}

      {magicLinkSent ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <p className="font-medium">Check your university inbox!</p>
            <p className="mt-1 text-xs opacity-90">
              We sent a one-click Magic Link to <strong>{email}</strong>. Click it, or
              enter the 6-digit code from the email below:
            </p>
          </div>

          <form onSubmit={handleVerifyOtp} className="space-y-3">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="6-digit code (optional)"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-center font-mono text-base tracking-widest text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {error}
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading || otpCode.trim().length < 6}
                className="flex-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {loading ? 'Verifying...' : 'Verify 6-Digit Code'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMagicLinkSent(false);
                  setOtpCode('');
                  setError(null);
                }}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Resend
              </button>
            </div>
          </form>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              University Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={`alex@${allowedDomains[0] === '*' ? 'uni.edu' : allowedDomains[0] || 'uni.edu'}`}
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {demoMode && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name <span className="text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading
              ? 'Signing in...'
              : demoMode
              ? 'Continue with University Email'
              : 'Send Magic Sign-In Link'}
          </button>

          {!demoMode && ssoProvider && (
            <button
              type="button"
              onClick={handleSsoLogin}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Sign in with {ssoLabel}
            </button>
          )}
        </form>
      )}
    </div>
  );
}
