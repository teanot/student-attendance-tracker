'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Trash2, Upload } from 'lucide-react';
import { StaffGate } from '@/components/StaffGate';
import type {
  AttendanceToken,
  PublicLectureSession,
  RosterEntry,
} from '@/lib/types';

interface AuthMeta {
  isStaff: boolean;
  demoMode: boolean;
  allowedDomains: string[];
  hasStaffPinConfigured: boolean;
  ssoProvider: string | null;
  ssoLabel: string;
}

export default function AdminPage() {
  const [auth, setAuth] = useState<AuthMeta | null>(null);
  const [sessions, setSessions] = useState<PublicLectureSession[]>([]);
  const [tokens, setTokens] = useState<AttendanceToken[]>([]);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [filterLecture, setFilterLecture] = useState<string>('');

  // Create session form
  const [lectureId, setLectureId] = useState('');
  const [title, setTitle] = useState('');
  const [labDate, setLabDate] = useState('');
  const [stepSeconds, setStepSeconds] = useState(30);
  const [enforceRoster, setEnforceRoster] = useState(false);
  const [allowAnyDate, setAllowAnyDate] = useState(false);

  // Roster CSV upload
  const [csvText, setCsvText] = useState(
    'student_email,full_name,course_code\nalex@uni.edu,Alex Morgan,CS-401\nsam@uni.edu,Samira Patel,CS-401'
  );
  const [rosterMsg, setRosterMsg] = useState<string | null>(null);

  const loadAuth = useCallback(async () => {
    const res = await fetch('/api/auth/me');
    const data = await res.json();
    setAuth(data);
  }, []);

  const loadAll = useCallback(async () => {
    const [sRes, tRes, rRes] = await Promise.all([
      fetch('/api/sessions'),
      fetch(`/api/tokens${filterLecture ? `?lecture_id=${encodeURIComponent(filterLecture)}` : ''}`),
      fetch('/api/roster'),
    ]);
    if (sRes.ok) setSessions((await sRes.json()).sessions ?? []);
    if (tRes.ok) setTokens((await tRes.json()).tokens ?? []);
    if (rRes.ok) setRoster((await rRes.json()).roster ?? []);
  }, [filterLecture]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((data) => {
        if (active) {
          setAuth(data);
          setLabDate((prev) => prev || new Date().toISOString().slice(0, 10));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!auth?.isStaff) return;
    let active = true;
    Promise.all([
      fetch('/api/sessions').then((r) => (r.ok ? r.json() : null)),
      fetch(
        `/api/tokens${
          filterLecture ? `?lecture_id=${encodeURIComponent(filterLecture)}` : ''
        }`
      ).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/roster').then((r) => (r.ok ? r.json() : null)),
    ]).then(([sData, tData, rData]) => {
      if (!active) return;
      if (sData) setSessions(sData.sessions ?? []);
      if (tData) setTokens(tData.tokens ?? []);
      if (rData) setRoster(rData.roster ?? []);
    });
    return () => {
      active = false;
    };
  }, [auth?.isStaff, filterLecture]);

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lecture_id: lectureId,
        title,
        valid_for_lab_date: labDate,
        step_seconds: stepSeconds,
        enforce_roster: enforceRoster,
        allow_any_date: allowAnyDate,
      }),
    });
    if (res.ok) {
      setLectureId('');
      setTitle('');
      loadAll();
    }
  }

  async function toggleSessionField(
    id: string,
    field: 'is_active' | 'enforce_roster' | 'allow_any_date',
    value: boolean
  ) {
    await fetch(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: value }),
    });
    loadAll();
  }

  async function handleUploadRoster(e: React.FormEvent) {
    e.preventDefault();
    setRosterMsg(null);
    const res = await fetch('/api/roster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv: csvText }),
    });
    const data = await res.json();
    if (res.ok) {
      setRosterMsg(`Imported ${data.count} roster entries.`);
      loadAll();
    } else {
      setRosterMsg(data.error || 'Import failed.');
    }
  }

  async function handleClearRoster() {
    await fetch('/api/roster', { method: 'DELETE' });
    setRosterMsg('Roster cleared.');
    loadAll();
  }

  async function handleExpireToken(tokenId: string) {
    await fetch(`/api/tokens/${encodeURIComponent(tokenId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'expire' }),
    });
    loadAll();
  }

  function exportTokensCsv() {
    const header = [
      'token_id',
      'student_email',
      'student_name',
      'lecture_id',
      'valid_for_lab_date',
      'status',
      'created_at',
      'redeemed_at',
      'redeemed_by',
    ];
    const rows = tokens.map((t) =>
      [
        t.token_id,
        t.student_email,
        t.student_name ?? '',
        t.lecture_id,
        t.valid_for_lab_date,
        t.status,
        t.created_at,
        t.redeemed_at ?? '',
        t.redeemed_by ?? '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-tokens-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!auth) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-slate-500">
        Loading admin...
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
          redirectPath="/admin"
          onUnlocked={loadAuth}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Course Admin & Roster
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Manage lecture sessions, optional CSV course roster, and token audit logs.
        </p>
      </div>

      {/* Sessions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Lecture Sessions</h2>

        <form
          onSubmit={handleCreateSession}
          className="mt-4 grid gap-3 sm:grid-cols-6"
        >
          <input
            type="text"
            required
            placeholder="LECTURE_13"
            value={lectureId}
            onChange={(e) => setLectureId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            placeholder="Lecture Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="date"
            required
            value={labDate}
            onChange={(e) => setLabDate(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={stepSeconds}
            onChange={(e) => setStepSeconds(Number(e.target.value))}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value={15}>15s rotation</option>
            <option value={20}>20s rotation</option>
            <option value={30}>30s rotation</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Session
          </button>

          <div className="flex items-center gap-4 text-xs sm:col-span-6">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={enforceRoster}
                onChange={(e) => setEnforceRoster(e.target.checked)}
              />
              Enforce Course Roster
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={allowAnyDate}
                onChange={(e) => setAllowAnyDate(e.target.checked)}
              />
              Allow Any Lab Date (disable hoarding lock)
            </label>
          </div>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-4">Lecture ID</th>
                <th className="py-2 pr-4">Title</th>
                <th className="py-2 pr-4">Lab Date</th>
                <th className="py-2 pr-4">Window</th>
                <th className="py-2 pr-4">Active</th>
                <th className="py-2 pr-4">Roster</th>
                <th className="py-2">Any Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sessions.map((s) => (
                <tr key={s.lecture_id}>
                  <td className="py-2.5 pr-4 font-mono font-semibold">
                    {s.lecture_id}
                  </td>
                  <td className="py-2.5 pr-4">{s.title}</td>
                  <td className="py-2.5 pr-4 font-mono">{s.valid_for_lab_date}</td>
                  <td className="py-2.5 pr-4">{s.step_seconds}s</td>
                  <td className="py-2.5 pr-4">
                    <input
                      type="checkbox"
                      checked={s.is_active}
                      onChange={(e) =>
                        toggleSessionField(s.lecture_id, 'is_active', e.target.checked)
                      }
                    />
                  </td>
                  <td className="py-2.5 pr-4">
                    <input
                      type="checkbox"
                      checked={s.enforce_roster}
                      onChange={(e) =>
                        toggleSessionField(
                          s.lecture_id,
                          'enforce_roster',
                          e.target.checked
                        )
                      }
                    />
                  </td>
                  <td className="py-2.5">
                    <input
                      type="checkbox"
                      checked={s.allow_any_date}
                      onChange={(e) =>
                        toggleSessionField(
                          s.lecture_id,
                          'allow_any_date',
                          e.target.checked
                        )
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Roster CSV */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">
              Course Roster ({roster.length} enrolled)
            </h2>
            <p className="text-xs text-slate-500">
              Paste CSV rows (<code>student_email,full_name,course_code</code>) to
              restrict claims when &quot;Enforce Course Roster&quot; is enabled.
            </p>
          </div>
          {roster.length > 0 && (
            <button
              type="button"
              onClick={handleClearRoster}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Roster
            </button>
          )}
        </div>

        <form onSubmit={handleUploadRoster} className="mt-4 space-y-3">
          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload CSV Roster
            </button>
            {rosterMsg && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {rosterMsg}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Tokens Audit Log */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">
            Issued Tokens ({tokens.length})
          </h2>
          <div className="flex items-center gap-2">
            <select
              value={filterLecture}
              onChange={(e) => setFilterLecture(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">All Lectures</option>
              {sessions.map((s) => (
                <option key={s.lecture_id} value={s.lecture_id}>
                  {s.lecture_id}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={exportTokensCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-4">Token ID</th>
                <th className="py-2 pr-4">Student</th>
                <th className="py-2 pr-4">Lecture</th>
                <th className="py-2 pr-4">Lab Date</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Redeemed</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {tokens.map((t) => (
                <tr key={t.token_id}>
                  <td className="py-2.5 pr-4 font-mono">{t.token_id}</td>
                  <td className="py-2.5 pr-4">
                    <div>{t.student_name || t.student_email}</div>
                    <div className="text-[11px] text-slate-400">{t.student_email}</div>
                  </td>
                  <td className="py-2.5 pr-4 font-mono">{t.lecture_id}</td>
                  <td className="py-2.5 pr-4 font-mono">{t.valid_for_lab_date}</td>
                  <td className="py-2.5 pr-4">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        t.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : t.status === 'REDEEMED'
                          ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {t.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-[11px] text-slate-500">
                    {t.redeemed_at
                      ? `${new Date(t.redeemed_at).toLocaleString()} (${t.redeemed_by ?? ''})`
                      : '—'}
                  </td>
                  <td className="py-2.5">
                    {t.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handleExpireToken(t.token_id)}
                        className="text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Expire
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {tokens.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No tokens issued yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
