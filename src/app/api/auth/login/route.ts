import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthflowSessionSnapshot,
  restoreAuthflowSession,
  startNothingEmailLogin,
  verifyNothingEmailOtp,
  resendNothingEmailOtp,
  type AuthflowSession,
} from '@/lib/nothing-auth';
import { authenticateNothingUser } from '@/lib/nothing-api';
import {
  createSession,
  decryptOpaquePayload,
  encryptOpaquePayload,
  isHttpsConnection,
  OTP_FLOW_COOKIE,
  toSafeNothingUser,
} from '@/lib/session';
import { redactSensitiveTokens, verifySameOrigin } from '@/lib/security';
import { checkRateLimit } from '@/lib/rate-limit';
import type { NothingUser } from '@/types';

const DUMMY_EMAIL = 'a@gmail.com';
const DUMMY_PASSWORD = 'a';
const DUMMY_OTP = '111111';
const DUMMY_OTP_SESSION_ID = 'dummy-otp-session';

function isDemoLoginAllowed(): boolean {
  return process.env.ALLOW_DEMO_LOGIN === 'true' || process.env.NODE_ENV !== 'production';
}

function buildLocalDemoUser(): NothingUser {
  return {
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
}

export const runtime = 'nodejs';

function restoreOtpSessionFromCookie(req: NextRequest, sessionId: string) {
  const cookieVal = req.cookies.get(OTP_FLOW_COOKIE)?.value;
  if (!cookieVal) return;
  const restored = decryptOpaquePayload<AuthflowSession>(cookieVal);
  if (restored && restored.id === sessionId) {
    restoreAuthflowSession(restored);
  }
}

async function attachOtpFlowCookie(res: NextResponse, sessionId: string) {
  const snapshot = getAuthflowSessionSnapshot(sessionId);
  if (!snapshot) return;
  const secure = await isHttpsConnection();
  res.cookies.set(OTP_FLOW_COOKIE, encryptOpaquePayload(snapshot), {
    httpOnly: true,
    secure,
    maxAge: 15 * 60,
    sameSite: 'lax',
    path: '/',
  });
}

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'local';
}

async function handleLogin(req: NextRequest): Promise<NextResponse> {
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
    const demoAllowed = isDemoLoginAllowed();

    // 1. Isolated Demo Mode (strictly gated in deployed builds unless ALLOW_DEMO_LOGIN=true)
    if (action === 'demo' || body.demo === true) {
      if (!demoAllowed) {
        return NextResponse.json(
          { success: false, error: 'Demo mode is disabled in this deployment.' },
          { status: 403 }
        );
      }
      const demoUser = buildLocalDemoUser();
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

      if (demoAllowed && sessionId === DUMMY_OTP_SESSION_ID) {
        if (code !== DUMMY_OTP) {
          return NextResponse.json(
            { success: false, error: 'Incorrect verification code. Please check the 6-digit code in your email.' },
            { status: 401 }
          );
        }
        const dummyUser = buildLocalDemoUser();
        await createSession(dummyUser);
        return NextResponse.json({
          success: true,
          status: 'SUCCESS',
          user: toSafeNothingUser(dummyUser),
        });
      }

      restoreOtpSessionFromCookie(req, sessionId);
      const user = await verifyNothingEmailOtp(sessionId, code);
      await createSession(user);
      const res = NextResponse.json({
        success: true,
        status: 'SUCCESS',
        user: toSafeNothingUser(user),
      });
      res.cookies.delete(OTP_FLOW_COOKIE);
      return res;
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

      if (demoAllowed && sessionId === DUMMY_OTP_SESSION_ID) {
        return NextResponse.json({
          success: true,
          cooldownAt: Date.now() + 60000,
        });
      }

      restoreOtpSessionFromCookie(req, sessionId);
      const result = await resendNothingEmailOtp(sessionId);
      const res = NextResponse.json({
        success: true,
        ...result,
      });
      await attachOtpFlowCookie(res, sessionId);
      return res;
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

    if (demoAllowed && email.toLowerCase() === DUMMY_EMAIL) {
      if ((password ?? '') !== DUMMY_PASSWORD) {
        return NextResponse.json(
          { success: false, error: 'Incorrect password for Nothing Account.' },
          { status: 401 }
        );
      }
      return NextResponse.json({
        success: true,
        status: 'OTP_REQUIRED',
        sessionId: DUMMY_OTP_SESSION_ID,
        maskedEmail: DUMMY_EMAIL,
        cooldownAt: Date.now() + 60000,
      });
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

    const otpRes = NextResponse.json({
      success: true,
      status: 'OTP_REQUIRED',
      sessionId: result.sessionId,
      maskedEmail: result.maskedEmail,
      cooldownAt: result.cooldownAt,
    });
    await attachOtpFlowCookie(otpRes, result.sessionId);
    return otpRes;
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Authentication failed';
    const safeMsg = redactSensitiveTokens(rawMsg);
    console.error('[Auth Login Error]:', safeMsg);
    const status = /unauthorized|invalid|incorrect|expired|password|otp|token/i.test(safeMsg)
      ? 401
      : 500;
    const clientError =
      status === 500
        ? 'Authentication service temporarily unavailable. Please try again.'
        : safeMsg;
    return NextResponse.json({ success: false, error: clientError }, { status });
  }
}

export async function POST(req: NextRequest) {
  const res = await handleLogin(req);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
