import crypto from 'node:crypto';

const DEFAULT_STEP_SECONDS = 30;
const CODE_DIGITS = 6;

/**
 * Generates a cryptographically random 32-byte hex secret for a lecture session.
 */
export function generateTotpSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Generates a unique, human-friendly single-use token ID (e.g. tok_9f8a7b6c1d2e).
 */
export function generateTokenId(): string {
  return `tok_${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Computes a 6-digit TOTP code for the given secret and time step.
 */
export function computeTotpCode(
  secret: string,
  stepSeconds: number = DEFAULT_STEP_SECONDS,
  timestampMs: number = Date.now()
): string {
  const step = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(step));

  const hmac = crypto.createHmac('sha256', secret).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;

  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** CODE_DIGITS;
  return otp.toString().padStart(CODE_DIGITS, '0');
}

/**
 * Verifies a 6-digit TOTP code against the current step and up to `windowSteps`
 * preceding steps (default 1, allowing ~30-60s total grace for mobile scanning).
 */
export function verifyTotpCode(
  secret: string,
  candidateCode: string,
  stepSeconds: number = DEFAULT_STEP_SECONDS,
  windowSteps: number = 1,
  timestampMs: number = Date.now()
): boolean {
  const normalized = candidateCode.trim();
  if (!/^\d{6}$/.test(normalized)) {
    return false;
  }

  const candidateBuf = Buffer.from(normalized, 'utf8');

  for (let offset = 0; offset <= windowSteps; offset++) {
    const checkTimeMs = timestampMs - offset * stepSeconds * 1000;
    if (checkTimeMs < 0) continue;
    const expected = computeTotpCode(secret, stepSeconds, checkTimeMs);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Returns timing metadata for the current TOTP window so the projector UI can
 * render an accurate countdown ring.
 */
export function getTotpWindowInfo(
  stepSeconds: number = DEFAULT_STEP_SECONDS,
  timestampMs: number = Date.now()
): {
  step: number;
  secondsRemaining: number;
  expiresAtMs: number;
} {
  const nowSec = Math.floor(timestampMs / 1000);
  const step = Math.floor(nowSec / stepSeconds);
  const expiresAtSec = (step + 1) * stepSeconds;
  const secondsRemaining = Math.max(1, expiresAtSec - nowSec);

  return {
    step,
    secondsRemaining,
    expiresAtMs: expiresAtSec * 1000,
  };
}
