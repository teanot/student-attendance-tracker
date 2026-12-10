export function isDemoMode(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true' || process.env.DEMO_MODE === 'true') {
    return true;
  }
  return !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

export function getAllowedEmailDomains(): string[] {
  const raw =
    process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN?.trim() ||
    process.env.ALLOWED_EMAIL_DOMAIN?.trim() ||
    'haw-hamburg.de';
  const domains = raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  return domains.length > 0 ? domains : ['haw-hamburg.de'];
}

export function isEmailAllowed(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex <= 0 || atIndex === normalized.length - 1) {
    return false;
  }

  const domains = getAllowedEmailDomains();
  if (domains.includes('*')) {
    return true;
  }

  const domain = normalized.slice(atIndex + 1);
  return domains.includes(domain);
}

export function getStaffEmails(): string[] {
  const raw =
    process.env.NEXT_PUBLIC_STAFF_EMAILS?.trim() ||
    process.env.STAFF_EMAILS?.trim() ||
    'prof@haw-hamburg.de,ta@haw-hamburg.de';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isConfiguredStaffEmail(email: string): boolean {
  return getStaffEmails().includes(email.trim().toLowerCase());
}

export function getStaffPin(): string | null {
  const pin = (
    process.env.NEXT_PUBLIC_STAFF_PIN?.trim() ||
    process.env.STAFF_PIN?.trim() ||
    '2468'
  ).trim();
  return pin.length > 0 ? pin : null;
}

export function getTodayDateString(now: Date = new Date()): string {
  const timeZone = process.env.NEXT_PUBLIC_APP_TIMEZONE || process.env.APP_TIMEZONE || 'Europe/Berlin';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback
  }
  return now.toISOString().slice(0, 10);
}

export function getAppBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.replace(/\/+$/, '') || '';
    return `${window.location.origin}${basePath}`;
  }
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') || 'http://localhost:3000';
}

export function deriveDisplayNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'Student';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
