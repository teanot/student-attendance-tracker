'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import { QrCodeDisplay } from '@/components/QrCodeDisplay';
import { StaffGate } from '@/components/StaffGate';
import type { PublicLectureSession } from '@/lib/types';

interface AuthMeta {
  isStaff: boolean;
  demoMode: boolean;
  allowedDomains: string[];
  hasStaffPinConfigured: boolean;
  ssoProvider: string | null;
  ssoLabel: string;
}

interface QrPayload {
  lecture_id: string;
  title: string;
  is_active: boolean;
  valid_for_lab_date: string;
  step_seconds: number;
  code: string;
  claim_url: string;
  seconds_remaining: number;
  claimed_count: number;
}

export default function LectureProjectorPage() {
  const [auth, setAuth] = useState<AuthMeta | null>(null);
  const [sessions, setSessions] = useState<PublicLectureSession[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [qrData, setQrData] = useState<QrPayload | null>(null);
  const [countdown, setCountdown] = useState<number>(30);
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Quick new-session form
  const [showNewForm, setShowNewForm] = useState(false);
  const [newId, setNewId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newLabDate, setNewLabDate] = useState('');
  const [newStepSeconds, setNewStepSeconds] = useState(30);

  const loadAuth = useCallback(async () => {
    const res = await fetch('/api/auth/me');
    const data = await res.json();
    setAuth(data);
  }, []);

  const loadSessions = useCallback(async () => {
    const res = await fetch('/api/sessions');
    if (!res.ok) return;
    const data = await res.json();
    const list: PublicLectureSession[] = data.sessions ?? [];
    setSessions(list);
    setSelectedId((prev) => prev || list[0]?.lecture_id || '');
  }, []);

  const loadQr = useCallback(async (lectureId: string) => {
    if (!lectureId) return;
    const res = await fetch(`/api/sessions/${encodeURIComponent(lectureId)}/qr`);
    if (!res.ok) return;
    const data: QrPayload = await res.json();
    setQrData(data);
    setCountdown(data.seconds_remaining);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((data) => {
        if (active) {
          setAuth(data);
          setNewLabDate((prev) => prev || new Date().toISOString().slice(0, 10));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!auth?.isStaff) return;
    let active = true;
    fetch('/api/sessions')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list: PublicLectureSession[] = data.sessions ?? [];
        setSessions(list);
        setSelectedId((prev) => prev || list[0]?.lecture_id || '');
      });
    return () => {
      active = false;
    };
  }, [auth?.isStaff]);

  useEffect(() => {
    if (!auth?.isStaff || !selectedId) return;
    let active = true;
    fetch(`/api/sessions/${encodeURIComponent(selectedId)}/qr`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: QrPayload | null) => {
        if (!active || !data) return;
        setQrData(data);
        setCountdown(data.seconds_remaining);
      });
    return () => {
      active = false;
    };
  }, [auth?.isStaff, selectedId]);

  // 1-second tick countdown + auto-refresh on rotation
  useEffect(() => {
    if (!auth?.isStaff || !selectedId) return;
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          loadQr(selectedId);
          return qrData?.step_seconds ?? 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [auth?.isStaff, selectedId, loadQr, qrData?.step_seconds]);

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lecture_id: newId,
        title: newTitle,
        valid_for_lab_date: newLabDate,
        step_seconds: newStepSeconds,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setShowNewForm(false);
      setNewId('');
      setNewTitle('');
      await loadSessions();
      setSelectedId(data.session.lecture_id);
    }
  }

  async function handleCopyUrl() {
    if (!qrData?.claim_url) return;
    await navigator.clipboard.writeText(qrData.claim_url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!auth) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-slate-500">
        Loading projector...
      </div>
    );
  }

  if (!auth.isStaff) {
    return (
      <div className="px-4">
        <StaffGate
          demoMode={auth.demoMode}
          allowedDomains={auth.allowedDomains}
          hasStaffPinConfigured={auth.hasStaffPinConfigured}
          ssoProvider={auth.ssoProvider}
          ssoLabel={auth.ssoLabel}
          redirectPath="/lecture"
          onUnlocked={loadAuth}
        />
      </div>
    );
  }

  const progressPct = qrData
    ? Math.max(0, Math.min(100, (countdown / qrData.step_seconds) * 100))
    : 100;

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col justify-between bg-slate-950 p-6 text-white'
          : 'mx-auto max-w-5xl px-4 py-8'
      }
    >
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {sessions.map((s) => (
              <option key={s.lecture_id} value={s.lecture_id}>
                {s.lecture_id} — {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" />
            New Lecture
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadQr(selectedId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            {fullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                Exit Fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                Projector Mode
              </>
            )}
          </button>
        </div>
      </div>

      {/* New Lecture Inline Form */}
      {showNewForm && !fullscreen && (
        <form
          onSubmit={handleCreateSession}
          className="mt-4 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            required
            placeholder="LECTURE_13"
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            placeholder="Lecture Title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="date"
            required
            value={newLabDate}
            onChange={(e) => setNewLabDate(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex gap-2">
            <select
              value={newStepSeconds}
              onChange={(e) => setNewStepSeconds(Number(e.target.value))}
              className="rounded-xl border border-slate-300 px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={15}>15s</option>
              <option value={20}>20s</option>
              <option value={30}>30s</option>
            </select>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Main Projector Display */}
      {qrData && (
        <div
          className={`mt-6 flex flex-col items-center rounded-3xl border p-8 text-center ${
            fullscreen
              ? 'flex-1 justify-center border-slate-800 bg-slate-900/60'
              : 'border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {qrData.lecture_id}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <Users className="h-3.5 w-3.5" />
              {qrData.claimed_count} Claimed
            </span>
          </div>

          <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{qrData.title}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Scan with your phone camera to claim your pass for lab on{' '}
            <span className="font-mono font-semibold">{qrData.valid_for_lab_date}</span>
          </p>

          <div className="mt-6 rounded-2xl bg-white p-4 shadow-lg ring-1 ring-slate-200">
            <QrCodeDisplay
              value={qrData.claim_url}
              size={fullscreen ? 360 : 280}
              alt="Live Lecture Attendance QR Code"
            />
          </div>

          {/* Countdown Progress */}
          <div className="mt-6 w-full max-w-sm">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium">
              <span className="text-slate-500 dark:text-slate-400">
                Code rotates in <strong className="font-mono">{countdown}s</strong>
              </span>
              <span className="font-mono text-sm font-bold tracking-widest text-indigo-500">
                {qrData.code}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-1000 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Copyable Link */}
          <div className="mt-5 flex max-w-xl items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950">
            <a
              href={qrData.claim_url}
              target="_blank"
              rel="noreferrer"
              className="truncate font-mono text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {qrData.claim_url}
            </a>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              title="Copy claim URL"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
