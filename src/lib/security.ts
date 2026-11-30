/**
 * Security utilities for URL validation, SSRF mitigation, CSRF origin checks,
 * and safe handling of untrusted external metadata.
 */

export const NOTHING_API_HOSTS = new Set([
  'essential-space.nothingtech.link',
  'account-c2-api.nothingtech.link',
]);

export const ALLOWED_PROXY_HOSTS = new Set([
  'essential-space.nothingtech.link',
  'account-c2-api.nothingtech.link',
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'essential-space-gcs-europe-west3.storage.googleapis.com',
  'identitytoolkit.googleapis.com',
]);

export function isNothingApiHost(hostname: string): boolean {
  return NOTHING_API_HOSTS.has(hostname.toLowerCase());
}

/**
 * Validates that a user-facing or card-supplied URL uses strictly http: or https:.
 * Rejects javascript:, data:, vbscript:, file:, etc. to prevent XSS via href/src.
 */
export function isSafeHttpUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Normalizes a URL for safe anchor rendering. Returns undefined if unsafe.
 */
export function getSafeExternalUrl(rawUrl: string | null | undefined): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`;
  if (!isSafeHttpUrl(candidate)) return undefined;
  return candidate;
}

/**
 * Validates a target URL for the Nothing Cloud / Firebase proxy.
 * Restricts strictly to HTTPS and the explicit host allowlist without embedded credentials.
 */
export function validateProxyTarget(
  rawUrl: string | null | undefined
): { ok: true; url: URL } | { ok: false; error: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, error: 'Missing target URL' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Invalid target URL' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTPS targets are permitted' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded credentials are not permitted' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { ok: false, error: 'Non-standard ports are not permitted' };
  }

  if (!ALLOWED_PROXY_HOSTS.has(parsed.hostname.toLowerCase())) {
    return { ok: false, error: `Forbidden host: ${parsed.hostname}` };
  }

  return { ok: true, url: parsed };
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map(p => Number(p));
  if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;

  const [a, b] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.arpa')
  ) {
    return true;
  }

  // IPv4 literal check
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) {
    return isPrivateIpv4(lower);
  }

  // Integer / hex IPv4 bypasses (e.g. 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(lower)) {
    return true;
  }

  // IPv6 loopback, unspecified, ULA, link-local, NAT64, or IPv4-mapped (canonicalized hex or dotted)
  if (lower.includes(':')) {
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7
    if (/^fe[89ab][0-9a-f]?:/i.test(lower)) return true; // fe80::/10 link-local
    if (lower.startsWith('64:ff9b:')) return true; // NAT64
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (isPrivateIpv4(mapped)) return true;
      const hexPair = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
      if (hexPair) {
        const hi = parseInt(hexPair[1], 16);
        const lo = parseInt(hexPair[2], 16);
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        if (isPrivateIpv4(ipv4)) return true;
      }
    }
  }

  return false;
}

/**
 * Validates external URLs fetched server-side for OpenGraph link previews (SSRF protection).
 */
export function validateExternalPreviewUrl(
  rawUrl: string | null | undefined
): { ok: true; url: URL } | { ok: false; error: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, error: 'Missing target URL' };
  }

  const trimmed = rawUrl.trim();
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const normalized = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { ok: false, error: 'Invalid URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP/HTTPS URLs are supported' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Credentials in URL are not allowed' };
  }

  if (!parsed.hostname || isPrivateOrLocalHostname(parsed.hostname)) {
    return { ok: false, error: 'Private or local network hosts are blocked' };
  }

  return { ok: true, url: parsed };
}

/**
 * Verifies same-origin for browser state-changing requests (CSRF protection).
 * Allows requests without Origin/Referer only when Fetch Metadata isn't cross-site.
 */
export function verifySameOrigin(req: Request): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (host && originHost !== host) return false;
    } catch {
      return false;
    }
  } else if (referer) {
    try {
      const refererHost = new URL(referer).host;
      if (host && refererHost !== host) return false;
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Redacts potential Bearer tokens or JWTs from error strings before logging or displaying.
 */
export function redactSensitiveTokens(text: string): string {
  if (!text) return '';
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]*/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]*/g, '[JWT_REDACTED]');
}
