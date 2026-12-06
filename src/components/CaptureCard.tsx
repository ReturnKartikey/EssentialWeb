'use client';

import React from 'react';
import type { Card } from '@/types';
import { MediaPreview } from '@/components/MediaPreview';
import {
  formatDurationMmSs,
  formatShortDate,
  getCardSourceBadge,
} from '@/lib/formatters';
import { resampleWaveformPeaks } from '@/lib/audio-analysis';
import { getSafeExternalUrl } from '@/lib/security';

interface CaptureCardProps {
  card: Card;
  selectionMode: boolean;
  isSelected: boolean;
  layout?: 'masonry' | 'list';
  onToggleSelect: (cardId: string) => void;
  onOpen: (cardId: string) => void;
  onToggleTodo: (cardId: string, eventId: string) => void;
}

export const CaptureCard = React.memo(function CaptureCard({
  card,
  selectionMode,
  isSelected,
  layout = 'masonry',
  onToggleSelect,
  onOpen,
  onToggleTodo,
}: CaptureCardProps) {
  const sourceBadge = getCardSourceBadge(card);
  const safeLink = getSafeExternalUrl(card.link?.url);
  const hasImage = Boolean(card.cachedImageUrl || card.imageUrl || card.link?.preview);
  const displayTodos = (card.events || []).slice(0, 3);
  const hasChecklist = displayTodos.length > 0 && card.type !== 'IMAGE';
  const hasStatusFlag = Boolean(card.conflict || card.pendingSync);

  const handleCardActivate = () => {
    if (selectionMode) {
      onToggleSelect(card.cardId);
    } else {
      onOpen(card.cardId);
    }
  };

  if (layout === 'list') {
    return (
      <article
        onClick={handleCardActivate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardActivate();
          }
        }}
        tabIndex={0}
        role="button"
        aria-pressed={selectionMode ? isSelected : undefined}
        className={`essential-focus group flex cursor-pointer items-center justify-between gap-space-md rounded-[24px] p-space-md transition-colors duration-200 active:scale-[0.99] ${
          isSelected
            ? 'bg-surface-subtle ring-1 ring-text-primary/50'
            : 'bg-surface-card hover:bg-surface-subtle'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3.5">
          {selectionMode && (
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] ${
                isSelected
                  ? 'border-text-primary bg-text-primary text-canvas'
                  : 'border-text-tertiary bg-transparent'
              }`}
            >
              {isSelected && <span className="material-symbols-outlined text-[15px]">check</span>}
            </span>
          )}

          {hasImage && (
            <MediaPreview
              card={card}
              compact
              className="h-14 w-14 shrink-0 rounded-[16px] bg-surface-subtle object-cover"
            />
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {card.conflict && <span className="h-2 w-2 shrink-0 rounded-full bg-accent-red" />}
              {!card.conflict && card.pendingSync && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-text-secondary" />
              )}
              <h4 className="truncate font-body-lg text-body-lg font-medium text-text-primary">
                {card.title || card.summary || 'Untitled Capture'}
              </h4>
            </div>
            {(card.summary || card.content || card.audio?.transcript) && (
              <p className="mt-1 truncate font-body-sm text-body-sm text-text-secondary">
                {card.summary || card.content || card.audio?.transcript}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3 font-meta-mono text-meta-mono text-text-tertiary tabular-nums">
          <span className="hidden rounded-full bg-surface-subtle px-space-sm py-1 text-badge-mono text-text-secondary sm:inline-block">
            {sourceBadge}
          </span>
          <span>{formatShortDate(card.createTime)}</span>
        </div>
      </article>
    );
  }

  // 1. Visual Image / Screenshot Card (Stitch code.html Captures 1-5 & 7: full-bleed 24px card)
  if (card.type === 'IMAGE' && hasImage && !hasChecklist) {
    return (
      <article
        onClick={handleCardActivate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardActivate();
          }
        }}
        tabIndex={0}
        role="button"
        aria-label={card.title || 'Image capture'}
        aria-pressed={selectionMode ? isSelected : undefined}
        className={`essential-focus capture-item group relative break-inside-avoid cursor-pointer overflow-hidden rounded-[24px] bg-surface-card transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99] ${
          isSelected ? 'ring-2 ring-text-primary' : ''
        }`}
      >
        <div className="relative w-full">
          <MediaPreview
            card={card}
            alt={card.title || 'Captured screenshot'}
            className="block h-auto w-full object-cover"
          />

          {(selectionMode || hasStatusFlag) && (
            <div className="absolute right-3 top-3 flex items-center gap-2">
              {card.conflict && (
                <span className="rounded-full bg-canvas/85 px-2.5 py-0.5 font-meta-mono text-badge-mono text-accent-red">
                  CONFLICT
                </span>
              )}
              {!card.conflict && card.pendingSync && (
                <span className="rounded-full bg-canvas/85 px-2.5 py-0.5 font-meta-mono text-badge-mono text-text-primary">
                  QUEUED
                </span>
              )}
              {selectionMode && (
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-[6px] border-[1.5px] ${
                    isSelected
                      ? 'border-text-primary bg-text-primary text-canvas'
                      : 'border-text-tertiary bg-canvas/70'
                  }`}
                >
                  {isSelected && (
                    <span className="material-symbols-outlined text-[14px]">check</span>
                  )}
                </span>
              )}
            </div>
          )}
        </div>
      </article>
    );
  }

  // 2. Link / Saved Article Card (Stitch code.html Capture 8)
  if (card.type === 'LINK' && !hasImage) {
    const domain =
      card.link?.domain ||
      card.link?.siteName ||
      (safeLink ? new URL(safeLink).hostname.replace(/^www\./, '') : 'WEB');

    return (
      <article
        onClick={handleCardActivate}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardActivate();
          }
        }}
        tabIndex={0}
        role="button"
        aria-pressed={selectionMode ? isSelected : undefined}
        className={`essential-focus capture-item group relative break-inside-avoid cursor-pointer overflow-hidden rounded-[24px] bg-surface-card transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99] ${
          isSelected ? 'ring-2 ring-text-primary' : ''
        }`}
      >
        <div className="flex flex-col gap-space-md p-space-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="font-meta-mono text-meta-mono text-text-tertiary uppercase">
              {sourceBadge} · {formatShortDate(card.createTime)}
            </span>
            {selectionMode ? (
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] ${
                  isSelected
                    ? 'border-text-primary bg-text-primary text-canvas'
                    : 'border-text-tertiary bg-transparent'
                }`}
              >
                {isSelected && <span className="material-symbols-outlined text-[14px]">check</span>}
              </span>
            ) : card.conflict ? (
              <span className="h-2 w-2 rounded-full bg-accent-red" />
            ) : null}
          </div>

          <h4 className="font-body-lg text-body-lg font-medium text-text-primary">
            {card.title || card.link?.title || safeLink || 'Saved link'}
          </h4>

          {card.summary && (
            <p className="line-clamp-3 font-body-sm text-body-sm text-text-secondary">
              {card.summary}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-space-sm">
            {safeLink ? (
              <a
                href={safeLink}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="essential-focus rounded-full bg-surface-subtle px-space-sm py-1 font-meta-mono text-badge-mono text-text-secondary hover:text-text-primary"
              >
                {domain}
              </a>
            ) : (
              <span className="rounded-full bg-surface-subtle px-space-sm py-1 font-meta-mono text-badge-mono text-text-secondary">
                {domain}
              </span>
            )}
          </div>
        </div>
      </article>
    );
  }

  // 3. Editorial Note / Voice / Task Card (Stitch code.html Capture 6 & DESIGN.md)
  return (
    <article
      onClick={handleCardActivate}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleCardActivate();
        }
      }}
      tabIndex={0}
      role="button"
      aria-pressed={selectionMode ? isSelected : undefined}
      className={`essential-focus capture-item group relative break-inside-avoid cursor-pointer overflow-hidden rounded-[24px] bg-surface-card transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99] ${
        isSelected ? 'ring-2 ring-text-primary' : ''
      }`}
    >
      {hasImage && (
        <div className="overflow-hidden">
          <MediaPreview card={card} className="block h-auto max-h-64 w-full object-cover" />
        </div>
      )}

      <div className="flex flex-col gap-space-sm p-space-lg">
        <div className="flex items-center justify-between gap-2">
          <span className="font-meta-mono text-meta-mono text-text-tertiary tabular-nums">
            {sourceBadge} · {formatShortDate(card.createTime)}
          </span>
          <div className="flex items-center gap-2">
            {card.aiPending && (
              <span className="rounded-full bg-surface-subtle px-2 py-0.5 font-meta-mono text-[10px] text-text-secondary">
                AI
              </span>
            )}
            {(card.conflict || (card.events && card.events.some((e) => e.check === 0))) && (
              <span className="h-2 w-2 rounded-full bg-accent-red" />
            )}
            {!card.conflict && card.pendingSync && (
              <span className="h-2 w-2 rounded-full bg-text-secondary" />
            )}
            {selectionMode && (
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-[6px] border-[1.5px] ${
                  isSelected
                    ? 'border-text-primary bg-text-primary text-canvas'
                    : 'border-text-tertiary bg-transparent'
                }`}
              >
                {isSelected && <span className="material-symbols-outlined text-[14px]">check</span>}
              </span>
            )}
          </div>
        </div>

        {/* Voice Waveform Inset Block */}
        {card.type === 'AUDIO' && (
          <div className="my-1 flex items-center justify-between rounded-[16px] bg-surface-subtle px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-text-primary text-canvas">
                <span className="material-symbols-outlined material-symbols-filled text-[16px]">
                  play_arrow
                </span>
              </span>
              <div className="flex h-4 items-center gap-[3px]" aria-hidden="true">
                {resampleWaveformPeaks(card.audio?.peaks, 14).map((peak, i) => (
                  <span
                    key={i}
                    className="w-[2.5px] rounded-full bg-text-secondary"
                    style={{ height: `${Math.max(3, Math.round(peak * 16))}px` }}
                  />
                ))}
              </div>
            </div>
            <span className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
              {formatDurationMmSs(card.audio?.duration)}
            </span>
          </div>
        )}

        {card.title && (
          <h4 className="font-display-serif text-display-serif text-text-primary">
            {card.title}
          </h4>
        )}

        {(card.summary || card.content || card.audio?.transcript) && (
          <p className="line-clamp-4 font-body-sm text-body-sm text-text-secondary">
            {card.summary || card.content || card.audio?.transcript}
          </p>
        )}

        {/* Inline Task Checkboxes */}
        {displayTodos.length > 0 && (
          <ul className="mt-1 space-y-2 border-t border-surface-subtle pt-3">
            {displayTodos.map((ev) => (
              <li key={ev.eventId} className="flex items-start gap-2.5">
                <button
                  type="button"
                  aria-label={`${ev.check === 1 ? 'Mark undone' : 'Complete task'}: ${ev.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleTodo(card.cardId, ev.eventId);
                  }}
                  className={`essential-focus mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] transition-colors ${
                    ev.check === 1
                      ? 'border-text-primary bg-text-primary text-canvas'
                      : 'border-text-tertiary bg-transparent hover:border-text-secondary'
                  }`}
                >
                  {ev.check === 1 && (
                    <span className="material-symbols-outlined text-[13px]">check</span>
                  )}
                </button>
                <span
                  className={`font-body-sm text-body-sm ${
                    ev.check === 1 ? 'text-text-tertiary line-through' : 'text-text-primary'
                  }`}
                >
                  {ev.title}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
});
