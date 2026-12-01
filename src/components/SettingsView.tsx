'use client';

import React, { useEffect, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SelectMenu } from '@/components/SelectMenu';
import { getLanguageOption, getSavedAiLanguage } from '@/lib/languages';
import { getMediaCacheStats } from '@/lib/db';
import {
  extractAllEventsAndTasks,
  formatBytesCompact,
  formatRelativeTime,
  resolveUserDisplayName,
} from '@/lib/formatters';
import {
  sanitizeFilename,
  triggerFileDownload,
  workspaceToJson,
  workspaceToMarkdown,
} from '@/lib/export-utils';

interface SettingsViewProps {
  filtersEnabled: boolean;
  onToggleFilters: () => void;
  onBack: () => void;
  onOpenLanguagePicker: () => void;
  onOpenTrash: () => void;
  onOpenEvents: () => void;
  onOpenTasks: () => void;
  onOpenNote: (cardId: string) => void;
}

export function SettingsView({
  filtersEnabled,
  onToggleFilters,
  onBack,
  onOpenLanguagePicker,
  onOpenTrash,
  onOpenEvents,
  onOpenTasks,
  onOpenNote,
}: SettingsViewProps) {
  const {
    user,
    cards,
    collections,
    syncState,
    lastSyncTime,
    pendingCount,
    syncQueue,
    conflictCards,
    syncIntervalMs,
    setSyncIntervalMs,
    syncNow,
    precacheAllMedia,
    retryQueueItem,
    discardQueueItem,
    remindersEnabled,
    toggleEventReminders,
    logout,
  } = useSync();

  const [mediaStats, setMediaStats] = useState({ count: 0, totalBytes: 0 });
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [precaching, setPrecaching] = useState(false);
  const [precacheStatus, setPrecacheStatus] = useState<string | null>(null);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);

  const langOption = getLanguageOption(getSavedAiLanguage());
  const activeCards = cards.filter((c) => c.targetState === 0);
  const trashedCount = cards.filter((c) => c.targetState === 1).length;
  const { events, tasks } = extractAllEventsAndTasks(activeCards);

  useEffect(() => {
    void getMediaCacheStats().then(setMediaStats);
  }, [cards.length]);

  useEffect(() => {
    const hasPendingCooldown = syncQueue.some(
      (item) => item.nextRetryAt && item.nextRetryAt > Date.now()
    );
    if (!hasPendingCooldown) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [syncQueue]);

  const displayName = resolveUserDisplayName(user, 'User');

  return (
    <section className="mx-auto w-full max-w-[840px] px-6 pb-32 pt-space-lg">
      <div className="mb-space-xl flex items-center gap-3">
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
          <div className="rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
            <div className="flex flex-wrap items-center justify-between gap-3 px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Background polling cadence
                </p>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Polls Nothing Cloud for phone captures when tab is active
                </p>
              </div>
              <SelectMenu
                ariaLabel="Background sync polling frequency"
                value={String(syncIntervalMs)}
                onChange={(val) => setSyncIntervalMs(Number(val))}
                variant="subtle"
                size="md"
                options={[
                  { value: '5000', label: 'Every 5s' },
                  { value: '10000', label: 'Every 10s' },
                  { value: '15000', label: 'Every 15s' },
                  { value: '30000', label: 'Every 30s' },
                  { value: '60000', label: 'Every 60s' },
                  { value: '0', label: 'Manual only' },
                ]}
              />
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

            <div className="flex flex-wrap items-center justify-between gap-3 px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Local IndexedDB & offline waveforms
                </p>
                <p className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                  {activeCards.length} cards · {mediaStats.count} offline media files (
                  {formatBytesCompact(mediaStats.totalBytes)})
                </p>
                {precacheStatus && (
                  <p className="mt-1 font-meta-mono text-meta-mono text-text-primary">
                    {precacheStatus}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={precaching}
                onClick={async () => {
                  setPrecaching(true);
                  setPrecacheStatus('Pre-caching audio & analyzing waveforms...');
                  const res = await precacheAllMedia((done, total) => {
                    setPrecacheStatus(`Processed ${done}/${total} media items...`);
                  });
                  setMediaStats(await getMediaCacheStats());
                  setPrecaching(false);
                  setPrecacheStatus(
                    `Done · ${res.analyzedWaveforms} waveforms, ${res.cachedAudio + res.cachedImages} new assets cached.`
                  );
                }}
                className="essential-focus rounded-full bg-surface-subtle px-4 py-1.5 font-label-btn text-xs text-text-primary hover:bg-text-primary hover:text-on-primary disabled:opacity-50"
              >
                {precaching ? 'Analyzing...' : 'Cache & analyze audio'}
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenTrash}
              className="essential-focus flex w-full items-center justify-between rounded-b-[28px] px-space-lg py-4 text-left transition-colors hover:bg-surface-subtle"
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

        {/* PENDING SYNC QUEUE & CONFLICT INSPECTOR */}
        <div>
          <div className="mb-space-sm flex items-center justify-between px-2">
            <p className="font-section-label text-section-label uppercase text-text-secondary">
              PENDING SYNC QUEUE
            </p>
            <span className="font-meta-mono text-badge-mono text-text-secondary tabular-nums">
              {syncQueue.length} queued{conflictCards.length > 0 ? ` · ${conflictCards.length} conflict` : ''}
            </span>
          </div>

          <div className="rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
            {conflictCards.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-subtle/40 px-space-lg py-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-accent-red" />
                  <p className="font-body-sm text-body-sm text-text-primary">
                    {conflictCards.length} item{conflictCards.length > 1 ? 's have' : ' has'} conflicting edits between web and Nothing Phone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenNote(conflictCards[0].cardId)}
                  className="essential-focus rounded-full bg-text-primary px-3.5 py-1 font-label-btn text-xs text-on-primary"
                >
                  Inspect conflict
                </button>
              </div>
            )}

            {syncQueue.length === 0 ? (
              <div className="flex items-center justify-between px-space-lg py-4">
                <span className="font-body-sm text-body-sm text-text-secondary">
                  All local changes are synchronized with Nothing Cloud.
                </span>
                <span className="font-meta-mono text-badge-mono text-text-tertiary">IDLE</span>
              </div>
            ) : (
              syncQueue.map((item) => {
                const matchingCard = cards.find((c) => c.cardId === item.entityId);
                const matchingCol = collections.find((c) => c.collectionId === item.entityId);
                const itemLabel =
                  matchingCard?.title ||
                  matchingCol?.name ||
                  item.payload?.card?.title ||
                  item.payload?.name ||
                  item.entityId.slice(0, 12);
                const isConflict = item.lastError?.startsWith('CONFLICT:');
                const retryWaitSec =
                  item.nextRetryAt && item.nextRetryAt > nowTs
                    ? Math.ceil((item.nextRetryAt - nowTs) / 1000)
                    : 0;

                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-space-lg py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 font-meta-mono text-badge-mono text-text-primary">
                          {item.action}
                        </span>
                        <span
                          className={`font-meta-mono text-badge-mono uppercase ${
                            isConflict || item.status === 'failed'
                              ? 'text-accent-red'
                              : 'text-text-secondary'
                          }`}
                        >
                          {item.status}
                        </span>
                        <span className="font-meta-mono text-meta-mono text-text-tertiary tabular-nums">
                          Retries: {item.retries}
                        </span>
                        {retryWaitSec > 0 && (
                          <span className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                            · Next retry in {retryWaitSec}s
                          </span>
                        )}
                      </div>

                      <p className="mt-1.5 truncate font-body-md text-body-md font-medium text-text-primary">
                        {itemLabel}
                      </p>

                      {item.lastError && (
                        <p className="mt-1 break-words font-meta-mono text-meta-mono text-accent-red">
                          {item.lastError}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {isConflict && matchingCard ? (
                        <button
                          type="button"
                          onClick={() => onOpenNote(matchingCard.cardId)}
                          className="essential-focus rounded-full bg-text-primary px-3.5 py-1.5 font-label-btn text-xs text-on-primary"
                        >
                          Inspect
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={item.status === 'processing'}
                          onClick={() => void retryQueueItem(item.id)}
                          aria-label={`Retry queued ${item.action}`}
                          className="essential-focus rounded-full bg-surface-subtle px-3.5 py-1.5 font-label-btn text-xs text-text-primary transition-colors hover:bg-text-primary hover:text-on-primary disabled:opacity-45"
                        >
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void discardQueueItem(item.id)}
                        aria-label={`Discard queued ${item.action}`}
                        className="essential-focus rounded-full bg-surface-subtle px-3.5 py-1.5 font-label-btn text-xs text-text-secondary transition-colors hover:bg-accent-red/15 hover:text-accent-red"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* TASKS AND EVENTS */}
        <div>
          <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
            TASKS AND EVENTS
          </p>
          <div className="rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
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

        {/* EXPORT & REMINDERS */}
        <div>
          <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
            EXPORT & REMINDERS
          </p>
          <div className="rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
            <div className="flex items-center justify-between gap-4 px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Desktop event notifications
                </p>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Notify in browser within 60 minutes of scheduled Essential events
                </p>
                {reminderNotice && (
                  <p className="mt-1 font-meta-mono text-meta-mono text-accent-red">
                    {reminderNotice}
                  </p>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={remindersEnabled}
                aria-label="Toggle desktop event reminder notifications"
                onClick={async () => {
                  setReminderNotice(null);
                  const perm = await toggleEventReminders();
                  if (perm === 'unsupported') {
                    setReminderNotice('Browser notifications are unsupported here.');
                  } else if (perm === 'denied') {
                    setReminderNotice('Notification permission was blocked by browser settings.');
                  }
                }}
                className={`essential-focus relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  remindersEnabled ? 'bg-text-primary' : 'bg-surface-subtle'
                }`}
              >
                <span
                  className={`absolute top-[3px] h-[22px] w-[22px] rounded-full transition-transform ${
                    remindersEnabled ? 'left-[23px] bg-canvas' : 'left-[3px] bg-text-secondary'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-space-lg py-4">
              <div>
                <p className="font-body-md text-body-md font-medium text-text-primary">
                  Export full library backup
                </p>
                <p className="font-body-sm text-body-sm text-text-secondary">
                  Download notes, AI insights, transcripts, and tasks cleanly offline
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeCards.length === 0}
                  onClick={() =>
                    triggerFileDownload(
                      `${sanitizeFilename(displayName)}-essential-space.md`,
                      workspaceToMarkdown(cards, collections),
                      'text/markdown;charset=utf-8'
                    )
                  }
                  className="essential-focus rounded-full bg-surface-subtle px-3.5 py-1.5 font-label-btn text-xs text-text-primary hover:bg-text-primary hover:text-on-primary disabled:opacity-40"
                >
                  Markdown (.md)
                </button>
                <button
                  type="button"
                  disabled={cards.length === 0}
                  onClick={() =>
                    triggerFileDownload(
                      `${sanitizeFilename(displayName)}-essential-space.json`,
                      workspaceToJson(cards, collections),
                      'application/json;charset=utf-8'
                    )
                  }
                  className="essential-focus rounded-full bg-surface-subtle px-3.5 py-1.5 font-label-btn text-xs text-text-primary hover:bg-text-primary hover:text-on-primary disabled:opacity-40"
                >
                  JSON (.json)
                </button>
              </div>
            </div>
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
