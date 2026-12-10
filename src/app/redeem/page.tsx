'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  XCircle,
} from 'lucide-react';
import { StaffGate } from '@/components/StaffGate';
import type { RedeemTokenResult } from '@/lib/types';

interface AuthMeta {
  isStaff: boolean;
  demoMode: boolean;
  allowedDomains: string[];
  hasStaffPinConfigured: boolean;
  ssoProvider: string | null;
  ssoLabel: string;
}

interface ScanLogItem {
  id: string;
  tokenId: string;
  ok: boolean;
  message: string;
  time: string;
}

export default function RedeemScannerPage() {
  const [auth, setAuth] = useState<AuthMeta | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualTokenId, setManualTokenId] = useState('');
  const [labDate, setLabDate] = useState('');
  const [lastResult, setLastResult] = useState<RedeemTokenResult | null>(null);
  const [scanLog, setScanLog] = useState<ScanLogItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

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
        if (active) {
          setAuth(data);
          setLabDate((prev) => prev || new Date().toISOString().slice(0, 10));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const redeemToken = useCallback(
    async (rawTokenId: string) => {
      const tokenId = rawTokenId.trim();
      if (!tokenId) return;

      // Debounce rapid duplicate camera reads within 2.5 seconds
      const now = Date.now();
      if (
        lastScannedRef.current.code === tokenId &&
        now - lastScannedRef.current.at < 2500
      ) {
        return;
      }
      lastScannedRef.current = { code: tokenId, at: now };

      setSubmitting(true);
      try {
        const res = await fetch('/api/tokens/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token_id: tokenId, lab_date: labDate }),
        });
        const data: RedeemTokenResult = await res.json();
        setLastResult(data);
        setScanLog((prev) => [
          {
            id: `${now}-${tokenId}`,
            tokenId,
            ok: data.ok,
            message: data.message,
            time: new Date().toLocaleTimeString(),
          },
          ...prev.slice(0, 14),
        ]);
      } catch {
        setLastResult({
          ok: false,
          code: 'INTERNAL_ERROR',
          message: 'Network error while verifying token.',
        });
      } finally {
        setSubmitting(false);
      }
    },
    [labDate]
  );

  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const qr = new Html5Qrcode('qr-reader');
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          redeemToken(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Could not access camera. Use manual entry below.'
      );
      setCameraActive(false);
    }
  }, [redeemToken]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualTokenId.trim()) return;
    await redeemToken(manualTokenId);
    setManualTokenId('');
  }

  if (!auth) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-slate-500">
        Loading scanner...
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
          redirectPath="/redeem"
          onUnlocked={loadAuth}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            TA Lab Redemption Scanner
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scan a student&apos;s attendance pass QR code to burn it for today&apos;s lab.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="font-medium text-slate-600 dark:text-slate-400">
            Lab Date:
          </label>
          <input
            type="date"
            value={labDate}
            onChange={(e) => setLabDate(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
      </div>

      {/* Instant Green / Red Feedback Flash */}
      {lastResult && (
        <div
          className={`mb-6 flex items-center gap-4 rounded-2xl border-2 p-5 shadow-md transition-all ${
            lastResult.ok
              ? 'border-emerald-500 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/70 dark:text-emerald-100'
              : 'border-rose-500 bg-rose-50 text-rose-950 dark:bg-rose-950/70 dark:text-rose-100'
          }`}
        >
          {lastResult.ok ? (
            <CheckCircle2 className="h-10 w-10 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <XCircle className="h-10 w-10 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider opacity-75">
              {lastResult.ok ? 'TOKEN ACCEPTED & BURNED' : lastResult.code || 'REJECTED'}
            </p>
            <p className="text-lg font-bold leading-snug">{lastResult.message}</p>
          </div>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Camera & Manual Input */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Camera QR Scanner</h2>
            {cameraActive ? (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <CameraOff className="h-3.5 w-3.5" />
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Camera className="h-3.5 w-3.5" />
                Start Camera
              </button>
            )}
          </div>

          <div
            id="qr-reader"
            className="min-h-[240px] w-full overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950"
          />

          {cameraError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{cameraError}</p>
          )}

          <form onSubmit={handleManualSubmit} className="pt-2">
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Keyboard className="h-3.5 w-3.5" />
              Manual Token ID Fallback
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualTokenId}
                onChange={(e) => setManualTokenId(e.target.value)}
                placeholder="tok_9f8a7b6c..."
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={submitting || !manualTokenId.trim()}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                Redeem
              </button>
            </div>
          </form>
        </div>

        {/* Recent Scan History */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold">Recent Scans</h2>
          {scanLog.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">
              No scans recorded in this session yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {scanLog.map((item) => (
                <li
                  key={item.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    item.ok
                      ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30'
                      : 'border-rose-200 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/30'
                  }`}
                >
                  <div>
                    <p className="font-semibold">{item.message}</p>
                    <p className="mt-0.5 font-mono text-[11px] opacity-70">
                      {item.tokenId}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] opacity-70">{item.time}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
