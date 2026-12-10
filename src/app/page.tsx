import Link from 'next/link';
import {
  ArrowRight,
  QrCode,
  ScanLine,
  Settings,
  ShieldCheck,
  Ticket,
} from 'lucide-react';

export default function HomePage() {
  const cards = [
    {
      href: '/lecture',
      title: 'Professor Projector',
      badge: 'Phase A · Issue',
      description:
        'Display a live TOTP-rotating QR code on the classroom projector. Codes expire every 30 seconds to prevent photo-sharing.',
      icon: QrCode,
      color: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400',
    },
    {
      href: '/passes',
      title: 'Student Pass Wallet',
      badge: 'Phase A · Claim',
      description:
        'Sign in with your university email to claim your single-use attendance pass and view your active QR tokens.',
      icon: Ticket,
      color: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400',
    },
    {
      href: '/redeem',
      title: 'TA Lab Scanner',
      badge: 'Phase B · Burn',
      description:
        'Scan student pass QR codes with any phone or laptop webcam. Instant green/red feedback prevents double-redemption.',
      icon: ScanLine,
      color: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
    },
    {
      href: '/admin',
      title: 'Course Admin & Roster',
      badge: 'Manage',
      description:
        'Create lecture sessions, upload optional CSV course rosters, inspect token logs, and export attendance reports.',
      icon: Settings,
      color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <div className="mx-auto max-w-2xl text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Zero-Cost QR Attendance & Single-Use Lab Tokens
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          Attendance Tokens Without Apple Certs or NFC Hardware
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-400">
          Link a time-sensitive TOTP lecture QR code to an authenticated university
          student session, issue a single-use pass, and burn it at the next lab.
        </p>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.color}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {card.badge}
                  </span>
                </div>
                <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                  {card.title}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  {card.description}
                </p>
              </div>

              <div className="mt-5 flex items-center gap-1 text-xs font-semibold text-indigo-600 group-hover:gap-2 transition-all dark:text-indigo-400">
                Open {card.title}
                <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
