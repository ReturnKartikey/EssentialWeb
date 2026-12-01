import type { Env } from './types';

function getAllowedOrigins(req: Request, env: Env): Set<string> {
  const allowed = new Set<string>([new URL(req.url).origin]);
  if (env.ALLOWED_ORIGIN) {
    for (const raw of env.ALLOWED_ORIGIN.split(',')) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      try {
        allowed.add(new URL(trimmed).origin);
      } catch {
        // ignore malformed origin entry
      }
    }
  }
  return allowed;
}

export function getWorkerCorsHeaders(
  req: Request,
  env: Env,
  methods = 'GET, POST, OPTIONS',
  allowHeaders = 'Authorization, Content-Type, Accept'
): Record<string, string> {
  const origin = req.headers.get('origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowHeaders,
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };

  if (origin) {
    const allowed = getAllowedOrigins(req, env);
    try {
      const normalized = new URL(origin).origin;
      if (allowed.has(normalized)) {
        headers['Access-Control-Allow-Origin'] = normalized;
      }
    } catch {
      // ignore invalid origin header
    }
  }

  return headers;
}

export function verifyWorkerOrigin(req: Request, env: Env): boolean {
  const secFetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const allowed = getAllowedOrigins(req, env);
  const origin = req.headers.get('origin');
  if (origin) {
    try {
      return allowed.has(new URL(origin).origin);
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return allowed.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }

  // Block integer/hex/octal single-token IP forms (e.g., 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }

  // IPv4 private / loopback / link-local / CGNAT
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [, a, b] = ipv4.map(Number);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  // IPv6 ULA (fc00::/7), link-local (fe80::/10), mapped IPv4
  if (
    host.includes(':') &&
    (host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('::ffff:'))
  ) {
    return true;
  }

  return false;
}

export function validateExternalPreviewUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Only http/https URLs are permitted' };
    }
    if (!parsed.hostname || isBlockedHostname(parsed.hostname)) {
      return { ok: false, error: 'Blocked private or local host' };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'Invalid target URL' };
  }
}
