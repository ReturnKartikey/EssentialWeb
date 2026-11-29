import { NextRequest, NextResponse } from 'next/server';
import { deleteSession, getSession } from '@/lib/session';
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

  return NextResponse.json({ success: true });
}
