import { NextRequest, NextResponse } from 'next/server';
import {
  startNothingEmailLogin,
  verifyNothingEmailOtp,
  resendNothingEmailOtp,
} from '@/lib/nothing-auth';
import { authenticateNothingUser } from '@/lib/nothing-api';
import { createSession, toSafeNothingUser } from '@/lib/session';
import { redactSensitiveTokens, verifySameOrigin } from '@/lib/security';
import { checkRateLimit } from '@/lib/rate-limit';
import type { NothingUser } from '@/types';

export const runtime = 'nodejs';

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'local';
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { success: false, error: 'Cross-site request rejected' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON request body' },
      { status: 400 }
    );
  }

  try {
    const action = typeof body.action === 'string' ? body.action : undefined;

    // 1. Isolated Demo Mode (no Nothing Cloud requests, strictly local dataset)
    if (action === 'demo' || body.demo === true) {
      const demoUser: NothingUser = {
        uuid: 'demo-local-user',
        email: 'kartik@nothing.tech',
        userName: 'Kartik',
        nickName: 'Kartik',
        handle: 'kartik.nothing',
        bio: 'Exploring monochrome hardware semantics and calm ambient spatial notes.',
        deviceLabel: 'Phone (3a) Pro • Primary',
        country: 'IN',
        token: 'DEMO_MODE',
        isDemo: true,
        joinedAt: 'October 2024',
      };
      await createSession(demoUser);
      return NextResponse.json({
        success: true,
        status: 'SUCCESS',
        user: toSafeNothingUser(demoUser),
      });
    }

    // 2. Verify Nothing 2FA / Email OTP code (rate limited per IP + session)
    if (action === 'verify_otp') {
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      if (!sessionId || !code) {
        return NextResponse.json(
          { success: false, error: 'Verification session ID and OTP code are required.' },
          { status: 400 }
        );
      }

      const otpLimit = checkRateLimit(
        `otp:${getClientIp(req)}:${sessionId}`,
        6,
        5 * 60 * 1000
      );
      if (!otpLimit.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: 'Too many verification attempts. Please wait a few minutes and try again.',
          },
          { status: 429, headers: { 'Retry-After': String(otpLimit.retryAfterSeconds) } }
        );
      }

      const user = await verifyNothingEmailOtp(sessionId, code);
      await createSession(user);
      return NextResponse.json({
        success: true,
        status: 'SUCCESS',
        user: toSafeNothingUser(user),
      });
    }

    // 3. Resend OTP code (rate limited)
    if (action === 'resend_otp') {
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      if (!sessionId) {
        return NextResponse.json(
          { success: false, error: 'Verification session ID is required.' },
          { status: 400 }
        );
      }

      const resendLimit = checkRateLimit(
        `resend:${getClientIp(req)}:${sessionId}`,
        5,
        5 * 60 * 1000
      );
      if (!resendLimit.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: 'Too many resend requests. Please wait before requesting another code.',
          },
          { status: 429, headers: { 'Retry-After': String(resendLimit.retryAfterSeconds) } }
        );
      }

      const result = await resendNothingEmailOtp(sessionId);
      return NextResponse.json({
        success: true,
        ...result,
      });
    }

    // Rate-limit credential & token sign-in attempts per IP
    const loginLimit = checkRateLimit(`login:${getClientIp(req)}`, 10, 5 * 60 * 1000);
    if (!loginLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: 'Too many sign-in attempts. Please wait a few minutes before trying again.',
        },
        { status: 429, headers: { 'Retry-After': String(loginLimit.retryAfterSeconds) } }
      );
    }

    // 4. Direct JWT Token + optional Refresh Token handoff
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken.trim() : undefined;
    const email = typeof body.email === 'string' ? body.email.trim() : undefined;
    const password = typeof body.password === 'string' ? body.password : undefined;

    if (token) {
      if (token === 'DEMO_MODE' || token === 'SESSION_COOKIE') {
        return NextResponse.json(
          { success: false, error: 'Invalid access token.' },
          { status: 400 }
        );
      }

      const user = await authenticateNothingUser({ token, refreshToken, email });
      await createSession(user);
      return NextResponse.json({
        success: true,
        status: 'SUCCESS',
        user: toSafeNothingUser(user),
      });
    }

    // 5. Email + Password or Email OTP initiation
    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid email address or access token.' },
        { status: 400 }
      );
    }

    const result = await startNothingEmailLogin(email, password);
    if (result.status === 'SUCCESS') {
      await createSession(result.user);
      return NextResponse.json({
        success: true,
        status: 'SUCCESS',
        user: toSafeNothingUser(result.user),
      });
    }

    return NextResponse.json({
      success: true,
      status: 'OTP_REQUIRED',
      sessionId: result.sessionId,
      maskedEmail: result.maskedEmail,
      cooldownAt: result.cooldownAt,
    });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Authentication failed';
    const safeMsg = redactSensitiveTokens(rawMsg);
    console.error('[Auth Login Error]:', safeMsg);
    const status = /unauthorized|invalid|incorrect|expired|password|otp|token/i.test(safeMsg)
      ? 401
      : 500;
    return NextResponse.json({ success: false, error: safeMsg }, { status });
  }
}
