'use client';

import React, { useEffect, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { getLanguageOption, getSavedAiLanguage } from '@/lib/languages';
import { getMediaCacheStats } from '@/lib/db';
import { extractAllEventsAndTasks, formatBytesCompact, formatRelativeTime } from '@/lib/formatters';

interface SettingsViewProps {
  filtersEnabled: boolean;
  onToggleFilters: () => void;
  onBack: () => void;
  onOpenProfile: () => void;
  onOpenLanguagePicker: () => void;
  onOpenTrash: () => void;
  onOpenEvents: () => void;
  onOpenTasks: () => void;
}

export function SettingsView({
  filtersEnabled,
  onToggleFilters,
  onBack,
  onOpenProfile,
  onOpenLanguagePicker,
  onOpenTrash,
  onOpenEvents,
  onOpenTasks,
}: SettingsViewProps) {
  const {
    user,
    cards,
    syncState,
    lastSyncTime,
    pendingCount,
    syncIntervalMs,
    setSyncIntervalMs,
    syncNow,
    logout,
  } = useSync();

  const [mediaStats, setMediaStats] = useState({ count: 0, totalBytes: 0 });
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const langOption = getLanguageOption(getSavedAiLanguage());
  const activeCards = cards.filter((c) => c.targetState === 0);
  const trashedCount = cards.filter((c) => c.targetState === 1).length;
  const { events, tasks } = extractAllEventsAndTasks(activeCards);

  useEffect(() => {
    void getMediaCacheStats().then(setMediaStats);
  }, [cards.length]);

  const displayName = user?.nickName || user?.userName || user?.email?.split('@')[0] || 'User';

  return (
    <section className="mx-auto w-full max-w-[840px] px-6 pb-32 pt-space-lg">
      <div className="mb-space-lg flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to workspace"
          className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
        >
          <span className="material-symbols-outlined text-[20px]">arrow_back</span>
        </button>
        <h1 className="font-headline-lg text-headline-lg text-text-primary">Settings</h1>
      </div>

      {/* Account Summary Header */}
      <button
        type="button"
        onClick={onOpenProfile}
        className="essential-focus mb-space-xl flex w-full items-center justify-between rounded-[28px] bg-surface-card p-space-lg text-left transition-colors hover:bg-surface-subtle"
      >
        <div className="flex items-center gap-space-md">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-subtle">
            <span className="font-ndot text-xl text-text-primary">
              {displayName.charAt(0).toUpperCase()}
            </span>
          </div>
          <div>
            <p className="font-display-serif text-display-serif text-text-primary">{displayName}</p>
            <p className="font-body-sm text-body-sm text-text-secondary">{user?.email}</p>
          </div>
        </div>
        <span className="material-symbols-outlined text-[20px] text-text-tertiary">
          chevron_right
        </span>
      </button>

      <div className="space-y-space-xl">
        {/* GENERAL */}
        <div>
          <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
            GENERAL
          </p>
          <div className="overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
            <button
              type="button"
              onClick={onOpenLanguagePicker}
              className="essential-focus flex w-full items-center justify-between px-space-lg py-4 text-left transition-colors hover:bg-surface-subtle"
            >
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  AI Analysis Language
                </p>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Used for web summaries & voice transcripts
                </p>
              </div>
              <div className="flex items-center gap-2 font-body-sm text-body-sm text-text-secondary">
                <span>{langOption.name}</span>
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </div>
            </button>

            <div className="flex items-center justify-between px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Library source filters
                </p>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Show capture category pills above the masonry grid
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={filtersEnabled}
                aria-label="Toggle Library source filter bar"
                onClick={onToggleFilters}
                className={`essential-focus relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  filtersEnabled ? 'bg-text-primary' : 'bg-surface-subtle'
                }`}
              >
                <span
                  className={`absolute top-[3px] h-[22px] w-[22px] rounded-full transition-transform ${
                    filtersEnabled ? 'left-[23px] bg-canvas' : 'left-[3px] bg-text-secondary'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* SYNC & STORAGE */}
        <div>
          <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
            SYNC & STORAGE
          </p>
          <div className="overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
            <div className="flex flex-wrap items-center justify-between gap-3 px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Background polling cadence
                </p>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Polls Nothing Cloud for phone captures when tab is active
                </p>
              </div>
              <select
                aria-label="Background sync polling frequency"
                value={syncIntervalMs}
                onChange={(e) => setSyncIntervalMs(Number(e.target.value))}
                className="essential-focus h-9 rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-primary"
              >
                <option value={15000}>Every 15s</option>
                <option value={30000}>Every 30s</option>
                <option value={60000}>Every 60s</option>
                <option value={0}>Manual only</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Two-way cloud sync
                </p>
                <p className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                  Last synced: {formatRelativeTime(lastSyncTime)} · Pending queue: {pendingCount}
                </p>
              </div>
              <button
                type="button"
                disabled={syncState === 'syncing'}
                onClick={() => void syncNow()}
                className="essential-focus rounded-full bg-surface-subtle px-4 py-1.5 font-label-btn text-xs text-text-primary hover:bg-text-primary hover:text-on-primary disabled:opacity-50"
              >
                {syncState === 'syncing' ? 'Syncing...' : 'Sync now'}
              </button>
            </div>

            <div className="flex items-center justify-between px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Local IndexedDB cache
                </p>
                <p className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                  {activeCards.length} cards · {mediaStats.count} offline media files (
                  {formatBytesCompact(mediaStats.totalBytes)})
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenTrash}
              className="essential-focus flex w-full items-center justify-between px-space-lg py-4 text-left transition-colors hover:bg-surface-subtle"
            >
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Trash & Cleanup
                </p>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Manage soft-deleted items & media cache
                </p>
              </div>
              <div className="flex items-center gap-2 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                <span>{trashedCount}</span>
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </div>
            </button>
          </div>
        </div>

        {/* TASKS AND EVENTS */}
        <div>
          <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
            TASKS AND EVENTS
          </p>
          <div className="overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
            <button
              type="button"
              onClick={onOpenTasks}
              className="essential-focus flex w-full items-center justify-between px-space-lg py-4 text-left transition-colors hover:bg-surface-subtle"
            >
              <span className="font-body-md text-body-md text-text-primary">Synchronized tasks</span>
              <div className="flex items-center gap-2 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                <span>{tasks.filter((t) => t.event.check === 0).length} open</span>
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenEvents}
              className="essential-focus flex w-full items-center justify-between px-space-lg py-4 text-left transition-colors hover:bg-surface-subtle"
            >
              <span className="font-body-md text-body-md text-text-primary">
                Calendar events & reminders
              </span>
              <div className="flex items-center gap-2 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                <span>{events.length}</span>
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </div>
            </button>
          </div>
        </div>

        {/* NOTHING OS BOUNDARIES */}
        <div>
          <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
            NOTHING OS CAPABILITIES
          </p>
          <div className="rounded-[28px] bg-surface-card p-space-lg font-body-sm text-body-sm text-text-secondary">
            <p className="mb-2 font-medium text-text-primary">
              Web companion synchronization boundaries
            </p>
            <p>
              Notes, images, voice memos, tasks, and collections synchronize bidirectionally with
              Nothing Cloud. Android system-level integrations such as on-device Essential Memory,
              Whisper monthly quota telemetry, and native OS Google Calendar binding are managed on
              your Nothing Phone and do not expose public web APIs.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setConfirmSignOut(true)}
          className="essential-focus h-12 w-full rounded-full bg-surface-card font-label-btn text-label-btn text-accent-red transition-colors hover:bg-accent-red/15"
        >
          Sign out & wipe local browser cache
        </button>
      </div>

      <ConfirmDialog
        open={confirmSignOut}
        title="Sign out and wipe local cache?"
        description="Removes your session cookie and clears all cached captures, collections, and offline blobs from this browser."
        confirmLabel="Sign out"
        destructive
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => void logout()}
      />
    </section>
  );
}
