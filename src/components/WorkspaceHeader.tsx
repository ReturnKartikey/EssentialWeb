'use client';

import React from 'react';
import { useSync } from '@/components/SyncProvider';
import { formatRelativeTime } from '@/lib/formatters';

interface WorkspaceHeaderProps {
  onOpenCapture: () => void;
  onOpenNote: (cardId: string) => void;
  showPrimaryActions?: boolean;
  selectionMode?: boolean;
  onToggleSelectionMode?: () => void;
  showSelectionToggle?: boolean;
}

export function WorkspaceHeader({
  onOpenCapture,
  onOpenNote,
  showPrimaryActions = true,
  selectionMode = false,
  onToggleSelectionMode,
  showSelectionToggle = false,
}: WorkspaceHeaderProps) {
  const {
    user,
    syncState,
    syncError,
    lastSyncTime,
    isOnline,
    pendingCount,
    conflictCards,
    sessionExpired,
    syncNow,
  } = useSync();

  const showConditionalSyncPill = Boolean(
    user &&
      !user.isDemo &&
      (syncState === 'syncing' ||
        syncState === 'error' ||
        !isOnline ||
        pendingCount > 0 ||
        conflictCards.length > 0)
  );

  const hasAlerts =
    sessionExpired ||
    conflictCards.length > 0 ||
    Boolean(syncError && !sessionExpired && conflictCards.length === 0);

  if (!showPrimaryActions && !showConditionalSyncPill && !hasAlerts) {
    return null;
  }

  const statusLabel =
    !isOnline || syncState === 'offline'
      ? `Offline${pendingCount > 0 ? ` · ${pendingCount} queued` : ''}`
      : syncState === 'syncing'
        ? 'Syncing...'
        : conflictCards.length > 0
          ? `${conflictCards.length} conflict`
          : pendingCount > 0
            ? `${pendingCount} pending`
            : `Synced · ${formatRelativeTime(lastSyncTime)}`;

  return (
    <header className="mx-auto w-full max-w-[1120px] px-6 pt-5 lg:px-margin">
      {(showPrimaryActions || showConditionalSyncPill) && (
        <div
          className={`flex flex-wrap items-center gap-space-sm ${
            showConditionalSyncPill ? 'justify-between' : 'justify-end'
          }`}
        >
          {/* Left: Conditional Sync Status Capsule (only shown when syncing, offline, queued, or conflicted) */}
          {showConditionalSyncPill && (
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
                      : 'bg-text-secondary'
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
          )}

          {/* Right: Softly aligned Select & + Capture pills */}
          {showPrimaryActions && (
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
                onClick={onOpenCapture}
                className="essential-focus inline-flex h-9 items-center gap-1.5 rounded-full bg-text-primary px-4 font-label-btn text-label-btn text-on-primary transition-transform duration-150 active:scale-[0.98]"
              >
                <span className="material-symbols-outlined text-[17px]">add</span>
                <span>Capture</span>
              </button>
            </div>
          )}
        </div>
      )}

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
