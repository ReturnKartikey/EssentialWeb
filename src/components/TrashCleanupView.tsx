'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { clearMediaCache, getMediaCacheStats } from '@/lib/db';
import { formatBytesCompact } from '@/lib/formatters';

interface TrashCleanupViewProps {
  onBack: () => void;
}

const RETENTION_KEY = 'essential_trash_retention_days';
const AUTO_PURGE_KEY = 'essential_trash_auto_purge';

export function TrashCleanupView({ onBack }: TrashCleanupViewProps) {
  const { cards, restoreCards, emptyTrash } = useSync();

  const [retentionDays, setRetentionDays] = useState<string>('30');
  const [autoPurgeLocalCache, setAutoPurgeLocalCache] = useState(true);
  const [mediaStats, setMediaStats] = useState({ count: 0, totalBytes: 0 });
  const [confirmAction, setConfirmAction] = useState<'empty' | 'restore_all' | null>(null);
  const [busy, setBusy] = useState(false);

  const trashedIds = useMemo(
    () => cards.filter((c) => c.targetState === 1).map((c) => c.cardId),
    [cards]
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(RETENTION_KEY);
      if (saved) setRetentionDays(saved);
      const ap = window.localStorage.getItem(AUTO_PURGE_KEY);
      if (ap !== null) setAutoPurgeLocalCache(ap === 'true');
    } catch {}
    void getMediaCacheStats().then(setMediaStats);
  }, []);

  const updateRetention = (val: string) => {
    setRetentionDays(val);
    try {
      window.localStorage.setItem(RETENTION_KEY, val);
    } catch {}
  };

  const toggleAutoPurge = () => {
    const next = !autoPurgeLocalCache;
    setAutoPurgeLocalCache(next);
    try {
      window.localStorage.setItem(AUTO_PURGE_KEY, String(next));
    } catch {}
  };

  return (
    <section className="mx-auto w-full max-w-[840px] px-6 pb-32 pt-space-lg">
      <div className="mb-space-lg flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Trash"
          className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
        >
          <span className="material-symbols-outlined text-[20px]">arrow_back</span>
        </button>
        <div>
          <h1 className="font-headline-lg text-headline-lg text-text-primary">
            Trash & Cleanup
          </h1>
          <p className="mt-1 font-body-sm text-body-sm text-text-secondary">
            Configure local media cache retention and batch bin recovery.
          </p>
        </div>
      </div>

      <div className="mb-space-md rounded-[28px] bg-surface-card p-space-lg">
        <p className="font-section-label text-section-label uppercase text-text-secondary">
          DISPLAY RETENTION WINDOW
        </p>
        <p className="mt-2 font-body-sm text-body-sm text-text-secondary">
          Nothing Cloud controls server-side restore expiration; choose how remaining days badges
          appear in the web companion.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-space-sm sm:grid-cols-4">
          {[
            ['15', '15 days'],
            ['30', '30 days'],
            ['60', '60 days'],
            ['0', 'Never auto-tag'],
          ].map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => updateRetention(val)}
              className={`essential-focus h-10 rounded-full font-label-btn text-xs transition-colors ${
                retentionDays === val
                  ? 'bg-text-primary text-on-primary'
                  : 'bg-surface-subtle text-text-primary hover:bg-surface-container-highest'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-space-lg overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
        <div className="flex items-center justify-between gap-4 px-space-lg py-4">
          <div>
            <p className="font-body-md text-body-md font-medium text-text-primary">
              Purge cached media on permanent delete
            </p>
            <p className="mt-0.5 font-body-sm text-body-sm text-text-secondary">
              Immediately removes offline image and audio blobs from IndexedDB.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoPurgeLocalCache}
            aria-label="Toggle automatic offline media cleanup"
            onClick={toggleAutoPurge}
            className={`essential-focus relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              autoPurgeLocalCache ? 'bg-text-primary' : 'bg-surface-subtle'
            }`}
          >
            <span
              className={`absolute top-[3px] h-[22px] w-[22px] rounded-full transition-transform ${
                autoPurgeLocalCache ? 'left-[23px] bg-canvas' : 'left-[3px] bg-text-secondary'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-space-lg py-4">
          <div>
            <p className="font-body-md text-body-md font-medium text-text-primary">
              Offline media blob cache
            </p>
            <p className="mt-0.5 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
              {mediaStats.count} cached assets · {formatBytesCompact(mediaStats.totalBytes)}
            </p>
          </div>
          <button
            type="button"
            disabled={mediaStats.count === 0}
            onClick={async () => {
              await clearMediaCache();
              setMediaStats(await getMediaCacheStats());
            }}
            className="essential-focus rounded-full bg-surface-subtle px-4 py-1.5 font-label-btn text-xs text-text-primary disabled:opacity-40"
          >
            Clear cache
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={trashedIds.length === 0}
          onClick={() => setConfirmAction('restore_all')}
          className="essential-focus h-12 flex-1 rounded-full bg-surface-card px-5 font-label-btn text-label-btn text-text-primary disabled:opacity-40"
        >
          Restore all captures ({trashedIds.length})
        </button>
        <button
          type="button"
          disabled={trashedIds.length === 0}
          onClick={() => setConfirmAction('empty')}
          className="essential-focus h-12 flex-1 rounded-full bg-accent-red px-5 font-label-btn text-label-btn text-text-primary disabled:opacity-40"
        >
          Empty trash now
        </button>
      </div>

      <ConfirmDialog
        open={confirmAction === 'empty'}
        title={`Permanently delete all ${trashedIds.length} trashed items?`}
        description="This permanently erases trashed captures from Nothing Cloud and your local IndexedDB store."
        confirmLabel="Empty trash now"
        destructive
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          setBusy(true);
          await emptyTrash();
          setBusy(false);
          setConfirmAction(null);
        }}
      />

      <ConfirmDialog
        open={confirmAction === 'restore_all'}
        title={`Restore all ${trashedIds.length} trashed items?`}
        description="Every capture currently in Trash will return to your active Library across desktop and phone."
        confirmLabel="Restore all"
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          setBusy(true);
          await restoreCards(trashedIds);
          setBusy(false);
          setConfirmAction(null);
        }}
      />
    </section>
  );
}
