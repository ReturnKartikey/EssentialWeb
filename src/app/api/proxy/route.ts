import { NextRequest, NextResponse } from 'next/server';
import { getNothingApiKey, md5 } from '@/lib/crypto';
import { refreshNothingAccessTokenDetailed } from '@/lib/nothing-auth';
import {
  COOKIE_NAME,
  getSession,
  isHttpsConnection,
  isJwtExpiredOrExpiring,
  signSessionToken,
} from '@/lib/session';
import {
  isNothingApiHost,
  redactSensitiveTokens,
  validateProxyTarget,
  verifySameOrigin,
} from '@/lib/security';

export const runtime = 'nodejs';

const MAX_PROXY_RESPONSE_BYTES = 50 * 1024 * 1024;
const PROXY_TIMEOUT_MS = 25_000;

async function readBoundedResponseBuffer(res: Response): Promise<ArrayBuffer | null> {
  const declaredLength = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PROXY_RESPONSE_BYTES) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_PROXY_RESPONSE_BYTES) {
    return null;
  }
  return buf;
}

const STRIPPED_REQUEST_HEADERS = new Set([
  'host',
  'cookie',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'origin',
  'referer',
  'authorization',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'set-cookie',
]);

async function handleProxy(req: NextRequest) {
  const method = req.method.toUpperCase();

  // CSRF check for all mutating methods
  if (method !== 'GET' && method !== 'HEAD') {
    if (!verifySameOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Cross-site request rejected' },
        { status: 403 }
      );
    }
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Authentication required' },
      { status: 401, headers: { 'X-Session-Expired': '1' } }
    );
  }

  if (session.isDemo) {
    return NextResponse.json(
      { success: false, error: 'Demo mode runs strictly offline and cannot call Nothing Cloud.' },
      { status: 403 }
    );
  }

  const rawTarget = req.nextUrl.searchParams.get('url');
  const validated = validateProxyTarget(rawTarget);
  if (!validated.ok) {
    return NextResponse.json({ success: false, error: validated.error }, { status: 403 });
  }

  const targetUrl = validated.url;
  const isNothingHost = isNothingApiHost(targetUrl.hostname);

  const forwardHeaders = new Headers();
  req.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIPPED_REQUEST_HEADERS.has(lower) || lower.startsWith('sec-') || lower.startsWith('x-forwarded-')) {
      return;
    }
    forwardHeaders.set(key, value);
  });

  if (isNothingHost) {
    const nothingApiKey = getNothingApiKey();
    if (!nothingApiKey) {
      return NextResponse.json(
        {
          success: false,
          error: 'Server configuration error: NOTHING_API_KEY environment variable is not set.',
        },
        { status: 500 }
      );
    }
    const ts = Date.now().toString();
    forwardHeaders.set('timestamp', ts);
    forwardHeaders.set('auth', md5(nothingApiKey + ts));
    forwardHeaders.set('Authorization', `Bearer ${session.token}`);
  } else {
    // Firebase Storage uploads pass Firebase ID token explicitly in Authorization header
    const incomingAuth = req.headers.get('authorization');
    if (incomingAuth && incomingAuth.startsWith('Firebase ')) {
      forwardHeaders.set('Authorization', incomingAuth);
    }
  }

  let bodyBytes: ArrayBuffer | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    try {
      bodyBytes = await req.arrayBuffer();
    } catch {
      bodyBytes = undefined;
    }
  }

  const executeUpstream = (bearerToken?: string) => {
    const headersForAttempt = new Headers(forwardHeaders);
    if (isNothingHost && bearerToken) {
      headersForAttempt.set('Authorization', `Bearer ${bearerToken}`);
    }
    return fetch(targetUrl.toString(), {
      method,
      headers: headersForAttempt,
      body: bodyBytes && bodyBytes.byteLength > 0 ? bodyBytes : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
  };

  try {
    let activeToken = session.token;
    let activeRefreshToken = session.refreshToken;
    let refreshedSessionJwt: string | null = null;
    let refreshRejected = false;

    if (isNothingHost && activeRefreshToken && isJwtExpiredOrExpiring(activeToken, 120)) {
      const preRefresh = await refreshNothingAccessTokenDetailed(activeRefreshToken);
      if (preRefresh.accessToken) {
        activeToken = preRefresh.accessToken;
        activeRefreshToken = preRefresh.refreshToken || activeRefreshToken;
        refreshedSessionJwt = await signSessionToken({
          ...session,
          token: activeToken,
          refreshToken: activeRefreshToken,
        });
      } else if (preRefresh.invalidGrant) {
        refreshRejected = true;
      }
    }

    let upstreamRes = await executeUpstream(activeToken);
    let responseBuf = await readBoundedResponseBuffer(upstreamRes);
    if (!responseBuf) {
      return NextResponse.json(
        { success: false, error: 'Upstream payload exceeds size limit' },
        { status: 413 }
      );
    }

    // Detect Nothing auth expiry and transparently refresh once using session.refreshToken
    let authExpired = upstreamRes.status === 401;
    const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
    if (!authExpired && isNothingHost && contentType.includes('application/json') && responseBuf.byteLength < 16384) {
      try {
        const text = new TextDecoder().decode(responseBuf);
        const parsed = JSON.parse(text);
        if (parsed?.ret === 401 || parsed?.code === 401) {
          authExpired = true;
        }
      } catch {
        // ignore JSON inspect error
      }
    }

    if (authExpired && isNothingHost && activeRefreshToken && !refreshRejected) {
      const refreshed = await refreshNothingAccessTokenDetailed(activeRefreshToken);
      if (refreshed.accessToken) {
        const updatedSession = {
          ...session,
          token: refreshed.accessToken,
          refreshToken: refreshed.refreshToken || activeRefreshToken,
        };
        refreshedSessionJwt = await signSessionToken(updatedSession);
        upstreamRes = await executeUpstream(refreshed.accessToken);
        const retryBuf = await readBoundedResponseBuffer(upstreamRes);
        if (!retryBuf) {
          return NextResponse.json(
            { success: false, error: 'Upstream payload exceeds size limit' },
            { status: 413 }
          );
        }
        responseBuf = retryBuf;
        authExpired = upstreamRes.status === 401;
      } else if (refreshed.invalidGrant) {
        refreshRejected = true;
      } else {
        // Transient upstream refresh error should not force-logout the user
        authExpired = false;
      }
    }

    const resHeaders = new Headers();
    upstreamRes.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        resHeaders.set(key, value);
      }
    });
    resHeaders.set(
      'Cache-Control',
      !isNothingHost && (method === 'GET' || method === 'HEAD')
        ? 'private, max-age=300'
        : 'no-store'
    );
    if (authExpired && (refreshRejected || !activeRefreshToken)) {
      resHeaders.set('X-Session-Expired', '1');
    }

    const res = new NextResponse(responseBuf, {
      status: upstreamRes.status,
      headers: resHeaders,
    });

    if (refreshedSessionJwt) {
      const isSecure = await isHttpsConnection();
      res.cookies.set(COOKIE_NAME, refreshedSessionJwt, {
        httpOnly: true,
        secure: isSecure,
        expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        sameSite: 'lax',
        path: '/',
      });
    }

    return res;
  } catch (err: unknown) {
    const safeMsg = redactSensitiveTokens(err instanceof Error ? err.message : 'Proxy request failed');
    console.error('[Proxy Error]:', safeMsg);
    return NextResponse.json(
      { success: false, error: 'Upstream Nothing Cloud request failed' },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleProxy(req);
}
export async function POST(req: NextRequest) {
  return handleProxy(req);
}
export async function PUT(req: NextRequest) {
  return handleProxy(req);
}
export async function PATCH(req: NextRequest) {
  return handleProxy(req);
}
export async function DELETE(req: NextRequest) {
  return handleProxy(req);
}
