const DEFAULT_STEP_SECONDS = 30;
const CODE_DIGITS = 6;

export function generateTotpSecretWeb(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateTokenIdWeb(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `tok_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export async function computeTotpCodeWeb(
  secret: string,
  stepSeconds: number = DEFAULT_STEP_SECONDS,
  timestampMs: number = Date.now()
): Promise<string> {
  const step = Math.floor(timestampMs / 1000 / stepSeconds);
  const counter = new ArrayBuffer(8);
  const view = new DataView(counter);
  view.setBigUint64(0, BigInt(step), false);

  const keyBytes = new TextEncoder().encode(secret);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);

  const otp = binary % 10 ** CODE_DIGITS;
  return otp.toString().padStart(CODE_DIGITS, '0');
}

export async function verifyTotpCodeWeb(
  secret: string,
  candidateCode: string,
  stepSeconds: number = DEFAULT_STEP_SECONDS,
  windowSteps: number = 1,
  timestampMs: number = Date.now()
): Promise<boolean> {
  const normalized = candidateCode.trim();
  if (!/^\d{6}$/.test(normalized)) {
    return false;
  }

  for (let offset = 0; offset <= windowSteps; offset++) {
    const checkTimeMs = timestampMs - offset * stepSeconds * 1000;
    if (checkTimeMs < 0) continue;
    const expected = await computeTotpCodeWeb(secret, stepSeconds, checkTimeMs);
    if (expected === normalized) {
      return true;
    }
  }
  return false;
}

export function getTotpWindowInfoWeb(
  stepSeconds: number = DEFAULT_STEP_SECONDS,
  timestampMs: number = Date.now()
) {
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
