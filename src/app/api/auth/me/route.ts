import { NextResponse } from 'next/server';
import { getCurrentUser, hasValidStaffPinCookie, requireStaffUser } from '@/lib/auth';
import { getAllowedEmailDomains, getStaffPin, isDemoMode } from '@/lib/config';

export async function GET() {
  const user = await getCurrentUser();
  const staff = await requireStaffUser();

  return NextResponse.json({
    user,
    isStaff: Boolean(staff),
    staffPinUnlocked: await hasValidStaffPinCookie(),
    hasStaffPinConfigured: Boolean(getStaffPin()),
    demoMode: isDemoMode(),
    allowedDomains: getAllowedEmailDomains(),
    ssoProvider: process.env.NEXT_PUBLIC_SSO_PROVIDER || null,
    ssoLabel: process.env.NEXT_PUBLIC_SSO_LABEL || 'University SSO',
  });
}
