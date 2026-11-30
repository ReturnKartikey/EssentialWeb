'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

type LoginMode = 'email' | 'token';

function DotMatrixEssentialLogo() {
  return (
    <svg
      aria-label="Essential Space Logo"
      className="mb-6 text-text-primary"
      fill="none"
      height="48"
      viewBox="0 0 48 48"
      width="48"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="12" cy="12" fill="currentColor" r="2.2" />
      <circle cx="20" cy="12" fill="currentColor" r="2.2" />
      <circle cx="28" cy="12" fill="currentColor" r="2.2" />
      <circle cx="36" cy="12" fill="currentColor" r="2.2" />
      <circle cx="12" cy="20" fill="currentColor" r="2.2" />
      <circle cx="12" cy="28" fill="currentColor" r="2.2" />
      <circle cx="20" cy="24" fill="currentColor" r="2.2" />
      <circle cx="28" cy="24" fill="currentColor" r="2.2" />
      <circle cx="12" cy="36" fill="currentColor" r="2.2" />
      <circle cx="20" cy="36" fill="currentColor" r="2.2" />
      <circle cx="28" cy="36" fill="currentColor" r="2.2" />
      <circle cx="36" cy="36" fill="currentColor" r="2.2" />
      <circle cx="36" cy="24" fill="currentColor" opacity="0.35" r="2.2" />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<LoginMode>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [token, setToken] = useState('');
  const [refreshToken, setRefreshToken] = useState('');

  const [otpSessionId, setOtpSessionId] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isExpiredRedirect = searchParams.get('expired') === '1';

  useEffect(() => {
    const incomingToken = searchParams.get('token');
    const incomingRefresh = searchParams.get('refresh');
    if (incomingToken) {
      setMode('token');
      setToken(incomingToken);
      if (incomingRefresh) setRefreshToken(incomingRefresh);
    }
  }, [searchParams]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter the email address associated with your Nothing account.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          email: trimmedEmail,
          password: password || undefined,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setError(json.error || 'Could not authenticate with Nothing Cloud.');
        setLoading(false);
        return;
      }

      if (json.status === 'OTP_REQUIRED') {
        setOtpSessionId(json.sessionId);
        setMaskedEmail(json.maskedEmail || trimmedEmail);
        setOtpDigits(['', '', '', '', '', '']);
        const secs = json.cooldownAt
          ? Math.max(30, Math.ceil((json.cooldownAt - Date.now()) / 1000))
          : 45;
        setResendCooldown(secs);
        setLoading(false);
        window.setTimeout(() => otpInputRefs.current[0]?.focus(), 50);
        return;
      }

      router.replace('/');
    } catch {
      setError('Network error reaching Essential Space authentication service.');
      setLoading(false);
    }
  };

  const handleTokenSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      setError('Paste a valid Nothing Cloud access token.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          token: trimmedToken,
          refreshToken: refreshToken.trim() || undefined,
          email: email.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || 'Token rejected by Nothing Cloud.');
        setLoading(false);
        return;
      }
      router.replace('/');
    } catch {
      setError('Network error verifying Nothing Cloud token.');
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSessionId) return;
    const code = otpDigits.join('').trim();
    if (code.length < 4) {
      setError('Enter the full verification code.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'verify_otp',
          sessionId: otpSessionId,
          code,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || 'Invalid or expired verification code.');
        setLoading(false);
        return;
      }
      router.replace('/');
    } catch {
      setError('Verification failed due to a network error.');
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpSessionId || resendCooldown > 0) return;
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'resend_otp',
          sessionId: otpSessionId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || 'Unable to resend code right now.');
        return;
      }
      setResendCooldown(45);
    } catch {
      setError('Could not resend code.');
    }
  };

  const handleDemoMode = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'demo' }),
      });
      if (!res.ok) {
        setError('Could not initialize demo session.');
        setLoading(false);
        return;
      }
      router.replace('/');
    } catch {
      setError('Unable to enter demo mode.');
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const clean = value.replace(/[^0-9a-zA-Z]/g, '');
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      chars.forEach((ch, idx) => {
        next[idx] = ch;
      });
      setOtpDigits(next);
      otpInputRefs.current[Math.min(chars.length, 5)]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (clean && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const formatCountdown = (secs: number) => {
    const mm = Math.floor(secs / 60)
      .toString()
      .padStart(2, '0');
    const ss = (secs % 60).toString().padStart(2, '0');
    return `${mm}:${ss}`;
  };

  if (otpSessionId) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
        <div className="mb-8 flex flex-col items-center text-center">
          <DotMatrixEssentialLogo />
          <div className="font-section-label text-section-label uppercase tracking-[0.28em] text-text-secondary">
            ESSENTIAL
          </div>
        </div>

        <div className="animate-essential-in w-full max-w-[480px] rounded-[28px] bg-surface-card p-space-lg sm:p-space-xl">
          <div className="mb-8 text-center">
            <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-text-primary">
              Verify identity
            </h1>
            <p className="mt-2 font-body-sm text-body-sm text-text-secondary">
              Sent a 6-digit code to <span className="text-text-primary">{maskedEmail}</span>
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-[16px] bg-error-container px-4 py-3 font-body-sm text-body-sm text-on-error-container"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleOtpSubmit} className="space-y-6">
            <div
              className="grid grid-cols-6 gap-2 sm:gap-3"
              role="group"
              aria-label="One-time password digits"
            >
              {otpDigits.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    otpInputRefs.current[i] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={i === 0 ? 'one-time-code' : 'off'}
                  spellCheck={false}
                  maxLength={6}
                  aria-label={`Verification digit ${i + 1}`}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  className="essential-focus h-14 w-full rounded-[16px] bg-surface-subtle text-center font-meta-mono text-xl font-medium text-text-primary tabular-nums sm:h-16 sm:text-2xl"
                />
              ))}
            </div>

            <button
              type="submit"
              disabled={loading || otpDigits.join('').length < 4}
              className="essential-focus h-[48px] w-full rounded-full bg-text-primary font-label-btn text-label-btn text-surface-container-lowest transition-all active:scale-[0.99] disabled:opacity-40"
            >
              {loading ? 'Verifying...' : 'Verify & Continue'}
            </button>
          </form>

          <div className="mt-6 flex flex-col items-center gap-3 text-center">
            <p className="font-meta-mono text-meta-mono text-text-tertiary tabular-nums">
              {resendCooldown > 0
                ? `Resend code in ${formatCountdown(resendCooldown)}`
                : "Didn't receive a code?"}
            </p>
            <button
              type="button"
              onClick={() => void handleResendOtp()}
              disabled={resendCooldown > 0}
              className="essential-focus font-body-sm text-body-sm text-text-secondary hover:text-text-primary disabled:opacity-40"
            >
              Resend code
            </button>
            <button
              type="button"
              onClick={() => {
                setOtpSessionId(null);
                setError(null);
              }}
              className="essential-focus font-body-sm text-body-sm text-text-tertiary hover:text-text-primary"
            >
              ← Back to sign in
            </button>
          </div>
        </div>

        <p className="mt-8 font-meta-mono text-badge-mono tracking-[0.22em] text-text-tertiary">
          SECURED BY NOTHING OS 2FA
        </p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-canvas px-6">
      <div className="mx-auto flex w-full max-w-[400px] flex-col items-center">
        {/* Stitch login/code.html header */}
        <div className="mb-12 flex flex-col items-center">
          <DotMatrixEssentialLogo />
          <div className="mb-3 font-section-label text-section-label uppercase tracking-[0.28em] text-text-primary">
            ESSENTIAL
          </div>
          <p className="text-center font-body-md text-body-md text-text-secondary">
            Sign in to Essential Space Web
          </p>
        </div>

        {isExpiredRedirect && !error && (
          <div
            role="status"
            className="mb-4 w-full rounded-[16px] bg-error-container px-4 py-3 font-body-sm text-body-sm text-on-error-container"
          >
            Your session expired. Please sign in again.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 w-full rounded-[16px] bg-error-container px-4 py-3 font-body-sm text-body-sm text-on-error-container"
          >
            {error}
          </div>
        )}

        {mode === 'email' ? (
          <form onSubmit={handleEmailSignIn} className="flex w-full flex-col gap-4">
            <div className="w-full">
              <label htmlFor="login-email" className="sr-only">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                spellCheck={false}
                placeholder="name@nothing.tech"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="essential-focus h-[52px] w-full rounded-full bg-surface-card px-6 font-body-md text-base text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:bg-surface-subtle sm:text-body-md"
              />
            </div>

            <div className="relative flex w-full items-center">
              <label htmlFor="login-password" className="sr-only">
                Password
              </label>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                spellCheck={false}
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="essential-focus h-[52px] w-full rounded-full bg-surface-card pl-6 pr-14 font-body-md text-base text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:bg-surface-subtle sm:text-body-md"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label="Toggle password visibility"
                className="essential-focus absolute right-4 flex h-8 w-8 items-center justify-center rounded-full text-text-tertiary transition-colors hover:text-text-primary"
              >
                <EyeIcon visible={showPassword} />
              </button>
            </div>

            <div className="flex w-full flex-col items-center gap-6 pt-4">
              <button
                type="submit"
                disabled={loading}
                className="essential-focus h-[48px] w-full rounded-full bg-text-primary font-label-btn text-label-btn text-surface-container-lowest transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
              >
                {loading ? 'Signing in...' : 'Sign in'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleDemoMode()}
                className="essential-focus font-body-sm text-body-sm text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
              >
                Try demo mode
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('token');
                  setError(null);
                }}
                className="essential-focus font-meta-mono text-badge-mono text-text-tertiary transition-colors hover:text-text-secondary"
              >
                Use Access Token instead
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleTokenSignIn} className="flex w-full flex-col gap-4">
            <div className="w-full">
              <label htmlFor="login-jwt" className="sr-only">
                Nothing JWT Token
              </label>
              <input
                id="login-jwt"
                type="password"
                required
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste Nothing JWT Token..."
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="essential-focus h-[52px] w-full rounded-full bg-surface-card px-6 font-meta-mono text-base text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:bg-surface-subtle sm:text-meta-mono"
              />
            </div>

            <div className="w-full">
              <label htmlFor="login-refresh" className="sr-only">
                Refresh Token (optional)
              </label>
              <input
                id="login-refresh"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Optional Refresh Token"
                value={refreshToken}
                onChange={(e) => setRefreshToken(e.target.value)}
                className="essential-focus h-[52px] w-full rounded-full bg-surface-card px-6 font-meta-mono text-base text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:bg-surface-subtle sm:text-meta-mono"
              />
            </div>

            <div className="flex w-full flex-col items-center gap-5 pt-4">
              <button
                type="submit"
                disabled={loading}
                className="essential-focus h-[48px] w-full rounded-full bg-text-primary font-label-btn text-label-btn text-surface-container-lowest transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
              >
                {loading ? 'Verifying Token...' : 'Connect with Token'}
              </button>

              <p className="text-center font-body-sm text-body-sm text-text-tertiary">
                Helper script:{' '}
                <Link href="/nothing-sync.user.js" className="text-text-secondary underline">
                  nothing-sync.user.js
                </Link>
              </p>

              <button
                type="button"
                onClick={() => {
                  setMode('email');
                  setError(null);
                }}
                className="essential-focus font-body-sm text-body-sm text-text-secondary transition-colors hover:text-text-primary"
              >
                ← Back to email sign in
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-canvas font-body-md text-body-md text-text-secondary">
          Loading authentication...
        </main>
      }
    >
      <LoginFormContent />
    </React.Suspense>
  );
}
