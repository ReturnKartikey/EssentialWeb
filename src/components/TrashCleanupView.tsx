'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { clearMediaCache, getMediaCacheStats } from '@/lib/db';
import { formatBytesCompact } from '@/lib/formatters';

interface TrashCleanupViewProps {
  onBack: () => void;
}

export function TrashCleanupView({ onBack }: TrashCleanupViewProps) {
  const { cards, restoreCards, emptyTrash } = useSync();

  const [mediaStats, setMediaStats] = useState({ count: 0, totalBytes: 0 });
  const [confirmAction, setConfirmAction] = useState<'empty' | 'restore_all' | null>(null);
  const [busy, setBusy] = useState(false);

  const trashedIds = useMemo(
    () => cards.filter((c) => c.targetState === 1).map((c) => c.cardId),
    [cards]
  );

  useEffect(() => {
    void getMediaCacheStats().then(setMediaStats);
  }, []);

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
            Manage offline IndexedDB media cache and batch bin recovery. Nothing Cloud controls
            server-side bin expiration automatically.
          </p>
        </div>
      </div>

      <div className="mb-space-lg overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
        <div className="flex flex-wrap items-center justify-between gap-4 px-space-lg py-4">
          <div>
            <p className="font-body-md text-body-md font-medium text-text-primary">
              Offline media blob cache
            </p>
            <p className="mt-0.5 font-body-sm text-body-sm text-text-secondary">
              Permanent deletion always purges offline image and audio blobs from IndexedDB.
            </p>
            <p className="mt-1 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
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
