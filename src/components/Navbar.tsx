'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LogOut, QrCode, ScanLine, Settings, Ticket } from 'lucide-react';
import { getAuthState, signOut } from '@/lib/client-backend';
import { getSupabaseBrowserClient } from '@/lib/supabase-browser';
import type { AuthUser } from '@/lib/types';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      getAuthState()
        .then((d) => {
          if (!active) return;
          setUser(d.user);
          setDemoMode(d.demoMode);
        })
        .catch(() => {});
    };

    refresh();
    window.addEventListener('attendpass-auth-changed', refresh);

    const sb = getSupabaseBrowserClient();
    const { data: sub } = sb
      ? sb.auth.onAuthStateChange(() => refresh())
      : { data: null };

    return () => {
      active = false;
      window.removeEventListener('attendpass-auth-changed', refresh);
      sub?.subscription.unsubscribe();
    };
  }, [pathname]);

  async function handleLogout() {
    await signOut();
    setUser(null);
    window.dispatchEvent(new Event('attendpass-auth-changed'));
    router.push('/');
  }

  const navLinks = [
    { href: '/lecture', label: 'Projector', icon: QrCode },
    { href: '/passes', label: 'My Passes', icon: Ticket },
    { href: '/redeem', label: 'TA Scanner', icon: ScanLine },
    { href: '/admin', label: 'Admin', icon: Settings },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 dark:text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <QrCode className="h-4 w-4" />
            </span>
            <span>AttendPass</span>
            {demoMode && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                DEMO
              </span>
            )}
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            {navLinks.map(({ href, label, icon: Icon }) => {
              const active = pathname === href || pathname === `${href}/`;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium text-slate-900 dark:text-white">
                  {user.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </>
          ) : (
            <Link
              href="/passes"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>

      {/* Mobile Nav */}
      <nav className="flex items-center justify-around border-t border-slate-100 px-2 py-1.5 sm:hidden dark:border-slate-800">
        {navLinks.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname === `${href}/`;
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                active
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
