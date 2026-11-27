import crypto from 'node:crypto';
import type { AdminCredentialHash, ServerRoomState } from './roomEngine.ts';

export const MIN_ADMIN_PASSWORD_LENGTH = 4;
export const MAX_ADMIN_PASSWORD_LENGTH = 64;
const DEFAULT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export type AdminAuthSource = 'env' | 'claimed' | 'unconfigured';

export interface AdminAuthStatus {
  configured: boolean;
  source: AdminAuthSource;
}

export function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

export function getAdminAuthStatus(
  room: Pick<ServerRoomState, 'adminCredential'>,
  envPasscode = getEnvAdminPasscode()
): AdminAuthStatus {
  if (envPasscode.length > 0) {
    return { configured: true, source: 'env' };
  }
  if (room.adminCredential && room.adminCredential.hash && room.adminCredential.salt) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'unconfigured' };
}

export function isValidAdminPasswordFormat(password: unknown): password is string {
  return (
    typeof password === 'string' &&
    password.length >= MIN_ADMIN_PASSWORD_LENGTH &&
    password.length <= MAX_ADMIN_PASSWORD_LENGTH
  );
}

export function hashAdminPassword(password: string): AdminCredentialHash {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyStoredAdminPassword(
  password: string,
  credential: AdminCredentialHash
): boolean {
  try {
    const derived = crypto.scryptSync(password, credential.salt, 64);
    const expected = Buffer.from(credential.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyEnvAdminPasscode(password: string, envPasscode: string): boolean {
  if (!envPasscode) return false;
  const a = crypto.createHash('sha256').update(password, 'utf8').digest();
  const b = crypto.createHash('sha256').update(envPasscode, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function verifyAdminPasscode(
  password: string,
  room: Pick<ServerRoomState, 'adminCredential'>,
  envPasscode = getEnvAdminPasscode()
): boolean {
  if (typeof password !== 'string' || password.length === 0) return false;
  if (envPasscode.length > 0) {
    return verifyEnvAdminPasscode(password, envPasscode);
  }
  if (room.adminCredential) {
    return verifyStoredAdminPassword(password, room.adminCredential);
  }
  return false;
}

export function createAdminSessionSecret(): Buffer {
  const fromEnv = (process.env.ADMIN_SESSION_SECRET ?? '').trim();
  if (fromEnv.length >= 16) {
    return crypto.createHash('sha256').update(fromEnv, 'utf8').digest();
  }
  return crypto.randomBytes(32);
}

export function createAdminSessionToken(
  secret: Buffer,
  ttlMs = DEFAULT_TOKEN_TTL_MS
): string {
  const payload = Buffer.from(
    JSON.stringify({
      exp: Date.now() + ttlMs,
      nonce: crypto.randomBytes(12).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload, 'utf8')
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: unknown, secret: Buffer): boolean {
  if (typeof token !== 'string') return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payload, 'utf8')
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sig, 'base64url');
  } catch {
    return false;
  }
  if (providedSig.length !== expectedSig.length) return false;
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: unknown;
    };
    return typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}
