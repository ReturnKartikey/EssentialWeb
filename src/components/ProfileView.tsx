'use client';

import React, { useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface ProfileViewProps {
  onBack: () => void;
  onOpenPersonalInfo: () => void;
  onOpenSettings: () => void;
}

export function ProfileView({
  onBack,
  onOpenPersonalInfo,
  onOpenSettings,
}: ProfileViewProps) {
  const { user, logout } = useSync();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = user?.nickName || user?.userName || user?.email?.split('@')[0] || 'User';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'K';

  return (
    <section className="mx-auto w-full max-w-[560px] px-6 pb-32 pt-space-lg">
      <div className="mb-space-lg flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to workspace"
          className="essential-focus flex h-10 w-10 items-center justify-center rounded-full text-text-primary transition-colors hover:bg-surface-card active:scale-[0.96]"
        >
          <span className="material-symbols-outlined text-[20px]">arrow_back</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings"
          className="essential-focus flex h-10 w-10 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-card hover:text-text-primary"
        >
          <span className="material-symbols-outlined text-[20px]">settings</span>
        </button>
      </div>

      {/* Stitch profile/screen.png Header */}
      <div className="mb-space-xl flex flex-col items-center text-center">
        <div className="mb-4 flex h-[88px] w-[88px] items-center justify-center rounded-full bg-surface-card">
          <span className="font-ndot text-3xl text-text-primary">{initial}</span>
        </div>

        <h1 className="font-display-serif text-[32px] leading-[40px] text-text-primary">
          {displayName}
        </h1>
        <p className="mt-1 font-body-sm text-body-sm text-text-secondary">{user?.email}</p>
      </div>

      {/* Personal Information Pill Row (Stitch profile/screen.png) */}
      <div className="mb-space-xl">
        <button
          type="button"
          onClick={onOpenPersonalInfo}
          className="essential-focus flex h-[56px] w-full items-center gap-3.5 rounded-full bg-surface-card px-space-lg text-left transition-colors hover:bg-surface-subtle"
        >
          <span className="material-symbols-outlined text-[20px] text-text-primary">
            account_circle
          </span>
          <span className="font-body-md text-body-md text-text-primary">
            Personal information
          </span>
        </button>
      </div>

      {/* Explore more */}
      <div className="mb-space-xl">
        <p className="mb-space-sm px-2 font-body-sm text-body-sm font-medium text-text-primary">
          Explore more
        </p>

        <div className="space-y-3">
          <a
            href="https://nothing.community"
            target="_blank"
            rel="noopener noreferrer"
            className="essential-focus flex h-[56px] items-center gap-3.5 rounded-full bg-surface-card px-space-lg transition-colors hover:bg-surface-subtle"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#3E45B3]" />
            <span className="font-body-md text-body-md text-text-primary">
              Nothing Community
            </span>
          </a>

          <div className="overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
            <a
              href="https://nothing.tech/pages/privacy-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="essential-focus flex h-[56px] items-center gap-3.5 px-space-lg transition-colors hover:bg-surface-subtle"
            >
              <span className="material-symbols-outlined text-[20px] text-text-primary">
                verified_user
              </span>
              <span className="font-body-md text-body-md text-text-primary">Privacy Center</span>
            </a>

            <div className="flex h-[56px] items-center justify-between px-space-lg">
              <div className="flex items-center gap-3.5">
                <span className="material-symbols-outlined text-[20px] text-text-primary">
                  password
                </span>
                <span className="font-body-md text-body-md text-text-primary">
                  Two factor authentication
                </span>
              </div>
              <span className="font-meta-mono text-badge-mono text-text-secondary">
                {user?.isDemo ? 'DEMO' : 'ACTIVE'}
              </span>
            </div>
          </div>

          <p className="px-2 font-body-sm text-body-sm text-text-tertiary">
            Protect your account with an additional security step.
          </p>
        </div>
      </div>

      {/* Sign out Pill Row */}
      <button
        type="button"
        onClick={() => setConfirmLogout(true)}
        className="essential-focus flex h-[56px] w-full items-center gap-3.5 rounded-full bg-surface-card px-space-lg font-body-md text-body-md text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.98]"
      >
        <span className="material-symbols-outlined text-[20px] text-text-primary">logout</span>
        <span>Sign out</span>
      </button>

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
