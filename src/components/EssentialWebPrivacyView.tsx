'use client';

import React, { useState } from 'react';

interface EssentialWebPrivacyViewProps {
  onBack: () => void;
}

type PrivacyTab = 'all' | 'privacy' | 'cookies' | 'terms' | 'github';

const TABS: Array<{ id: PrivacyTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'cookies', label: 'Cookie Policy' },
  { id: 'terms', label: 'Terms & Conditions' },
  { id: 'github', label: 'GitHub & Security' },
];

const GITHUB_REPO_URL = 'https://github.com/ReturnKartikey/EssentialWeb';

export function EssentialWebPrivacyView({ onBack }: EssentialWebPrivacyViewProps) {
  const [activeTab, setActiveTab] = useState<PrivacyTab>('all');

  const showSection = (tab: Exclude<PrivacyTab, 'all'>) =>
    activeTab === 'all' || activeTab === tab;

  return (
    <section className="mx-auto w-full min-w-0 max-w-[960px] px-4 pb-32 pt-5 sm:px-6 sm:pt-space-lg">
      {/* Top Bar */}
      <div className="mb-space-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to account"
              className="essential-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>
            <h1 className="hidden font-headline-lg text-headline-lg text-text-primary sm:block">
              Essential Web Privacy
            </h1>
          </div>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="essential-focus inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-text-primary px-4 font-label-btn text-xs text-on-primary transition-transform active:scale-[0.97]"
          >
            <span className="material-symbols-outlined text-[16px]">code</span>
            <span>GitHub Repository</span>
            <span className="material-symbols-outlined text-[14px]">open_in_new</span>
          </a>
        </div>

        <h1 className="mt-4 font-headline-lg text-[32px] leading-[38px] text-text-primary sm:hidden">
          Essential Web Privacy
        </h1>
      </div>

      {/* Overview Banner */}
      <div className="mb-space-lg rounded-[24px] bg-surface-card p-4 sm:rounded-[28px] sm:p-7">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-[620px]">
            <p className="font-section-label text-section-label uppercase text-text-secondary">
              LOCAL-FIRST ARCHITECTURE
            </p>
            <p className="mt-2 font-body-md text-body-md text-text-primary">
              Essential Web is an independent, open-source companion for Nothing Essential Space.
              Your notes, images, and voice memos live locally in your browser and sync directly
              with Nothing Cloud only when signed in — with privacy-safe aggregate traffic metrics
              only (when enabled) and zero note tracking or external databases.
            </p>
          </div>

          <div className="shrink-0 rounded-[20px] bg-surface-subtle px-4 py-3 text-left md:text-right">
            <p className="font-meta-mono text-badge-mono uppercase text-text-tertiary">
              LAST UPDATED
            </p>
            <p className="mt-0.5 font-meta-mono text-body-sm text-text-primary tabular-nums">
              Dec 6, 2026
            </p>
          </div>
        </div>

        {/* Quick Trust Highlights */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-surface-subtle pt-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: 'visibility_off',
              title: 'Privacy-Safe Metrics',
              desc: 'Optional aggregate GA4 pageviews; never notes, searches, or tokens.',
            },
            {
              icon: 'storage',
              title: 'Browser IndexedDB',
              desc: 'Notes and offline media stay on your device.',
            },
            {
              icon: 'lock',
              title: 'HttpOnly Session',
              desc: 'Nothing tokens never touch localStorage or IndexedDB.',
            },
            {
              icon: 'open_in_new',
              title: 'Open Source',
              desc: 'Auditable client and proxy code on GitHub.',
            },
          ].map((item) => (
            <div key={item.title} className="rounded-[18px] bg-surface-subtle/60 p-3.5">
              <div className="flex items-center gap-2 text-text-primary">
                <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                <span className="font-label-btn text-xs">{item.title}</span>
              </div>
              <p className="mt-1.5 font-body-sm text-xs leading-relaxed text-text-secondary">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Section Filter Pills */}
      <div
        role="tablist"
        aria-label="Legal and privacy sections"
        className="no-scrollbar -mx-4 mb-space-xl flex items-center gap-space-sm overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`essential-focus shrink-0 rounded-full px-4 py-2 font-label-btn text-xs transition-colors active:scale-[0.98] ${
                active
                  ? 'bg-text-primary text-on-primary'
                  : 'bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="space-y-space-xl">
        {/* PRIVACY POLICY */}
        {showSection('privacy') && (
          <div>
            <h2 className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
              PRIVACY POLICY
            </h2>
            <div className="divide-y divide-surface-subtle overflow-hidden rounded-[24px] bg-surface-card">
              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  1. Data Stored Locally on Your Device
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  Essential Web stores synchronized captures, collections, offline edit queue
                  operations, cached image/audio blobs, and conflict snapshots inside your
                  browser&apos;s IndexedDB (<span className="text-text-primary">Dexie</span>). UI
                  preferences such as recent search keywords, Library filter visibility, polling
                  cadence, and notification reminder toggles are kept in browser{' '}
                  <span className="text-text-primary">localStorage</span>.
                </p>
              </div>

              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  2. Nothing Cloud Synchronization & AI Processing
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  When signed in with a Nothing account, sync and AI requests travel over HTTPS from
                  our same-origin <span className="text-text-primary">/api/proxy</span> route directly
                  to Nothing Cloud endpoints. Essential Web does not operate a separate cloud
                  database or store copies of your notes, photos, or recordings on third-party
                  servers. Upstream Nothing Cloud storage and AI analysis remain governed by
                  Nothing&apos;s Privacy Policy.
                </p>
              </div>

              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  3. Demo Mode Isolation
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  Demo Mode loads sample captures strictly into your local browser storage and sends
                  zero network requests to Nothing Cloud servers.
                </p>
              </div>

              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  4. Full Deletion & Portability
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  You can export your workspace anytime as Markdown or JSON from Settings, or download
                  individual notes as Image, PDF, or Markdown. Clicking{' '}
                  <span className="text-text-primary">Sign out</span> deletes your session cookies,
                  wipes all IndexedDB tables (cards, collections, offline media cache, sync queue),
                  and clears app <span className="text-text-primary">localStorage</span> keys.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* COOKIE POLICY */}
        {showSection('cookies') && (
          <div>
            <h2 className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
              COOKIE POLICY
            </h2>
            <div className="divide-y divide-surface-subtle overflow-hidden rounded-[24px] bg-surface-card">
              <div className="p-space-lg">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-body-md text-body-md font-medium text-text-primary">
                    Essential Auth Cookies (
                    <span className="text-text-secondary">nothing_session</span> &amp;{' '}
                    <span className="text-text-secondary">nothing_otp_flow</span>)
                  </h3>
                  <span className="rounded-full bg-surface-subtle px-3 py-1 font-meta-mono text-badge-mono uppercase text-text-primary">
                    Strictly Necessary
                  </span>
                </div>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  Essential Web uses a signed <span className="text-text-primary">HS256</span>{' '}
                  <span className="text-text-primary">HttpOnly</span>,{' '}
                  <span className="text-text-primary">SameSite=Lax</span> session cookie (
                  <span className="text-text-primary">nothing_session</span>) to keep you signed in
                  and forward Nothing Cloud credentials server-side without exposing tokens to
                  browser scripts. During 2FA/OTP sign-in, a temporary 15-minute{' '}
                  <span className="text-text-primary">AES-256-GCM</span> encrypted{' '}
                  <span className="text-text-primary">HttpOnly</span> challenge cookie (
                  <span className="text-text-primary">nothing_otp_flow</span>) preserves login state
                  until verification completes.
                </p>
              </div>

              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  Aggregate Traffic Analytics &amp; Zero Ad Tracking
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  We never serve ads or sell user data. When Google Analytics (GA4) is configured by
                  the host, it records aggregate pageviews with IP anonymization enabled and scrubs
                  sensitive query parameters before logging. Your notes, tags, files, and Nothing
                  credentials are never shared with analytics. Logging out immediately invalidates
                  and clears both <span className="text-text-primary">nothing_session</span> and{' '}
                  <span className="text-text-primary">nothing_otp_flow</span> from your browser.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TERMS & CONDITIONS */}
        {showSection('terms') && (
          <div>
            <h2 className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
              TERMS & CONDITIONS
            </h2>
            <div className="divide-y divide-surface-subtle overflow-hidden rounded-[24px] bg-surface-card">
              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  1. Unofficial Community Companion
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  Essential Web is an independent, community-built project and is not affiliated
                  with, endorsed by, or officially supported by Nothing Technology Limited.
                  &ldquo;Nothing&rdquo; and &ldquo;Essential Space&rdquo; trademarks belong to their
                  respective owner.
                </p>
              </div>

              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  2. Ownership & Account Responsibility
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  You retain 100% ownership and control over every capture, image, voice memo, and
                  collection you create or view. You are responsible for safeguarding your account
                  access and ensuring your usage complies with Nothing&apos;s account terms.
                </p>
              </div>

              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  3. AI Output & Service Availability
                </h3>
                <p className="mt-1.5 font-body-sm text-body-sm leading-relaxed text-text-secondary">
                  AI-generated summaries, transcriptions, speaker labels, and extracted events/tasks
                  may contain inaccuracies — always verify critical dates, locations, and details.
                  Essential Web is provided &ldquo;as is&rdquo; without warranty; because upstream
                  cloud endpoints may change, keeping periodic JSON or Markdown backups is
                  recommended.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* GITHUB & SECURITY */}
        {showSection('github') && (
          <div>
            <h2 className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
              OPEN SOURCE, SECURITY & LINKS
            </h2>
            <div className="divide-y divide-surface-subtle overflow-hidden rounded-[24px] bg-surface-card">
              <div className="p-space-lg">
                <h3 className="font-body-md text-body-md font-medium text-text-primary">
                  Built-In Security Safeguards
                </h3>
                <ul className="mt-2 space-y-2 font-body-sm text-body-sm text-text-secondary">
                  <li className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined mt-0.5 text-[16px] text-text-primary">
                      verified
                    </span>
                    <span>
                      Strict HTTPS allowlist on proxy targets (Nothing Cloud &amp; Firebase/GCS)
                      with server-side JWT injection.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined mt-0.5 text-[16px] text-text-primary">
                      verified
                    </span>
                    <span>
                      SSRF protection on link previews blocking localhost, private LAN CIDRs,
                      cloud metadata IPs, and unsafe cross-host redirects.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined mt-0.5 text-[16px] text-text-primary">
                      verified
                    </span>
                    <span>
                      Same-origin verification on mutating API routes, production{' '}
                      <span className="text-text-primary">Strict-Transport-Security</span> (HSTS),{' '}
                      <span className="text-text-primary">Cache-Control: no-store</span> on auth
                      endpoints, and strict <span className="text-text-primary">http/https</span>{' '}
                      URL sanitization before rendering clickable links.
                    </span>
                  </li>
                </ul>
              </div>

              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="essential-focus flex min-h-[60px] items-center justify-between px-space-lg py-3.5 transition-colors hover:bg-surface-subtle"
              >
                <div className="flex items-center gap-3.5">
                  <span className="material-symbols-outlined text-[20px] text-text-primary">
                    code
                  </span>
                  <div>
                    <p className="font-body-md text-body-md text-text-primary">
                      Source Code on GitHub
                    </p>
                    <p className="font-body-sm text-body-sm text-text-secondary">
                      github.com/ReturnKartikey/EssentialWeb — Inspect code, report issues, or
                      self-host
                    </p>
                  </div>
                </div>
                <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                  open_in_new
                </span>
              </a>

              <a
                href="https://nothing.tech/pages/privacy-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="essential-focus flex min-h-[60px] items-center justify-between px-space-lg py-3.5 transition-colors hover:bg-surface-subtle"
              >
                <div className="flex items-center gap-3.5">
                  <span className="material-symbols-outlined text-[20px] text-text-primary">
                    policy
                  </span>
                  <div>
                    <p className="font-body-md text-body-md text-text-primary">
                      Nothing Technology Privacy Policy
                    </p>
                    <p className="font-body-sm text-body-sm text-text-secondary">
                      Upstream policies covering Nothing OS &amp; Nothing Cloud services
                    </p>
                  </div>
                </div>
                <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                  open_in_new
                </span>
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
