import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isEmailAllowed } from '@/lib/config';
import { LocalFileStore } from '@/lib/store';
import {
  computeTotpCode,
  generateTokenId,
  generateTotpSecret,
  verifyTotpCode,
} from '@/lib/totp';

describe('TOTP anti-cheating rotation', () => {
  it('accepts current step and 1-step-prior codes, rejects expired codes', () => {
    const secret = generateTotpSecret();
    const stepSeconds = 30;
    const baseMs = 1_700_000_010_000;

    const currentCode = computeTotpCode(secret, stepSeconds, baseMs);
    const prevCode = computeTotpCode(secret, stepSeconds, baseMs - 30_000);
    const expiredCode = computeTotpCode(secret, stepSeconds, baseMs - 65_000);

    expect(currentCode).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, currentCode, stepSeconds, 1, baseMs)).toBe(true);
    expect(verifyTotpCode(secret, prevCode, stepSeconds, 1, baseMs)).toBe(true);
    expect(verifyTotpCode(secret, expiredCode, stepSeconds, 1, baseMs)).toBe(false);
    expect(verifyTotpCode(secret, '000000', stepSeconds, 1, baseMs)).toBe(false);
    expect(verifyTotpCode(secret, 'abc', stepSeconds, 1, baseMs)).toBe(false);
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
    process.env.ALLOWED_EMAIL_DOMAIN = 'uni.edu,cs.uni.edu';
    expect(isEmailAllowed('alex@uni.edu')).toBe(true);
    expect(isEmailAllowed('Alex@CS.UNI.EDU')).toBe(true);
    expect(isEmailAllowed('friend@gmail.com')).toBe(false);
    expect(isEmailAllowed('invalid-email')).toBe(false);
  });

  it('allows any valid email when wildcard is set', () => {
    process.env.ALLOWED_EMAIL_DOMAIN = '*';
    expect(isEmailAllowed('student@gmail.com')).toBe(true);
  });
});

describe('LocalFileStore token lifecycle & atomic redemption', () => {
  const tempFiles: string[] = [];

  async function makeTempStore() {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'attendpass-test-'));
    const dbPath = path.join(dir, 'db.json');
    tempFiles.push(dir);
    return new LocalFileStore(dbPath);
  }

  afterEach(async () => {
    while (tempFiles.length > 0) {
      const dir = tempFiles.pop()!;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('prevents duplicate claims and double-redemption (including concurrent scans)', async () => {
    const store = await makeTempStore();
    await store.upsertSession({
      lecture_id: 'LECTURE_12',
      title: 'Lecture 12',
      valid_for_lab_date: '2026-12-14',
      step_seconds: 30,
      is_active: true,
    });

    const tokenId = generateTokenId();
    const first = await store.createToken({
      token_id: tokenId,
      student_email: 'alex@uni.edu',
      student_name: 'Alex Morgan',
      lecture_id: 'LECTURE_12',
      valid_for_lab_date: '2026-12-14',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    });
    expect(first.created).toBe(true);

    // Duplicate claim for same student + lecture returns existing token
    const dup = await store.createToken({
      token_id: generateTokenId(),
      student_email: 'ALEX@uni.edu',
      student_name: 'Alex Morgan',
      lecture_id: 'LECTURE_12',
      valid_for_lab_date: '2026-12-14',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    });
    expect(dup.created).toBe(false);
    expect(dup.token.token_id).toBe(tokenId);

    // Wrong lab date is rejected
    const wrongDate = await store.redeemTokenAtomically(
      tokenId,
      '2026-12-21',
      'ta@uni.edu'
    );
    expect(wrongDate.ok).toBe(false);
    expect(wrongDate.code).toBe('WRONG_DATE');

    // Concurrent redemption: exactly one succeeds, the other gets ALREADY_REDEEMED
    const [r1, r2] = await Promise.all([
      store.redeemTokenAtomically(tokenId, '2026-12-14', 'ta1@uni.edu'),
      store.redeemTokenAtomically(tokenId, '2026-12-14', 'ta2@uni.edu'),
    ]);

    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0].code).toBe('ALREADY_REDEEMED');
  });
});
