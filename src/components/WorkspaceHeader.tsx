'use client';

import React from 'react';
import { useSync } from '@/components/SyncProvider';
import { formatRelativeTime } from '@/lib/formatters';

interface WorkspaceHeaderProps {
  onOpenCapture: () => void;
  onOpenTask: () => void;
  onOpenTrash: () => void;
  onOpenSettings: () => void;
  onOpenNote: (cardId: string) => void;
  selectionMode?: boolean;
  onToggleSelectionMode?: () => void;
  showSelectionToggle?: boolean;
}

export function WorkspaceHeader({
  onOpenCapture,
  onOpenTask,
  onOpenTrash,
  onOpenSettings,
  onOpenNote,
  selectionMode = false,
  onToggleSelectionMode,
  showSelectionToggle = false,
}: WorkspaceHeaderProps) {
  const {
    user,
    cards,
    syncState,
    syncError,
    lastSyncTime,
    isOnline,
    pendingCount,
    conflictCards,
    sessionExpired,
    syncNow,
  } = useSync();

  const trashedCount = cards.filter((c) => c.targetState === 1).length;

  const statusLabel = user?.isDemo
    ? 'Demo workspace'
    : !isOnline || syncState === 'offline'
      ? `Offline${pendingCount > 0 ? ` · ${pendingCount} queued` : ''}`
      : syncState === 'syncing'
        ? 'Syncing...'
        : conflictCards.length > 0
          ? `${conflictCards.length} conflict`
          : pendingCount > 0
            ? `${pendingCount} pending`
            : `Synced · ${formatRelativeTime(lastSyncTime)}`;

  return (
    <header className="mx-auto w-full max-w-[1120px] px-6 pt-6 lg:px-margin">
      <div className="flex flex-wrap items-center justify-between gap-space-sm">
        {/* Left: Minimalist Sync Status Capsule */}
        <button
          type="button"
          onClick={() => void syncNow()}
          disabled={syncState === 'syncing'}
          title="Synchronize with Nothing Cloud now"
          className="essential-focus inline-flex h-9 items-center gap-2 rounded-full bg-surface-card px-3.5 font-meta-mono text-meta-mono text-text-secondary tabular-nums transition-colors duration-150 hover:bg-surface-subtle hover:text-text-primary active:scale-[0.98] disabled:opacity-60"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              conflictCards.length > 0 || sessionExpired || syncState === 'error'
                ? 'bg-accent-red'
                : syncState === 'syncing'
                  ? 'animate-pulse bg-text-primary'
                  : !isOnline || pendingCount > 0
                    ? 'bg-text-secondary'
                    : 'bg-text-primary'
            }`}
          />
          <span>{statusLabel}</span>
          <span
            className={`material-symbols-outlined text-[15px] ${
              syncState === 'syncing' ? 'animate-spin' : ''
            }`}
          >
            sync
          </span>
        </button>

        {/* Right: Flat Pill Controls */}
        <div className="flex items-center gap-space-sm">
          {showSelectionToggle && onToggleSelectionMode && (
            <button
              type="button"
              onClick={onToggleSelectionMode}
              className={`essential-focus h-9 rounded-full px-4 font-label-btn text-label-btn transition-colors active:scale-[0.98] ${
                selectionMode
                  ? 'bg-text-primary text-on-primary'
                  : 'bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
              }`}
            >
              {selectionMode ? 'Done' : 'Select'}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenTask}
            className="essential-focus hidden h-9 items-center gap-1.5 rounded-full bg-surface-card px-4 font-label-btn text-label-btn text-text-primary transition-colors duration-150 hover:bg-surface-subtle active:scale-[0.98] sm:inline-flex"
          >
            <span className="material-symbols-outlined text-[16px]">check_box</span>
            <span>Task</span>
          </button>

          <button
            type="button"
            onClick={onOpenCapture}
            className="essential-focus inline-flex h-9 items-center gap-1.5 rounded-full bg-text-primary px-4 font-label-btn text-label-btn text-on-primary transition-transform duration-150 active:scale-[0.98]"
          >
            <span className="material-symbols-outlined text-[17px]">add</span>
            <span>Capture</span>
          </button>

          <button
            type="button"
            onClick={onOpenTrash}
            aria-label={`Open Trash (${trashedCount} items)`}
            className="essential-focus relative flex h-9 w-9 items-center justify-center rounded-full bg-surface-card text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text-primary active:scale-[0.96]"
          >
            <span className="material-symbols-outlined text-[18px]">delete</span>
            {trashedCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-surface-subtle px-1 font-meta-mono text-badge-mono text-text-primary tabular-nums">
                {trashedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-card text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text-primary active:scale-[0.96]"
          >
            <span className="material-symbols-outlined text-[18px]">settings</span>
          </button>
        </div>
      </div>

      {/* Session Expiry Non-Destructive Alert */}
      {sessionExpired && (
        <div
          role="alert"
          className="mt-space-md flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-surface-card px-space-lg py-space-md text-body-sm text-text-primary"
        >
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-accent-red" />
            Nothing Cloud session expired. Pending local edits remain safe in IndexedDB.
          </span>
          <a
            href="/login?expired=1"
            className="essential-focus rounded-full bg-text-primary px-4 py-1.5 font-label-btn text-label-btn text-on-primary"
          >
            Sign in again
          </a>
        </div>
      )}

      {/* Conflict Alert */}
      {conflictCards.length > 0 && (
        <div
          role="alert"
          className="mt-space-md flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-surface-card px-space-lg py-space-md text-body-sm text-text-primary"
        >
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-accent-red" />
            <span>
              {conflictCards.length} capture{conflictCards.length > 1 ? 's were' : ' was'} modified on
              your Nothing Phone while editing offline.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenNote(conflictCards[0].cardId)}
            className="essential-focus rounded-full bg-surface-subtle px-4 py-1.5 font-label-btn text-label-btn text-text-primary hover:bg-text-primary hover:text-on-primary"
          >
            Review conflict
          </button>
        </div>
      )}

      {/* Transient Sync Notice */}
      {syncError && !sessionExpired && conflictCards.length === 0 && (
        <div
          role="status"
          className="mt-space-md flex items-center justify-between gap-3 rounded-[24px] bg-surface-card px-space-lg py-3 text-body-sm text-text-secondary"
        >
          <span>{syncError}</span>
          <button
            type="button"
            onClick={() => void syncNow()}
            className="essential-focus shrink-0 rounded-full bg-surface-subtle px-3.5 py-1 font-label-btn text-text-primary"
          >
            Retry
          </button>
        </div>
      )}
    </header>
  );
}
