'use client';

import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { unlockDemoStaffPin } from '@/lib/client-backend';
import { AuthGate } from './AuthGate';

interface StaffGateProps {
  demoMode: boolean;
  allowedDomains: string[];
  hasStaffPinConfigured: boolean;
  redirectPath: string;
  onUnlocked: () => void;
}

export function StaffGate({
  demoMode,
  allowedDomains,
  hasStaffPinConfigured,
  redirectPath,
  onUnlocked,
}: StaffGateProps) {
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPinError(null);
    const res = unlockDemoStaffPin(pin);
    if (!res.ok) {
      setPinError(res.error || 'Invalid PIN');
      return;
    }
    window.dispatchEvent(new Event('attendpass-auth-changed'));
    onUnlocked();
  }

  return (
    <div className="mx-auto max-w-md space-y-6 py-8">
      {hasStaffPinConfigured && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Quick Staff PIN Unlock (Demo)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                For classroom projectors & TA lab scanners
              </p>
            </div>
          </div>

          <form onSubmit={handlePinSubmit} className="flex gap-2">
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter Staff PIN (demo: 2468)"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={!pin}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              Unlock
            </button>
          </form>
          {pinError && (
            <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{pinError}</p>
          )}
        </div>
      )}

      <AuthGate
        demoMode={demoMode}
        allowedDomains={allowedDomains}
        redirectPath={redirectPath}
        onSuccess={onUnlocked}
        title="Staff Email Sign In"
        subtitle={
          demoMode
            ? 'Sign in with a Professor or TA email'
            : 'Sign in with a Professor or TA email registered in staff_users'
        }
      />
    </div>
  );
}
