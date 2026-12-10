import { afterEach, describe, expect, it } from 'vitest';
import { isEmailAllowed } from '@/lib/config';
import {
  computeTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from '@/lib/totp';
import {
  computeTotpCodeWeb,
  verifyTotpCodeWeb,
} from '@/lib/totp-web';

describe('TOTP anti-cheating rotation (Node & WebCrypto parity)', () => {
  it('accepts current step and 1-step-prior codes, rejects expired codes', async () => {
    const secret = generateTotpSecret();
    const stepSeconds = 30;
    const baseMs = 1_700_000_010_000;

    const currentCode = computeTotpCode(secret, stepSeconds, baseMs);
    const currentCodeWeb = await computeTotpCodeWeb(secret, stepSeconds, baseMs);
    const prevCode = computeTotpCode(secret, stepSeconds, baseMs - 30_000);
    const expiredCode = computeTotpCode(secret, stepSeconds, baseMs - 65_000);

    expect(currentCode).toMatch(/^\d{6}$/);
    expect(currentCodeWeb).toBe(currentCode);

    expect(verifyTotpCode(secret, currentCode, stepSeconds, 1, baseMs)).toBe(true);
    expect(verifyTotpCode(secret, prevCode, stepSeconds, 1, baseMs)).toBe(true);
    expect(verifyTotpCode(secret, expiredCode, stepSeconds, 1, baseMs)).toBe(false);
    expect(verifyTotpCode(secret, '000000', stepSeconds, 1, baseMs)).toBe(false);
    expect(verifyTotpCode(secret, 'abc', stepSeconds, 1, baseMs)).toBe(false);

    expect(
      await verifyTotpCodeWeb(secret, currentCode, stepSeconds, 1, baseMs)
    ).toBe(true);
    expect(
      await verifyTotpCodeWeb(secret, expiredCode, stepSeconds, 1, baseMs)
    ).toBe(false);
  });
});

describe('University email domain validation', () => {
  const originalDomain = process.env.ALLOWED_EMAIL_DOMAIN;

  afterEach(() => {
    if (originalDomain === undefined) {
      delete process.env.ALLOWED_EMAIL_DOMAIN;
    } else {
      process.env.ALLOWED_EMAIL_DOMAIN = originalDomain;
    }
  });

  it('restricts emails to configured university domains', () => {
    process.env.ALLOWED_EMAIL_DOMAIN = 'haw-hamburg.de,cs.haw-hamburg.de';
    expect(isEmailAllowed('alex@haw-hamburg.de')).toBe(true);
    expect(isEmailAllowed('Alex@CS.HAW-HAMBURG.DE')).toBe(true);
    expect(isEmailAllowed('friend@gmail.com')).toBe(false);
    expect(isEmailAllowed('invalid-email')).toBe(false);
  });

  it('allows any valid email when wildcard is set', () => {
    process.env.ALLOWED_EMAIL_DOMAIN = '*';
    expect(isEmailAllowed('student@gmail.com')).toBe(true);
  });

  it('falls back to haw-hamburg.de when env var is empty string', () => {
    process.env.ALLOWED_EMAIL_DOMAIN = '';
    expect(isEmailAllowed('alex@haw-hamburg.de')).toBe(true);
    expect(isEmailAllowed('alex@gmail.com')).toBe(false);
  });
});
