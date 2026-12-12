import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

/**
 * Encrypts brokerage API keys (ad platform tokens, webhook keys) before they go in the database, so a
 * copy of the database or a backup alone doesn't give them away. AES-256-GCM, keyed by SECRETS_KEY,
 * or by a key derived from JWT_SECRET when SECRETS_KEY isn't set.
 */
function key(): Buffer {
  const raw = process.env.SECRETS_KEY;
  if (raw && raw.length < 32) throw new Error('SECRETS_KEY must be at least 32 characters');
  return createHash('sha256').update(raw ? `secrets:${raw}` : `secrets-from-jwt:${config.jwtSecret}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')}`;
}

/** Returns null when the value can't be read (wrong key, damaged), so callers treat it as not set. */
export function decryptSecret(stored: string | undefined | null): string | null {
  if (!stored?.startsWith('v1:')) return null;
  try {
    const buf = Buffer.from(stored.slice(3), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key(), buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Compares two secrets in constant time, whatever their lengths. */
export function sameSecret(given: string | undefined | null, expected: string | undefined | null): boolean {
  if (!given || !expected) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export function newInboundKey(): string {
  return randomBytes(24).toString('base64url');
}
