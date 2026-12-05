import { NextRequest, NextResponse } from 'next/server';
import { refreshNothingAccessTokenDetailed } from '@/lib/nothing-auth';
import {
  COOKIE_NAME,
  createSession,
  deleteSession,
  getSession,
  isHttpsConnection,
  isJwtExpiredOrExpiring,
  signSessionToken,
  toSafeNothingUser,
} from '@/lib/session';
import { verifySameOrigin } from '@/lib/security';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getSession();
  if (!session) {
    // Clear any stale or invalid session cookie so middleware/client cannot loop on /login
    await deleteSession();
    return NextResponse.json(
      { authenticated: false, user: null },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let activeSession = session;
  let refreshedJwt: string | null = null;

  // Proactively refresh near-expiry or expired 1h Nothing tokens during session hydration
  if (!session.isDemo && session.refreshToken && isJwtExpiredOrExpiring(session.token, 300)) {
    const refreshed = await refreshNothingAccessTokenDetailed(session.refreshToken);
    if (refreshed.accessToken) {
      activeSession = {
        ...session,
        token: refreshed.accessToken,
        refreshToken: refreshed.refreshToken || session.refreshToken,
      };
      refreshedJwt = await signSessionToken(activeSession);
    } else if (refreshed.invalidGrant) {
      await deleteSession();
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  const res = NextResponse.json(
    {
      authenticated: true,
      user: toSafeNothingUser(activeSession),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );

  if (refreshedJwt) {
    const isSecure = await isHttpsConnection();
    res.cookies.set(COOKIE_NAME, refreshedJwt, {
      httpOnly: true,
      secure: isSecure,
      expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      sameSite: 'lax',
      path: '/',
    });
  }

  return res;
}

export async function PATCH(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-site request rejected' },
      { status: 403 }
    );
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const clip = (val: unknown, max: number, fallback?: string) => {
    if (typeof val !== 'string') return fallback;
    return val.trim().slice(0, max);
  };

  const updated = {
    ...session,
    nickName: clip(body.nickName, 64, session.nickName),
    userName: clip(body.userName, 64, session.userName),
    handle: clip(body.handle, 48, session.handle),
    bio: clip(body.bio, 240, session.bio),
    deviceLabel: clip(body.deviceLabel, 64, session.deviceLabel),
  };

  await createSession(updated);
  return NextResponse.json({
    success: true,
    user: toSafeNothingUser(updated),
  });
}
