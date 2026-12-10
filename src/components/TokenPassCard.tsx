'use client';

import { useState } from 'react';
import { Calendar, CheckCircle2, Clock, Wallet, XCircle } from 'lucide-react';
import { QrCodeDisplay } from './QrCodeDisplay';
import type { AttendanceToken } from '@/lib/types';

interface TokenPassCardProps {
  token: AttendanceToken;
  lectureTitle?: string;
}

export function TokenPassCard({ token, lectureTitle }: TokenPassCardProps) {
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletNotice, setWalletNotice] = useState<string | null>(null);

  const statusStyles = {
    ACTIVE: {
      badge: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800',
      icon: CheckCircle2,
      label: 'ACTIVE PASS',
    },
    REDEEMED: {
      badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      icon: Clock,
      label: 'REDEEMED',
    },
    EXPIRED: {
      badge: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-800',
      icon: XCircle,
      label: 'EXPIRED',
    },
  }[token.status];

  const StatusIcon = statusStyles.icon;

  async function handleGoogleWallet() {
    setWalletLoading(true);
    setWalletNotice(null);
    try {
      const res = await fetch('/api/wallet/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token_id: token.token_id }),
      });
      const data = await res.json();
      if (data.configured && data.saveUrl) {
        window.open(data.saveUrl, '_blank', 'noopener,noreferrer');
      } else {
        setWalletNotice(
          data.reason ||
            'Google Wallet API is optional and not configured on this server. Bookmark this page or show the QR code directly.'
        );
      }
    } catch {
      setWalletNotice('Could not reach Google Wallet endpoint.');
    } finally {
      setWalletLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-md dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="bg-slate-900 px-6 py-5 text-white dark:bg-slate-950">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
            {token.lecture_id}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusStyles.badge}`}
          >
            <StatusIcon className="h-3 w-3" />
            {statusStyles.label}
          </span>
        </div>
        <h3 className="mt-2 text-lg font-semibold leading-snug">
          {lectureTitle || token.lecture_id}
        </h3>
        <p className="mt-1 text-xs text-slate-300">
          {token.student_name || token.student_email} ({token.student_email})
        </p>
      </div>

      {/* QR Body */}
      <div className="flex flex-col items-center px-6 py-6">
        <div
          className={
            token.status === 'ACTIVE' ? '' : 'opacity-40 grayscale transition'
          }
        >
          <QrCodeDisplay
            value={token.token_id}
            size={210}
            alt={`Attendance pass ${token.token_id}`}
          />
        </div>

        <code className="mt-3 rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {token.token_id}
        </code>

        <div className="mt-4 flex w-full items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <span className="flex items-center gap-1.5 font-medium">
            <Calendar className="h-3.5 w-3.5 text-indigo-500" />
            Valid Lab Date
          </span>
          <span className="font-mono font-semibold">{token.valid_for_lab_date}</span>
        </div>

        {token.status === 'REDEEMED' && token.redeemed_at && (
          <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
            Redeemed at {new Date(token.redeemed_at).toLocaleString()}
          </p>
        )}

        {token.status === 'ACTIVE' && (
          <button
            type="button"
            onClick={handleGoogleWallet}
            disabled={walletLoading}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Wallet className="h-4 w-4 text-indigo-500" />
            {walletLoading ? 'Generating Pass...' : 'Add to Google Wallet'}
          </button>
        )}

        {walletNotice && (
          <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
            {walletNotice}
          </p>
        )}
      </div>
    </div>
  );
}
