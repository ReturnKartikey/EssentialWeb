import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { SignJWT, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import { getDataDir } from '@/lib/storage';
import type { NothingUser, SafeNothingUser } from '@/types';

const globalForSecret = globalThis as unknown as {
  __essentialSessionSecret?: string;
};

function getSecretKey(): string {
  const envSecret = (process.env.SESSION_SECRET || process.env.NOTHING_SESSION_SECRET)?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  if (globalForSecret.__essentialSessionSecret) {
    return globalForSecret.__essentialSessionSecret;
  }

  // Persist an auto-generated random secret inside DATA_DIR (gitignored) so sessions
  // remain valid across restarts without ever hardcoding secrets in source control.
  const dataDir = getDataDir();
  const secretFile = path.join(dataDir, '.session_secret');

  try {
    if (fs.existsSync(secretFile)) {
      const stored = fs.readFileSync(secretFile, 'utf-8').trim();
      if (stored.length >= 32) {
        globalForSecret.__essentialSessionSecret = stored;
        return stored;
      }
    }
  } catch {
    // ignore read error
  }

  const generated = crypto.randomBytes(48).toString('hex');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(secretFile, generated, { encoding: 'utf-8', mode: 0o600 });
  } catch {
    // ignore write error in read-only environments
  }

  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[Security] SESSION_SECRET env var is not set; using an instance-local generated secret.'
    );
  }

  globalForSecret.__essentialSessionSecret = generated;
  return generated;
}

function getEncodedKey(): Uint8Array {
  return new TextEncoder().encode(getSecretKey());
}

export const COOKIE_NAME = 'nothing_session';
export const OTP_FLOW_COOKIE = 'nothing_otp_flow';

export function toSafeNothingUser(user: NothingUser): SafeNothingUser {
  return {
    uuid: user.uuid,
    email: user.email,
    userName: user.userName,
    nickName: user.nickName,
    avatarLink: user.avatarLink,
    country: user.country,
    isDemo: Boolean(user.isDemo),
    hasRefreshToken: Boolean(user.refreshToken || user.hasRefreshToken),
    handle: user.handle,
    bio: user.bio,
    deviceLabel: user.deviceLabel,
    joinedAt: user.joinedAt,
  };
}

export async function isHttpsConnection(): Promise<boolean> {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;

  try {
    const headerList = await headers();
    const proto =
      headerList.get('x-forwarded-proto') ||
      headerList.get('x-forwarded-protocol') ||
      headerList.get('x-url-scheme');
    if (proto && proto.toLowerCase().split(',')[0].trim() === 'https') {
      return true;
    }

    const referer = headerList.get('referer');
    if (referer && referer.toLowerCase().startsWith('https://')) {
      return true;
    }

    const origin = headerList.get('origin');
    if (origin && origin.toLowerCase().startsWith('https://')) {
      return true;
    }
  } catch {
    // headers() unavailable outside request context
  }

  return false;
}

function clipCookieField(val: string | undefined, max: number): string | undefined {
  if (!val) return undefined;
  return val.length > max ? val.slice(0, max) : val;
}

export function isJwtExpiredOrExpiring(jwt: string, bufferSeconds = 180): boolean {
  if (!jwt || jwt === 'DEMO_MODE' || jwt === 'SESSION_COOKIE') return false;
  const parts = jwt.split('.');
  if (parts.length < 2) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      exp?: unknown;
    };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return false;
    }
    return payload.exp * 1000 - Date.now() <= bufferSeconds * 1000;
  } catch {
    return false;
  }
}

export async function signSessionToken(user: NothingUser): Promise<string> {
  return new SignJWT({
    uuid: user.uuid,
    email: user.email,
    userName: clipCookieField(user.userName || user.email.split('@')[0], 64),
    nickName: clipCookieField(user.nickName, 64),
    avatarLink:
      user.avatarLink && !user.avatarLink.startsWith('data:')
        ? clipCookieField(user.avatarLink, 320)
        : undefined,
    country: clipCookieField(user.country, 16),
    token: user.token,
    refreshToken: user.refreshToken,
    isDemo: Boolean(user.isDemo),
    handle: clipCookieField(user.handle, 48),
    bio: clipCookieField(user.bio, 160),
    deviceLabel: clipCookieField(user.deviceLabel, 64),
    joinedAt: clipCookieField(user.joinedAt, 48),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getEncodedKey());
}

async function verifySessionToken(sessionJwt: string): Promise<NothingUser | null> {
  if (!sessionJwt) return null;
  try {
    const { payload } = await jwtVerify(sessionJwt, getEncodedKey(), {
      algorithms: ['HS256'],
    });
    if (!payload?.uuid || !payload?.token) return null;

    return {
      uuid: payload.uuid as string,
      email: (payload.email as string) || 'user@nothing.tech',
      userName: payload.userName as string | undefined,
      nickName: payload.nickName as string | undefined,
      avatarLink: payload.avatarLink as string | undefined,
      country: payload.country as string | undefined,
      token: payload.token as string,
      refreshToken: payload.refreshToken as string | undefined,
      isDemo: Boolean(payload.isDemo),
      hasRefreshToken: Boolean(payload.refreshToken),
      handle: payload.handle as string | undefined,
      bio: payload.bio as string | undefined,
      deviceLabel: payload.deviceLabel as string | undefined,
      joinedAt: payload.joinedAt as string | undefined,
    };
  } catch {
    return null;
  }
}

export async function createSession(user: NothingUser) {
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const isSecure = await isHttpsConnection();
  const session = await signSessionToken(user);

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, session, {
    httpOnly: true,
    secure: isSecure,
    expires: expiresAt,
    sameSite: 'lax',
    path: '/',
  });

  return session;
}

export async function getSession(): Promise<NothingUser | null> {
  const cookieStore = await cookies();
  const session = cookieStore.get(COOKIE_NAME)?.value;
  if (!session) return null;
  return verifySessionToken(session);
}

function deriveAesKey(): Buffer {
  return crypto.createHash('sha256').update(getSecretKey(), 'utf8').digest();
}

export function encryptOpaquePayload(payload: unknown): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveAesKey(), iv);
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(json), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptOpaquePayload<T>(token: string): T | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveAesKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export async function deleteSession() {
  const cookieStore = await cookies();
  const isSecure = await isHttpsConnection();
  try {
    cookieStore.delete(COOKIE_NAME);
  } catch {
    // ignore
  }
  try {
    cookieStore.set(COOKIE_NAME, '', {
      httpOnly: true,
      secure: isSecure,
      maxAge: 0,
      sameSite: 'lax',
      path: '/',
    });
  } catch {
    // ignore
  }
}
