import { NextRequest, NextResponse } from 'next/server';
import { refreshNothingAccessTokenDetailed } from '@/lib/nothing-auth';
import { createSession, deleteSession, getSession, toSafeNothingUser } from '@/lib/session';
import { verifySameOrigin } from '@/lib/security';

export const runtime = 'nodejs';

async function handleRefresh(req: NextRequest): Promise<NextResponse> {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-site request rejected' },
      { status: 403 }
    );
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'No active session' },
      { status: 401 }
    );
  }

  if (session.isDemo) {
    return NextResponse.json({
      success: true,
      user: toSafeNothingUser(session),
    });
  }

  if (!session.refreshToken) {
    return NextResponse.json(
      { success: false, error: 'No refresh token is stored for this session.' },
      { status: 401 }
    );
  }

  const refreshed = await refreshNothingAccessTokenDetailed(session.refreshToken);
  if (!refreshed.accessToken) {
    if (refreshed.invalidGrant) {
      await deleteSession();
      return NextResponse.json(
        { success: false, error: 'Session refresh expired. Please sign in again.' },
        { status: 401, headers: { 'X-Session-Expired': '1' } }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Upstream token refresh temporarily unavailable.' },
      { status: 503 }
    );
  }

  const updatedUser = {
    ...session,
    token: refreshed.accessToken,
    refreshToken: refreshed.refreshToken || session.refreshToken,
  };

  await createSession(updatedUser);
  return NextResponse.json({
    success: true,
    user: toSafeNothingUser(updatedUser),
  });
}

export async function POST(req: NextRequest) {
  const res = await handleRefresh(req);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
