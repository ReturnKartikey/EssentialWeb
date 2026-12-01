import fs from 'fs/promises';
import path from 'path';
import type { NothingUser } from '@/types';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');

async function ensureUserDir(userId: string) {
  const userDir = path.join(DATA_DIR, 'users', userId);
  await fs.mkdir(userDir, { recursive: true });
  return userDir;
}

export async function saveUserAuth(user: NothingUser): Promise<void> {
  const userDir = await ensureUserDir(user.uuid);
  const filePath = path.join(userDir, 'auth.json');
  await fs.writeFile(
    filePath,
    JSON.stringify({ ...user, updatedAt: Date.now() }, null, 2),
    { encoding: 'utf-8', mode: 0o600 }
  );
}

export async function clearUserStorage(userId: string): Promise<void> {
  if (!userId || userId.includes('..') || userId.includes('/') || userId.includes('\\')) return;
  try {
    const userDir = path.join(DATA_DIR, 'users', userId);
    await fs.rm(userDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}

export async function getUserAuth(userId: string): Promise<NothingUser | null> {
  try {
    const userDir = await ensureUserDir(userId);
    const filePath = path.join(userDir, 'auth.json');
    const content = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}
