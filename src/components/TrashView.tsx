'use client';

import React, { useMemo, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { MediaPreview } from '@/components/MediaPreview';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatShortDate } from '@/lib/formatters';

interface TrashViewProps {
  onBack: () => void;
  onOpenCleanupSettings: () => void;
  onOpenCapture: () => void;
}

export function TrashView({
  onBack,
  onOpenCleanupSettings,
  onOpenCapture,
}: TrashViewProps) {
  const { cards, restoreCards, hardDeleteCards, emptyTrash } = useSync();

  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const trashedCards = useMemo(
    () =>
      cards
        .filter((c) => c.targetState === 1)
        .sort((a, b) => (b.updateTime || b.createTime) - (a.updateTime || a.createTime)),
    [cards]
  );

  const getDaysRemaining = (updateTime?: number) => {
    const retentionRaw =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('essential_trash_retention_days')
        : null;
    const daysTotal = retentionRaw === '0' ? null : Number(retentionRaw) || 30;
    if (!daysTotal) return 'MANUAL';
    const elapsedDays = Math.floor((Date.now() - (updateTime || Date.now())) / 86_400_000);
    return `${Math.max(1, daysTotal - elapsedDays)}D LEFT`;
  };

  return (
    <section className="mx-auto w-full max-w-[1120px] px-6 pb-32 pt-space-lg lg:px-margin">
      <div className="mb-space-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to workspace"
            className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-headline-lg text-headline-lg text-text-primary">Trash</h1>
              <span className="rounded-full bg-surface-card px-3 py-0.5 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                {trashedCards.length}
              </span>
            </div>
            <p className="mt-1 font-body-sm text-body-sm text-text-secondary">
              Items remain recoverable in Nothing Cloud restore bin before permanent purge.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-space-sm">
          <button
            type="button"
            onClick={onOpenCleanupSettings}
            className="essential-focus inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-card px-4 font-label-btn text-xs text-text-primary hover:bg-surface-subtle"
          >
            <span className="material-symbols-outlined text-[16px]">auto_delete</span>
            <span>Cleanup rules</span>
          </button>

          {trashedCards.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmEmptyOpen(true)}
              className="essential-focus inline-flex h-10 items-center gap-1.5 rounded-full bg-accent-red px-4 font-label-btn text-xs text-text-primary active:scale-[0.98]"
            >
              Empty trash
            </button>
          )}
        </div>
      </div>

      {trashedCards.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[28px] bg-surface-card px-6 py-24 text-center">
          <h2 className="font-headline-lg text-headline-lg text-text-primary">
            Nothing here yet
          </h2>
          <p className="mt-2 max-w-sm font-body-md text-body-md text-text-secondary">
            Captures you delete appear here briefly so you can restore them anytime across phone
            and desktop.
          </p>
          <button
            type="button"
            onClick={onOpenCapture}
            className="essential-focus mt-6 h-12 rounded-full bg-text-primary px-6 font-label-btn text-label-btn text-on-primary"
          >
            Capture something
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-gutter sm:grid-cols-2 lg:grid-cols-4">
          {trashedCards.map((card) => (
            <article
              key={card.cardId}
              className="flex flex-col justify-between rounded-[24px] bg-surface-card p-space-md opacity-75 transition-opacity hover:opacity-100"
            >
              <div>
                <div className="mb-3 flex items-center justify-between font-meta-mono text-badge-mono text-text-secondary tabular-nums">
                  <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-text-primary">
                    {getDaysRemaining(card.updateTime)}
                  </span>
                  <span>{formatShortDate(card.createTime)}</span>
                </div>

                {(card.imageUrl || card.cachedImageUrl) && (
                  <div className="mb-3 overflow-hidden rounded-[16px] bg-surface-subtle">
                    <MediaPreview card={card} className="h-36 w-full object-cover" />
                  </div>
                )}

                <h3 className="line-clamp-2 font-body-lg text-body-lg font-medium text-text-primary">
                  {card.title || 'Untitled Capture'}
                </h3>
                {(card.summary || card.content) && (
                  <p className="mt-1.5 line-clamp-3 font-body-sm text-body-sm text-text-secondary">
                    {card.summary || card.content}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center gap-2 border-t border-surface-subtle pt-3">
                <button
                  type="button"
                  onClick={() => void restoreCards([card.cardId])}
                  className="essential-focus h-9 flex-1 rounded-full bg-surface-subtle font-label-btn text-xs text-text-primary hover:bg-text-primary hover:text-on-primary"
                >
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteIds([card.cardId])}
                  className="essential-focus h-9 flex-1 rounded-full bg-accent-red/15 font-label-btn text-xs text-accent-red hover:bg-accent-red hover:text-text-primary"
                >
                  Delete forever
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteIds)}
        title="Permanently delete capture?"
        description="This action cannot be undone and removes the capture permanently from Nothing Cloud and IndexedDB."
        confirmLabel="Delete forever"
        destructive
        busy={busy}
        onCancel={() => setPendingDeleteIds(null)}
        onConfirm={async () => {
          if (!pendingDeleteIds) return;
          setBusy(true);
          await hardDeleteCards(pendingDeleteIds);
          setBusy(false);
          setPendingDeleteIds(null);
        }}
      />

      <ConfirmDialog
        open={confirmEmptyOpen}
        title={`Empty Trash (${trashedCards.length} items)?`}
        description="All trashed items will be permanently removed from Nothing Cloud. This action cannot be undone."
        confirmLabel="Empty trash permanently"
        destructive
        busy={busy}
        onCancel={() => setConfirmEmptyOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          await emptyTrash();
          setBusy(false);
          setConfirmEmptyOpen(false);
        }}
      />
    </section>
  );
}
