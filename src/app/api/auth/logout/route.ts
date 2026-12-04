import { NextRequest, NextResponse } from 'next/server';
import {
  deleteSession,
  getSession,
  isHttpsConnection,
  OTP_FLOW_COOKIE,
} from '@/lib/session';
import { clearUserStorage } from '@/lib/storage';
import { verifySameOrigin } from '@/lib/security';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-site request rejected' },
      { status: 403 }
    );
  }

  const session = await getSession();
  await deleteSession();

  if (session?.uuid) {
    await clearUserStorage(session.uuid);
  }

  const secure = await isHttpsConnection();
  const res = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set(OTP_FLOW_COOKIE, '', {
    httpOnly: true,
    secure,
    maxAge: 0,
    sameSite: 'lax',
    path: '/',
  });
  return res;
}
