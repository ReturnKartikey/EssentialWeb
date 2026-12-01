import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getSafeExternalUrl,
  isSafeHttpUrl,
  redactSensitiveTokens,
  validateExternalPreviewUrl,
  validateProxyTarget,
  verifySameOrigin,
} from './security.ts';
import { checkRateLimit } from './rate-limit.ts';

describe('Security Utilities — XSS, SSRF & CSRF', () => {
  test('isSafeHttpUrl allows http/https and blocks javascript/data/vbscript URLs', () => {
    assert.equal(isSafeHttpUrl('https://nothing.tech/path?a=1'), true);
    assert.equal(isSafeHttpUrl('http://example.com'), true);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('JAVASCRIPT:alert(document.cookie)'), false);
    assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
    assert.equal(isSafeHttpUrl(''), false);
    assert.equal(isSafeHttpUrl(undefined), false);
  });

  test('getSafeExternalUrl normalizes scheme-less domains and rejects unsafe schemes', () => {
    assert.equal(getSafeExternalUrl('nothing.tech/essential'), 'https://nothing.tech/essential');
    assert.equal(getSafeExternalUrl('https://nothing.community'), 'https://nothing.community');
    assert.equal(getSafeExternalUrl('javascript:void(0)'), undefined);
    assert.equal(getSafeExternalUrl('file:///etc/passwd'), undefined);
  });

  test('validateProxyTarget strictly enforces HTTPS + allowlisted Nothing/Firebase hosts', () => {
    assert.equal(
      validateProxyTarget('https://essential-space.nothingtech.link/storage/card/v1/list').ok,
      true
    );
    assert.equal(
      validateProxyTarget('https://firebasestorage.googleapis.com/v0/b/test/o').ok,
      true
    );
    assert.equal(
      validateProxyTarget('http://essential-space.nothingtech.link/storage/card/v1/list').ok,
      false
    );
    assert.equal(validateProxyTarget('https://evil.attacker.com/steal').ok, false);
    assert.equal(
      validateProxyTarget('https://user:pass@essential-space.nothingtech.link/test').ok,
      false
    );
    assert.equal(
      validateProxyTarget('https://essential-space.nothingtech.link:8443/test').ok,
      false
    );
  });

  test('validateExternalPreviewUrl blocks localhost, private LAN, metadata IPv4, integer IPs & IPv6 ULA/loopback', () => {
    assert.equal(validateExternalPreviewUrl('https://nothing.tech').ok, true);
    assert.equal(validateExternalPreviewUrl('http://localhost:3000').ok, false);
    assert.equal(validateExternalPreviewUrl('http://127.0.0.1/admin').ok, false);
    assert.equal(validateExternalPreviewUrl('http://169.254.169.254/latest/meta-data').ok, false);
    assert.equal(validateExternalPreviewUrl('http://10.0.0.5/internal').ok, false);
    assert.equal(validateExternalPreviewUrl('http://192.168.1.1').ok, false);
    assert.equal(validateExternalPreviewUrl('http://172.16.0.1').ok, false);
    assert.equal(validateExternalPreviewUrl('http://2130706433').ok, false);
    assert.equal(validateExternalPreviewUrl('http://[::1]/secret').ok, false);
    assert.equal(validateExternalPreviewUrl('http://[::ffff:127.0.0.1]/').ok, false);
    assert.equal(validateExternalPreviewUrl('http://router.local/').ok, false);
    assert.equal(validateExternalPreviewUrl('file:///etc/passwd').ok, false);
    assert.equal(validateExternalPreviewUrl('javascript:alert(1)').ok, false);
  });

  test('verifySameOrigin rejects cross-site origins and mismatched sec-fetch-site', () => {
    const sameReq = new Request('https://app.example.com/api/proxy', {
      method: 'POST',
      headers: {
        host: 'app.example.com',
        origin: 'https://app.example.com',
        'sec-fetch-site': 'same-origin',
      },
    });
    assert.equal(verifySameOrigin(sameReq), true);

    const crossSiteReq = new Request('https://app.example.com/api/proxy', {
      method: 'POST',
      headers: {
        host: 'app.example.com',
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site',
      },
    });
    assert.equal(verifySameOrigin(crossSiteReq), false);
  });

  test('redactSensitiveTokens scrubs JWTs and Bearer secrets from logs', () => {
    const raw =
      'Auth failed with Bearer eyJhbGciOiJIUzI1NiJ9.eyJ1dWlkIjoiMTIzIn0.sig123 for user';
    const cleaned = redactSensitiveTokens(raw);
    assert.equal(cleaned.includes('eyJhbGciOi'), false);
    assert.equal(cleaned.includes('[REDACTED]'), true);
  });

  test('checkRateLimit enforces sliding window limits and resets after expiry', () => {
    const key = `test-rl-${Date.now()}`;
    const base = 1_000_000;
    assert.equal(checkRateLimit(key, 2, 10_000, base).allowed, true);
    assert.equal(checkRateLimit(key, 2, 10_000, base + 1000).allowed, true);
    const blocked = checkRateLimit(key, 2, 10_000, base + 2000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 8);
    assert.equal(checkRateLimit(key, 2, 10_000, base + 10_001).allowed, true);
  });
});
