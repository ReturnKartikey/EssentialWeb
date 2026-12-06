'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

type LoginMode = 'email' | 'token';

function LoginBackdrop() {
  const waveformHeights = [10, 18, 12, 22, 15, 24, 14, 19, 11, 20, 13, 17, 9, 14];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
    >
      {/* Drifting monochrome Essential Space card silhouettes */}
      <div className="absolute inset-0 blur-[3.5px] opacity-85 sm:blur-[4px]">
        {/* Top-Left: Voice Recording Card */}
        <div className="animate-float-slow-a absolute -left-6 top-[8%] w-[240px] rounded-[24px] border border-white/[0.14] bg-[#1c1c20] p-4 sm:left-[6%] sm:top-[11%] sm:w-[270px]">
          <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#0b0b0c] px-2.5 py-2">
            <span className="h-6 w-6 shrink-0 rounded-full bg-white/90" />
            <div className="flex flex-1 items-center justify-between gap-1">
              {waveformHeights.map((h, idx) => (
                <span
                  key={idx}
                  className={`w-[2px] rounded-full ${
                    idx === 5
                      ? 'bg-accent-red'
                      : idx < 5
                        ? 'bg-white/90'
                        : 'bg-white/35'
                  }`}
                  style={{ height: `${h}px` }}
                />
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-3 w-3/4 rounded-full bg-white/25" />
            <div className="h-2.5 w-full rounded-full bg-white/15" />
            <div className="h-2.5 w-2/3 rounded-full bg-white/15" />
          </div>
        </div>

        {/* Top-Right: Tasks & Reminders Card */}
        <div className="animate-float-slow-b absolute -right-8 top-[10%] w-[230px] rounded-[24px] border border-white/[0.14] bg-[#1c1c20] p-4 sm:right-[7%] sm:top-[13%] sm:w-[265px]">
          <div className="mb-3 flex items-center justify-between">
            <span className="h-2 w-16 rounded-full bg-white/30" />
            <span className="h-2 w-2 rounded-full bg-accent-red" />
          </div>
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <span className="h-4 w-4 rounded-[5px] bg-white/85" />
              <span className="h-2.5 w-36 rounded-full bg-white/25" />
            </div>
            <div className="flex items-center gap-2.5">
              <span className="h-4 w-4 rounded-[5px] border border-white/35" />
              <span className="h-2.5 w-44 rounded-full bg-white/20" />
            </div>
            <div className="flex items-center gap-2.5">
              <span className="h-4 w-4 rounded-[5px] border border-white/35" />
              <span className="h-2.5 w-28 rounded-full bg-white/20" />
            </div>
          </div>
          <div className="mt-4 flex gap-1.5">
            <span className="h-5 w-14 rounded-full bg-white/[0.12]" />
            <span className="h-5 w-12 rounded-full bg-white/[0.12]" />
          </div>
        </div>

        {/* Bottom-Left: Screenshot / Editorial Capture Card */}
        <div
          className="animate-float-slow-c absolute -left-6 bottom-[8%] hidden w-[250px] rounded-[24px] border border-white/[0.14] bg-[#1c1c20] p-4 sm:left-[9%] sm:bottom-[10%] sm:block sm:w-[275px]"
          style={{ animationDelay: '-4s' }}
        >
          <div className="mb-3 h-24 w-full rounded-[16px] border border-white/[0.08] bg-gradient-to-br from-white/[0.14] via-white/[0.05] to-transparent" />
          <div className="space-y-2">
            <div className="h-3.5 w-4/5 rounded-full bg-white/25" />
            <div className="h-2.5 w-full rounded-full bg-white/15" />
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="h-4 w-16 rounded-full bg-white/[0.12]" />
            <span className="h-2 w-10 rounded-full bg-white/20" />
          </div>
        </div>

        {/* Bottom-Right: Upcoming Event & Note Card */}
        <div
          className="animate-float-slow-a absolute -right-6 bottom-[10%] w-[235px] rounded-[24px] border border-white/[0.14] bg-[#1c1c20] p-4 sm:right-[9%] sm:bottom-[12%] sm:w-[260px]"
          style={{ animationDelay: '-6s' }}
        >
          <div className="mb-3 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-accent-red" />
            <span className="h-2 w-20 rounded-full bg-white/30" />
          </div>
          <div className="space-y-2">
            <div className="h-3.5 w-2/3 rounded-full bg-white/30" />
            <div className="h-2.5 w-full rounded-full bg-white/15" />
            <div className="h-2.5 w-5/6 rounded-full bg-white/15" />
          </div>
          <div className="mt-4 flex gap-2">
            <span className="h-5 w-16 rounded-full bg-white/[0.12]" />
            <span className="h-5 w-14 rounded-full bg-white/[0.12]" />
          </div>
        </div>

        {/* Far-Mid Flank Accents on Large Desktop */}
        <div
          className="animate-float-slow-c absolute left-[18%] top-[50%] hidden h-[110px] w-[195px] rounded-[22px] border border-white/[0.1] bg-[#19191d] p-3.5 xl:block"
          style={{ animationDelay: '-9s' }}
        >
          <div className="mb-2 h-2 w-12 rounded-full bg-white/25" />
          <div className="space-y-2">
            <div className="h-2.5 w-full rounded-full bg-white/20" />
            <div className="h-2.5 w-3/4 rounded-full bg-white/15" />
          </div>
        </div>
        <div
          className="animate-float-slow-b absolute right-[17%] top-[47%] hidden h-[110px] w-[195px] rounded-[22px] border border-white/[0.1] bg-[#19191d] p-3.5 xl:block"
          style={{ animationDelay: '-3s' }}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="h-2 w-14 rounded-full bg-white/25" />
            <span className="h-1.5 w-1.5 rounded-full bg-accent-red" />
          </div>
          <div className="space-y-2">
            <div className="h-2.5 w-5/6 rounded-full bg-white/20" />
            <div className="h-2.5 w-2/3 rounded-full bg-white/15" />
          </div>
        </div>
      </div>

      {/* Dark frosted glass vignette keeping center OLED-crisp behind inputs */}
      <div
        className="absolute inset-0 backdrop-blur-[1.5px]"
        style={{
          background:
            'radial-gradient(ellipse 52% 48% at 50% 50%, rgba(0, 0, 0, 0.84) 0%, rgba(0, 0, 0, 0.36) 54%, rgba(0, 0, 0, 0.78) 100%)',
        }}
      />
    </div>
  );
}

function DotMatrixEssentialLogo() {
  return (
    <img
      src="/logo.png"
      alt="Essential Space Logo"
      width={88}
      height={88}
      className="mb-5 h-[88px] w-[88px] rounded-2xl object-contain"
    />
  );
}

function InlineSpinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <path
        className="opacity-90"
        d="M12 3a9 9 0 0 1 9 9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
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

function LoginFormContent({ allowAltAuth }: { allowAltAuth: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incomingToken = searchParams.get('token');
  const incomingRefresh = searchParams.get('refresh');

  const [mode, setMode] = useState<LoginMode>(() =>
    allowAltAuth && incomingToken ? 'token' : 'email'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [token, setToken] = useState(() => incomingToken ?? '');
  const [refreshToken, setRefreshToken] = useState(() => incomingRefresh ?? '');

  const [otpSessionId, setOtpSessionId] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isExpiredRedirect = searchParams.get('expired') === '1';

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

  const submitOtpCode = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!otpSessionId || loading || code.length < 4) return;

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

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSessionId) return;
    const code = otpDigits.join('').trim();
    if (code.length < 4) {
      setError('Enter the full verification code.');
      return;
    }
    await submitOtpCode(code);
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
      if (next.every(Boolean)) {
        void submitOtpCode(next.join(''));
      }
      return;
    }

    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (clean && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
    if (clean && next.every(Boolean)) {
      void submitOtpCode(next.join(''));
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
      <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-canvas px-4 py-12">
        <LoginBackdrop />
        <div className="relative z-10 mb-8 flex flex-col items-center text-center">
          <DotMatrixEssentialLogo />
        </div>

        <div className="animate-essential-in relative z-10 w-full max-w-[480px] rounded-[28px] bg-surface-card p-space-lg sm:p-space-xl">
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
              className="essential-focus hover-fade inline-flex h-[48px] w-full items-center justify-center gap-2 rounded-full bg-text-primary font-label-btn text-label-btn text-surface-container-lowest transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:translate-y-[0.5px] active:scale-[0.98] disabled:opacity-40"
            >
              {loading && <InlineSpinner />}
              <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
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
              className="essential-focus hover-ink-primary font-body-sm text-body-sm text-text-secondary transition-colors duration-150 disabled:opacity-40"
            >
              Resend code
            </button>
            <button
              type="button"
              onClick={() => {
                setOtpSessionId(null);
                setError(null);
              }}
              className="essential-focus hover-ink-primary font-body-sm text-body-sm text-text-tertiary transition-colors duration-150"
            >
              ← Back to sign in
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-canvas px-6">
      <LoginBackdrop />
      <div className="animate-essential-in relative z-10 mx-auto flex w-full max-w-[400px] flex-col items-center">
        <div className="mb-10 flex flex-col items-center">
          <DotMatrixEssentialLogo />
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

        {!allowAltAuth || mode === 'email' ? (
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
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="essential-focus h-[52px] w-full rounded-full bg-surface-card px-6 font-body-md text-base text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:bg-surface-subtle sm:text-body-md"
              />
            </div>

            <div className="w-full space-y-2">
              <div className="relative flex w-full items-center">
                <label htmlFor="login-password" className="sr-only">
                  Password
                </label>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  spellCheck={false}
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="essential-focus h-[52px] w-full rounded-full bg-surface-card pl-6 pr-14 font-body-md text-base text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:bg-surface-subtle sm:text-body-md"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="essential-focus hover-ink-primary absolute right-4 flex h-8 w-8 items-center justify-center rounded-full text-text-tertiary transition-[color,transform] duration-150 active:scale-[0.94]"
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
              <div className="flex justify-end px-3">
                <a
                  href="https://account.nothing.tech"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="essential-focus hover-ink-primary font-body-sm text-xs text-text-tertiary transition-colors duration-150"
                >
                  Forgot password?
                </a>
              </div>
            </div>

            <div className="flex w-full flex-col items-center gap-6 pt-4">
              <button
                type="submit"
                disabled={loading}
                className="essential-focus hover-fade inline-flex h-[48px] w-full items-center justify-center gap-2 rounded-full bg-text-primary font-label-btn text-label-btn text-surface-container-lowest transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:translate-y-[0.5px] active:scale-[0.98] disabled:opacity-50"
              >
                {loading && <InlineSpinner />}
                <span>{loading ? 'Signing in...' : 'Sign in'}</span>
              </button>

              {allowAltAuth && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoMode()}
                    className="essential-focus hover-ink-primary font-body-sm text-body-sm text-text-secondary transition-colors duration-150 disabled:opacity-50"
                  >
                    Try demo mode
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('token');
                      setError(null);
                    }}
                    className="essential-focus hover-ink-secondary font-meta-mono text-badge-mono text-text-tertiary transition-colors duration-150"
                  >
                    Use Access Token instead
                  </button>
                </>
              )}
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
                className="essential-focus hover-fade inline-flex h-[48px] w-full items-center justify-center gap-2 rounded-full bg-text-primary font-label-btn text-label-btn text-surface-container-lowest transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:translate-y-[0.5px] active:scale-[0.98] disabled:opacity-50"
              >
                {loading && <InlineSpinner />}
                <span>{loading ? 'Verifying Token...' : 'Connect with Token'}</span>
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
                className="essential-focus hover-ink-primary font-body-sm text-body-sm text-text-secondary transition-colors duration-150"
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

export function LoginClient({ allowAltAuth = false }: { allowAltAuth?: boolean }) {
  return (
    <React.Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-canvas font-body-md text-body-md text-text-secondary">
          Loading authentication...
        </main>
      }
    >
      <LoginFormContent allowAltAuth={allowAltAuth} />
    </React.Suspense>
  );
}
