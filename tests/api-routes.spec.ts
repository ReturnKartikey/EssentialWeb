import { test, expect } from '@playwright/test';

test.describe('API Route Security, Auth & SSRF/CSRF Invariants', () => {
  test('unauthenticated & tampered /api/auth/session fail closed without redirect loop', async ({
    request,
    baseURL,
  }) => {
    const res = await request.get('/api/auth/session');
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ authenticated: false, user: null });

    const invalidRes = await request.get('/api/auth/session', {
      headers: {
        Cookie: 'nothing_session=tampered.invalid.token',
        Origin: baseURL || 'http://127.0.0.1:3199',
      },
    });
    expect(invalidRes.status()).toBe(401);
    const setCookie = invalidRes.headers()['set-cookie'] || '';
    expect(setCookie).toContain('nothing_session=;');
  });

  test('/api/auth/login enforces CSRF origin checks and validates payloads', async ({
    request,
    baseURL,
  }) => {
    const crossOrigin = await request.post('/api/auth/login', {
      headers: {
        Origin: 'https://evil-attacker.example',
      },
      data: { action: 'demo' },
    });
    expect(crossOrigin.status()).toBe(403);

    const reservedToken = await request.post('/api/auth/login', {
      headers: { Origin: baseURL! },
      data: { token: 'SESSION_COOKIE' },
    });
    expect(reservedToken.status()).toBe(400);

    const badEmail = await request.post('/api/auth/login', {
      headers: { Origin: baseURL! },
      data: { email: 'not-an-email' },
    });
    expect(badEmail.status()).toBe(400);
  });

  test('Demo login -> session -> profile PATCH -> refresh -> logout lifecycle', async ({
    playwright,
    baseURL,
  }) => {
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL! },
    });

    try {
      const loginRes = await ctx.post('/api/auth/login', {
        data: { action: 'demo' },
      });
      expect(loginRes.status()).toBe(200);
      expect(loginRes.headers()['cache-control']).toBe('no-store');
      expect(loginRes.headers()['strict-transport-security']).toBe(
        'max-age=31536000; includeSubDomains'
      );
      const loginJson = await loginRes.json();
      expect(loginJson.success).toBe(true);
      expect(loginJson.user.isDemo).toBe(true);
      expect(loginJson.user.token).toBeUndefined();
      expect(loginJson.user.refreshToken).toBeUndefined();

      const setCookieHeader = loginRes.headers()['set-cookie'] || '';
      expect(setCookieHeader.toLowerCase()).toContain('httponly');
      expect(setCookieHeader).toContain('nothing_session=');

      const sessionRes = await ctx.get('/api/auth/session');
      expect(sessionRes.status()).toBe(200);
      const sessionJson = await sessionRes.json();
      expect(sessionJson.authenticated).toBe(true);
      expect(sessionJson.user.uuid).toBe('demo-local-user');

      // Profile PATCH rejects cross-site origin even when authenticated
      const csrfPatch = await ctx.patch('/api/auth/session', {
        headers: { Origin: 'https://evil.example' },
        data: { nickName: 'Hacked' },
      });
      expect(csrfPatch.status()).toBe(403);

      // Valid same-origin PATCH updates display name cleanly
      const validPatch = await ctx.patch('/api/auth/session', {
        data: { nickName: 'Kartikey N.', deviceLabel: 'Phone (3a)' },
      });
      expect(validPatch.status()).toBe(200);
      const patchJson = await validPatch.json();
      expect(patchJson.user.nickName).toBe('Kartikey N.');
      expect(patchJson.user.deviceLabel).toBe('Phone (3a)');

      // Refresh in demo succeeds cleanly without external calls
      const refreshRes = await ctx.post('/api/auth/refresh');
      expect(refreshRes.status()).toBe(200);
      expect(refreshRes.headers()['cache-control']).toBe('no-store');

      // Logout clears session and any stale OTP flow cookie
      const logoutRes = await ctx.post('/api/auth/logout');
      expect(logoutRes.status()).toBe(200);
      expect(logoutRes.headers()['cache-control']).toBe('no-store');
      const logoutCookies = logoutRes
        .headersArray()
        .filter((h) => h.name.toLowerCase() === 'set-cookie')
        .map((h) => h.value)
        .join('\n');
      expect(logoutCookies).toContain('nothing_session=;');
      expect(logoutCookies).toContain('nothing_otp_flow=;');

      const afterLogout = await ctx.get('/api/auth/session');
      expect(afterLogout.status()).toBe(401);
    } finally {
      await ctx.dispose();
    }
  });

  test('/api/proxy enforces auth, CSRF, and strict Demo isolation', async ({
    playwright,
    baseURL,
  }) => {
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL! },
    });

    try {
      // Unauthenticated GET -> 401 + X-Session-Expired
      const unauth = await ctx.get('/api/proxy?url=https://api.nothing.tech/test');
      expect(unauth.status()).toBe(401);
      expect(unauth.headers()['x-session-expired']).toBe('1');

      // Unauthenticated cross-site POST -> 403 CSRF check first
      const crossSite = await ctx.post('/api/proxy?url=https://api.nothing.tech/test', {
        headers: { Origin: 'https://attacker.example' },
      });
      expect(crossSite.status()).toBe(403);

      // Authenticated Demo user is blocked from calling Nothing Cloud proxy
      await ctx.post('/api/auth/login', { data: { action: 'demo' } });
      const demoProxy = await ctx.post('/api/proxy?url=https://api.nothing.tech/test');
      expect(demoProxy.status()).toBe(403);
    } finally {
      await ctx.dispose();
    }
  });

  test('/api/link-preview requires authentication and blocks SSRF/private URLs', async ({
    playwright,
    baseURL,
  }) => {
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL! },
    });

    try {
      const unauth = await ctx.get('/api/link-preview?url=https://nothing.tech');
      expect(unauth.status()).toBe(401);

      await ctx.post('/api/auth/login', { data: { action: 'demo' } });

      const ssrfTargets = [
        'http://127.0.0.1:3199/api/auth/session',
        'http://localhost:3199/',
        'http://169.254.169.254/latest/meta-data',
        'http://192.168.1.1/admin',
        'http://10.0.0.1/internal',
        'http://[::1]/secret',
        'javascript:alert(1)',
        'file:///etc/passwd',
        'http://user:pass@example.com',
      ];

      for (const target of ssrfTargets) {
        const res = await ctx.get(`/api/link-preview?url=${encodeURIComponent(target)}`);
        expect(res.status(), `Expected 400 SSRF block for ${target}`).toBe(400);
      }
    } finally {
      await ctx.dispose();
    }
  });

  test('dummy reviewer login a@gmail.com / a / OTP 111111 creates isolated demo session', async ({
    playwright,
    baseURL,
  }) => {
    const ctx = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL! },
    });

    try {
      const badPwd = await ctx.post('/api/auth/login', {
        data: { email: 'a@gmail.com', password: 'wrong' },
      });
      expect(badPwd.status()).toBe(401);

      const start = await ctx.post('/api/auth/login', {
        data: { email: 'a@gmail.com', password: 'a' },
      });
      expect(start.status()).toBe(200);
      const startJson = await start.json();
      expect(startJson.status).toBe('OTP_REQUIRED');

      const badOtp = await ctx.post('/api/auth/login', {
        data: { action: 'verify_otp', sessionId: startJson.sessionId, code: '000000' },
      });
      expect(badOtp.status()).toBe(401);

      const okOtp = await ctx.post('/api/auth/login', {
        data: { action: 'verify_otp', sessionId: startJson.sessionId, code: '111111' },
      });
      expect(okOtp.status()).toBe(200);
      const okJson = await okOtp.json();
      expect(okJson.status).toBe('SUCCESS');
      expect(okJson.user.isDemo).toBe(true);
    } finally {
      await ctx.dispose();
    }
  });

  test('SEO endpoints & OpenGraph social snippet cards respond 200 without auth redirect', async ({
    request,
  }) => {
    for (const path of [
      '/robots.txt',
      '/sitemap.xml',
      '/manifest.webmanifest',
      '/opengraph-image',
      '/twitter-image',
    ]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `Expected 200 for ${path}`).toBe(200);
    }

    const ogImg = await request.get('/opengraph-image');
    expect(ogImg.headers()['content-type']).toContain('image/png');

    const loginHtml = await (await request.get('/login')).text();
    expect(loginHtml).toContain('property="og:image"');
    expect(loginHtml).toContain('name="twitter:card"');
    expect(loginHtml).toContain('application/ld+json');
  });
});
