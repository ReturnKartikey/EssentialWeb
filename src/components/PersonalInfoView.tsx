'use client';

import React, { useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { resolveUserDisplayName } from '@/lib/formatters';

interface PersonalInfoViewProps {
  onBack: () => void;
}

export function PersonalInfoView({ onBack }: PersonalInfoViewProps) {
  const { user, updateProfile } = useSync();

  const [displayName, setDisplayName] = useState(resolveUserDisplayName(user, ''));
  const [handle, setHandle] = useState(user?.handle || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [deviceLabel, setDeviceLabel] = useState(user?.deviceLabel || '');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const initial = (displayName || user?.email || 'K').trim().charAt(0).toUpperCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    const ok = await updateProfile({
      nickName: displayName.trim(),
      userName: displayName.trim(),
      handle: handle.trim().replace(/^@/, ''),
      bio: bio.trim(),
      deviceLabel: deviceLabel.trim(),
    });
    setSaving(false);
    if (ok) {
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    }
  };

  return (
    <section className="mx-auto w-full max-w-[840px] px-6 pb-32 pt-space-lg">
      <div className="mb-space-lg flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to profile"
          className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
        >
          <span className="material-symbols-outlined text-[20px]">arrow_back</span>
        </button>
        <h1 className="font-headline-lg text-headline-lg text-text-primary">
          Personal information
        </h1>
      </div>

      {/* Avatar Badge */}
      <div className="mb-space-xl flex items-center gap-space-md rounded-[28px] bg-surface-card p-space-lg">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-surface-subtle">
          <span className="font-ndot text-2xl text-text-primary">{initial}</span>
        </div>
        <div>
          <p className="font-ntype text-2xl leading-tight text-text-primary">
            {displayName || 'User'}
          </p>
          <p className="font-meta-mono text-meta-mono text-text-secondary">{user?.uuid}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-space-md">
        <div>
          <label
            htmlFor="info-display-name"
            className="mb-2 block px-2 font-section-label text-section-label uppercase text-text-secondary"
          >
            Display Name
          </label>
          <input
            id="info-display-name"
            type="text"
            required
            maxLength={64}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="essential-focus h-[52px] w-full rounded-full bg-surface-card px-6 font-body-md text-base text-text-primary sm:text-body-md"
          />
        </div>

        <div>
          <label
            htmlFor="info-handle"
            className="mb-2 block px-2 font-section-label text-section-label uppercase text-text-secondary"
          >
            Handle
          </label>
          <input
            id="info-handle"
            type="text"
            maxLength={48}
            spellCheck={false}
            placeholder="username.nothing"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            className="essential-focus h-[52px] w-full rounded-full bg-surface-card px-6 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
          />
        </div>

        <div>
          <label
            htmlFor="info-email"
            className="mb-2 block px-2 font-section-label text-section-label uppercase text-text-secondary"
          >
            Account Email (Nothing SSO)
          </label>
          <input
            id="info-email"
            type="email"
            readOnly
            value={user?.email || ''}
            className="h-[52px] w-full rounded-full bg-surface-card px-6 font-body-md text-base text-text-secondary sm:text-body-md"
          />
        </div>

        <div>
          <label
            htmlFor="info-bio"
            className="mb-2 block px-2 font-section-label text-section-label uppercase text-text-secondary"
          >
            Bio / Companion Note
          </label>
          <textarea
            id="info-bio"
            rows={3}
            maxLength={240}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Short companion bio stored with your local web session..."
            className="essential-focus w-full rounded-[24px] bg-surface-card p-space-md font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
          />
        </div>

        <div>
          <label
            htmlFor="info-device"
            className="mb-2 block px-2 font-section-label text-section-label uppercase text-text-secondary"
          >
            Companion Device Label
          </label>
          <input
            id="info-device"
            type="text"
            maxLength={64}
            placeholder="e.g. Phone (3a) Pro"
            value={deviceLabel}
            onChange={(e) => setDeviceLabel(e.target.value)}
            className="essential-focus h-[52px] w-full rounded-full bg-surface-card px-6 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
          />
        </div>

        <p className="px-2 font-body-sm text-body-sm text-text-tertiary">
          Display preferences customize your local web companion session cookie; core account email
          and password are managed on account.nothing.tech.
        </p>

        <div className="flex items-center justify-between pt-2">
          <span className="font-meta-mono text-meta-mono text-text-primary">
            {savedNotice ? 'Saved to browser session' : ''}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="essential-focus h-12 rounded-full bg-text-primary px-7 font-label-btn text-label-btn text-on-primary active:scale-[0.98] disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
    </section>
  );
}
