'use client';

import React, { useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatRelativeTime, resolveUserDisplayName } from '@/lib/formatters';

interface ProfileViewProps {
  onBack: () => void;
  onOpenPersonalInfo: () => void;
  onOpenSettings: () => void;
  onOpenTrash: () => void;
  onOpenEssentialPrivacy: () => void;
}

export function ProfileView({
  onBack,
  onOpenPersonalInfo,
  onOpenSettings,
  onOpenTrash,
  onOpenEssentialPrivacy,
}: ProfileViewProps) {
  const {
    user,
    cards,
    syncState,
    lastSyncTime,
    isOnline,
    pendingCount,
    conflictCards,
    syncNow,
    logout,
  } = useSync();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = resolveUserDisplayName(user, 'User');
  const initial = displayName.trim().charAt(0).toUpperCase() || 'K';
  const trashedCount = cards.filter((c) => c.targetState === 1).length;

  const syncStatusSummary = user?.isDemo
    ? 'Demo workspace (local IndexedDB)'
    : !isOnline || syncState === 'offline'
      ? `Offline${pendingCount > 0 ? ` · ${pendingCount} queued` : ''}`
      : syncState === 'syncing'
        ? 'Synchronizing with Nothing Cloud...'
        : conflictCards.length > 0
          ? `${conflictCards.length} conflict needs review`
          : pendingCount > 0
            ? `${pendingCount} operation${pendingCount > 1 ? 's' : ''} queued`
            : `Synced · ${formatRelativeTime(lastSyncTime)}`;

  return (
    <section className="mx-auto w-full max-w-[960px] px-6 pb-32 pt-space-lg">
      {/* Top Bar */}
      <div className="mb-space-lg flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to workspace"
          className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
        >
          <span className="material-symbols-outlined text-[20px]">arrow_back</span>
        </button>
        <h1 className="font-headline-lg text-headline-lg text-text-primary">Account</h1>
      </div>

      {/* Desktop Identity Banner */}
      <div className="mb-space-xl flex flex-col items-center justify-between gap-5 rounded-[28px] bg-surface-card p-6 text-center md:flex-row md:px-7 md:py-6 md:text-left">
        <div className="flex flex-col items-center gap-4 md:flex-row md:gap-5">
          <div className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full bg-surface-subtle">
            <span className="font-ndot text-2xl text-text-primary">{initial}</span>
          </div>

          <div className="min-w-0">
            <h2 className="font-ntype text-2xl leading-tight text-text-primary md:text-[28px]">
              {displayName}
            </h2>
            <p className="mt-1 font-body-sm text-body-sm text-text-secondary">{user?.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setConfirmLogout(true)}
          className="essential-focus inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-surface-subtle px-4 font-body-sm text-body-sm text-text-primary transition-colors hover:bg-text-primary hover:text-on-primary active:scale-[0.97]"
        >
          <span className="material-symbols-outlined text-[18px]">logout</span>
          <span>Sign out</span>
        </button>
      </div>

      {/* Two-Column Desktop Content Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-start">
        {/* Left Column: Workspace & Sync */}
        <div className="md:col-span-7">
          <h3 className="mb-space-sm px-2 font-section-label text-section-label font-medium uppercase text-text-secondary">
            Workspace
          </h3>

          <div className="divide-y divide-surface-subtle overflow-hidden rounded-[24px] bg-surface-card">
            <button
              type="button"
              onClick={onOpenPersonalInfo}
              className="essential-focus flex min-h-[60px] w-full items-center justify-between gap-3 px-space-lg py-3 text-left transition-colors hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  account_circle
                </span>
                <div>
                  <p className="font-body-md text-body-md text-text-primary">
                    Personal information
                  </p>
                  <p className="font-body-sm text-body-sm text-text-secondary">
                    Display name, email & profile details
                  </p>
                </div>
              </div>
              <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                chevron_right
              </span>
            </button>

            <div className="flex min-h-[60px] items-center justify-between gap-3 px-space-lg py-3">
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  className={`material-symbols-outlined text-[20px] ${
                    conflictCards.length > 0 ? 'text-accent-red' : 'text-text-primary'
                  } ${syncState === 'syncing' ? 'animate-spin' : ''}`}
                >
                  sync
                </span>
                <div className="min-w-0">
                  <p className="font-body-md text-body-md text-text-primary">Cloud sync</p>
                  <p className="truncate font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                    {syncStatusSummary}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={syncState === 'syncing'}
                onClick={() => void syncNow()}
                className="essential-focus shrink-0 rounded-full bg-surface-subtle px-3.5 py-1.5 font-label-btn text-xs text-text-primary transition-colors hover:bg-text-primary hover:text-on-primary active:scale-[0.97] disabled:opacity-50"
              >
                {syncState === 'syncing' ? 'Syncing' : 'Sync now'}
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenTrash}
              className="essential-focus flex min-h-[60px] w-full items-center justify-between px-space-lg py-3 text-left transition-colors hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  delete
                </span>
                <span className="font-body-md text-body-md text-text-primary">
                  Trash & cleanup
                </span>
              </div>
              <div className="flex items-center gap-2 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                {trashedCount > 0 && <span>{trashedCount}</span>}
                <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                  chevron_right
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="essential-focus flex min-h-[60px] w-full items-center justify-between px-space-lg py-3 text-left transition-colors hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  settings
                </span>
                <span className="font-body-md text-body-md text-text-primary">
                  Settings & Sync
                </span>
              </div>
              <div className="flex items-center gap-2 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                {pendingCount > 0 && (
                  <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-badge-mono text-text-primary">
                    {pendingCount} queued
                  </span>
                )}
                <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                  chevron_right
                </span>
              </div>
            </button>
          </div>
        </div>

        {/* Right Column: Explore & Security */}
        <div className="md:col-span-5">
          <h3 className="mb-space-sm px-2 font-section-label text-section-label font-medium uppercase text-text-secondary">
            Explore & security
          </h3>

          <div className="divide-y divide-surface-subtle overflow-hidden rounded-[24px] bg-surface-card">
            <button
              type="button"
              onClick={onOpenEssentialPrivacy}
              className="essential-focus flex min-h-[60px] w-full items-center justify-between px-space-lg py-3 text-left transition-colors hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  policy
                </span>
                <div>
                  <p className="font-body-md text-body-md text-text-primary">
                    Essential Web Privacy
                  </p>
                  <p className="font-body-sm text-body-sm text-text-secondary">
                    Privacy policy, cookies, terms & GitHub
                  </p>
                </div>
              </div>
              <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                chevron_right
              </span>
            </button>

            <a
              href="https://nothing.community"
              target="_blank"
              rel="noopener noreferrer"
              className="essential-focus flex min-h-[60px] items-center justify-between px-space-lg py-3 transition-colors hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  forum
                </span>
                <span className="font-body-md text-body-md text-text-primary">
                  Nothing Community
                </span>
              </div>
              <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                open_in_new
              </span>
            </a>

            <a
              href="https://nothing.tech/pages/privacy-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="essential-focus flex min-h-[60px] items-center justify-between px-space-lg py-3 transition-colors hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  verified_user
                </span>
                <span className="font-body-md text-body-md text-text-primary">
                  Privacy Center
                </span>
              </div>
              <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                open_in_new
              </span>
            </a>

            <a
              href="https://account.nothing.tech"
              target="_blank"
              rel="noopener noreferrer"
              className="essential-focus flex min-h-[60px] items-center justify-between px-space-lg py-3 transition-colors hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  manage_accounts
                </span>
                <span className="font-body-md text-body-md text-text-primary">
                  Nothing Account & security
                </span>
              </div>
              <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                open_in_new
              </span>
            </a>
          </div>

          <p className="mt-3 px-2 font-body-sm text-body-sm text-text-tertiary">
            Password, email, and 2FA settings are managed directly on account.nothing.tech.
          </p>
        </div>
      </div>

      <ConfirmDialog
        open={confirmLogout}
        title="Sign out of Essential Space?"
        description="Signing out clears all cached notes, offline media blobs, and session cookies from this browser."
        confirmLabel="Sign out"
        destructive
        busy={loggingOut}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={async () => {
          setLoggingOut(true);
          await logout();
        }}
      />
    </section>
  );
}
