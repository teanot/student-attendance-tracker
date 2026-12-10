export function isDemoMode(): boolean {
  if (process.env.DEMO_MODE === 'true') {
    return true;
  }
  return !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY;
}

export function getAllowedEmailDomains(): string[] {
  const raw = process.env.ALLOWED_EMAIL_DOMAIN ?? 'uni.edu';
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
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
  const raw = process.env.STAFF_EMAILS ?? 'prof@uni.edu,ta@uni.edu';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isConfiguredStaffEmail(email: string): boolean {
  return getStaffEmails().includes(email.trim().toLowerCase());
}

export function getStaffPin(): string | null {
  const pin = process.env.STAFF_PIN?.trim();
  return pin && pin.length > 0 ? pin : null;
}

/**
 * Returns today's date in YYYY-MM-DD format in the configured APP_TIMEZONE.
 */
export function getTodayDateString(now: Date = new Date()): string {
  const timeZone = process.env.APP_TIMEZONE || 'UTC';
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
    // Fallback to UTC ISO date if invalid timezone is provided
  }
  return now.toISOString().slice(0, 10);
}

export function getAppBaseUrl(requestOrigin?: string): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  }
  if (requestOrigin) {
    return requestOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function deriveDisplayNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'Student';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
