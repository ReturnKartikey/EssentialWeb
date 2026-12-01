import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { NothingUser } from '@/types';

const globalForStorage = globalThis as unknown as {
  __essentialUserAuthCache?: Map<string, NothingUser>;
};

const memoryAuthCache =
  globalForStorage.__essentialUserAuthCache ||
  (globalForStorage.__essentialUserAuthCache = new Map<string, NothingUser>());

export function getDataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  if (configured) return configured;
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'essential-space-data');
  }
  return path.join(process.cwd(), 'data');
}

async function ensureUserDir(userId: string) {
  const userDir = path.join(getDataDir(), 'users', userId);
  await fs.mkdir(userDir, { recursive: true });
  return userDir;
}

export async function saveUserAuth(user: NothingUser): Promise<void> {
  memoryAuthCache.set(user.uuid, { ...user });
  try {
    const userDir = await ensureUserDir(user.uuid);
    const filePath = path.join(userDir, 'auth.json');
    await fs.writeFile(
      filePath,
      JSON.stringify({ ...user, updatedAt: Date.now() }, null, 2),
      { encoding: 'utf-8', mode: 0o600 }
    );
  } catch {
    // Non-fatal in read-only/serverless environments; HttpOnly cookie remains authoritative.
  }
}

export async function clearUserStorage(userId: string): Promise<void> {
  if (!userId || userId.includes('..') || userId.includes('/') || userId.includes('\\')) return;
  memoryAuthCache.delete(userId);
  try {
    const userDir = path.join(getDataDir(), 'users', userId);
    await fs.rm(userDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}

export async function getUserAuth(userId: string): Promise<NothingUser | null> {
  const mem = memoryAuthCache.get(userId);
  if (mem) return mem;
  try {
    const userDir = path.join(getDataDir(), 'users', userId);
    const filePath = path.join(userDir, 'auth.json');
    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(content) as NothingUser;
    memoryAuthCache.set(userId, parsed);
    return parsed;
  } catch {
    return null;
  }
}
