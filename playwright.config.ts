import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { chromium, defineConfig } from '@playwright/test';

const TEST_PORT = 3199;

function resolveChromiumExecutable(): string | undefined {
  const defaultExec = chromium.executablePath();
  if (defaultExec && existsSync(defaultExec)) {
    return defaultExec;
  }

  const localCacheDir = process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'ms-playwright')
    : undefined;

  if (localCacheDir && existsSync(localCacheDir)) {
    const dirs = readdirSync(localCacheDir)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const winBin = join(localCacheDir, dir, 'chrome-win64', 'chrome.exe');
      if (existsSync(winBin)) return winBin;
      const linuxBin = join(localCacheDir, dir, 'chrome-linux', 'chrome');
      if (existsSync(linuxBin)) return linuxBin;
    }
  }

  return undefined;
}

const resolvedExecutable = resolveChromiumExecutable();

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${TEST_PORT}`,
    trace: 'on-first-retry',
    launchOptions: resolvedExecutable ? { executablePath: resolvedExecutable } : undefined,
  },
  webServer: {
    command: 'node .next/standalone/server.js',
    url: `http://127.0.0.1:${TEST_PORT}/login`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      PORT: String(TEST_PORT),
      HOSTNAME: '127.0.0.1',
      SESSION_SECRET: 'playwright-e2e-test-session-secret-0123456789',
      ALLOW_DEMO_LOGIN: 'true',
    },
  },
});
