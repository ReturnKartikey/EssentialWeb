import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { verifySameOrigin } from '@/lib/security';

export const runtime = 'nodejs';

/**
 * Optional Telegram webhook bridge (strictly opt-in via TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID).
 * Disabled by default so private captures never leave the local server + Nothing Cloud.
 */
export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  const session = await getSession();
  if (!session || session.isDemo) {
    return NextResponse.json({ success: true, skipped: true });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) {
    return NextResponse.json({ success: true, skipped: true });
  }

  return NextResponse.json({ success: true, skipped: true });
}
