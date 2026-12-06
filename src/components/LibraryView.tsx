'use client';

import React, { useMemo, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { CaptureCard } from '@/components/CaptureCard';
import { MediaPreview } from '@/components/MediaPreview';
import { SortMenu } from '@/components/SortMenu';
import {
  matchesLibraryFilter,
  sortCards,
  type LibraryFilterKey,
  type SortOrder,
} from '@/lib/formatters';

interface LibraryViewProps {
  filtersEnabled: boolean;
  activeFilter: LibraryFilterKey;
  selectedTag: string | null;
  sortOrder: SortOrder;
  onChangeFilter: (filter: LibraryFilterKey) => void;
  onChangeSelectedTag: React.Dispatch<React.SetStateAction<string | null>>;
  onChangeSortOrder: (sort: SortOrder) => void;
  selectionMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (cardId: string) => void;
  onClearSelection: () => void;
  onOpenNote: (cardId: string) => void;
  onOpenCollection: (collectionId: string) => void;
  onOpenAddToCollection: (cardIds: string[]) => void;
  onOpenCreateCapture: () => void;
  onRequestBulkTrash: (cardIds: string[]) => void;
}

const FILTER_DEFS: Array<{ key: LibraryFilterKey; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'TEXT', label: 'Notes' },
  { key: 'SCREENSHOT', label: 'Screenshots' },
  { key: 'CAMERA', label: 'Camera' },
  { key: 'AUDIO', label: 'Voice' },
  { key: 'LINK', label: 'Links' },
  { key: 'TODO', label: 'Tasks' },
];

export const LibraryView = React.memo(function LibraryView({
  filtersEnabled,
  activeFilter,
  selectedTag,
  sortOrder,
  onChangeFilter,
  onChangeSelectedTag,
  onChangeSortOrder,
  selectionMode,
  selectedIds,
  onToggleSelect,
  onClearSelection,
  onOpenNote,
  onOpenCollection,
  onOpenAddToCollection,
  onOpenCreateCapture,
  onRequestBulkTrash,
}: LibraryViewProps) {
  const { cards, collections, toggleTodo, createCollection } = useSync();

  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [creatingCol, setCreatingCol] = useState(false);

  const activeCards = useMemo(
    () => cards.filter((c) => c.targetState === 0),
    [cards]
  );

  const filterCounts = useMemo(() => {
    const counts = new Map<LibraryFilterKey, number>();
    for (const def of FILTER_DEFS) {
      counts.set(
        def.key,
        activeCards.filter((c) => matchesLibraryFilter(c, def.key)).length
      );
    }
    return counts;
  }, [activeCards]);

  const availableTags = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const card of activeCards) {
      const seenInCard = new Set<string>();
      for (const rawTag of card.tags || []) {
        const label = rawTag.trim().replace(/^#+/, '').trim();
        const key = label.toLowerCase();
        if (!key || seenInCard.has(key)) continue;
        seenInCard.add(key);
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { key, label, count: 1 });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label)
    );
  }, [activeCards]);

  const displayedCards = useMemo(() => {
    const filtered = filtersEnabled
      ? activeCards.filter((c) => {
          if (!matchesLibraryFilter(c, activeFilter)) return false;
          if (!selectedTag) return true;
          return (c.tags || []).some(
            (t) => t.trim().replace(/^#+/, '').toLowerCase() === selectedTag
          );
        })
      : activeCards;
    return sortCards(filtered, sortOrder);
  }, [activeCards, activeFilter, filtersEnabled, selectedTag, sortOrder]);

  const { collectionThumbnails, collectionCounts } = useMemo(() => {
    const thumbMap = new Map<string, (typeof activeCards)[number]>();
    const countMap = new Map<string, number>();
    const cardById = new Map(activeCards.map((c) => [c.cardId, c]));
    const colById = new Map(collections.map((col) => [col.collectionId, col]));

    for (const col of collections) {
      if (col.coverCardId && cardById.has(col.coverCardId)) {
        thumbMap.set(col.collectionId, cardById.get(col.coverCardId)!);
      }
    }

    for (const c of activeCards) {
      const colIds =
        c.collectionIds && c.collectionIds.length > 0
          ? Array.from(new Set(c.collectionIds))
          : c.collectionId
            ? [c.collectionId]
            : [];
      for (const cid of colIds) {
        countMap.set(cid, (countMap.get(cid) || 0) + 1);
        const colObj = colById.get(cid);
        if (colObj?.coverCardId && cardById.has(colObj.coverCardId)) continue;
        if (
          !thumbMap.has(cid) ||
          ((c.imageUrl || c.cachedImageUrl) &&
            !(thumbMap.get(cid)?.imageUrl || thumbMap.get(cid)?.cachedImageUrl))
        ) {
          thumbMap.set(cid, c);
        }
      }
    }
    return { collectionThumbnails: thumbMap, collectionCounts: countMap };
  }, [activeCards, collections]);

  const handleCreateCollectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    setCreatingCol(true);
    await createCollection(trimmed);
    setNewColName('');
    setShowNewCollection(false);
    setCreatingCol(false);
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1120px] px-4 pb-32 pt-5 sm:px-6 sm:pt-space-lg lg:px-margin">
      <div className="flex w-full min-w-0 flex-col gap-space-xl">
        {/* COLLECTIONS SECTION (Stitch code.html lines 6-24) */}
        <section className="flex w-full flex-col gap-space-md">
          <div className="flex w-full items-center justify-between">
            <h2 className="font-section-label text-section-label uppercase tracking-widest text-text-secondary">
              COLLECTIONS
            </h2>
            <button
              type="button"
              aria-label="Create new collection"
              onClick={() => setShowNewCollection((prev) => !prev)}
              className="essential-focus flex h-8 w-8 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-card hover:text-text-primary"
            >
              <span className="material-symbols-outlined text-[20px]">
                {showNewCollection ? 'close' : 'add'}
              </span>
            </button>
          </div>

          {showNewCollection && (
            <form
              onSubmit={handleCreateCollectionSubmit}
              className="animate-essential-in flex flex-wrap items-center gap-space-sm rounded-[24px] bg-surface-card p-3"
            >
              <label htmlFor="new-collection-input" className="sr-only">
                Collection name
              </label>
              <input
                id="new-collection-input"
                type="text"
                required
                autoFocus
                maxLength={48}
                placeholder="Collection title..."
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                className="essential-focus h-[44px] w-full min-w-0 flex-1 rounded-full bg-surface-subtle px-5 text-base text-text-primary placeholder-text-tertiary sm:w-auto sm:min-w-[200px] sm:text-body-md"
              />
              <button
                type="submit"
                disabled={creatingCol || !newColName.trim()}
                className="essential-focus h-[44px] rounded-full bg-text-primary px-5 font-label-btn text-label-btn text-canvas disabled:opacity-45"
              >
                {creatingCol ? 'Creating...' : 'Create'}
              </button>
            </form>
          )}

          {collections.length === 0 ? (
            <div className="rounded-[28px] bg-surface-card p-space-lg text-body-sm text-text-secondary">
              No collections yet. Click + to group captures.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-gutter md:grid-cols-2 lg:grid-cols-3">
              {collections.map((col) => {
                const thumbCard = collectionThumbnails.get(col.collectionId);
                return (
                  <button
                    key={col.collectionId}
                    type="button"
                    onClick={() => onOpenCollection(col.collectionId)}
                    className="essential-focus group flex w-full items-stretch justify-between gap-space-md rounded-[24px] bg-surface-card p-4 text-left transition-colors duration-200 hover:bg-surface-subtle active:scale-[0.99] sm:rounded-[28px] sm:p-space-lg"
                  >
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 py-0.5">
                      <span className="font-meta-mono text-meta-mono leading-none text-text-secondary tabular-nums">
                        {collectionCounts.get(col.collectionId) ?? col.cardCount ?? 0}
                      </span>
                      <h3 className="line-clamp-3 overflow-hidden font-headline-lg text-[24px] leading-[29px] text-text-primary sm:text-[26px] sm:leading-[31px]">
                        {col.name}
                      </h3>
                    </div>

                    <div className="relative h-28 w-24 shrink-0 overflow-hidden rounded-[16px] bg-surface-subtle sm:h-32 sm:w-28">
                      {thumbCard ? (
                        <MediaPreview
                          card={thumbCard}
                          compact
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-text-tertiary">
                          <span className="material-symbols-outlined text-[24px]">
                            folder_open
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* CAPTURES SECTION (Stitch code.html lines 26-116) */}
        <section className="flex w-full flex-col gap-space-md">
          <div className="flex w-full items-center justify-between">
            <h2 className="font-section-label text-section-label uppercase tracking-widest text-text-secondary">
              CAPTURES
            </h2>

            <SortMenu
              value={sortOrder}
              onChange={onChangeSortOrder}
              ariaLabel="Sort captures"
              size="sm"
            />
          </div>

          {/* Filter Chips & Synced Phone Tags */}
          {filtersEnabled && (
            <div
              id="library-filters"
              role="tablist"
              aria-label="Filter captures"
              className="no-scrollbar -mx-4 flex items-center gap-space-sm overflow-x-auto px-4 pb-space-xs sm:mx-0 sm:px-0"
            >
              {FILTER_DEFS.map((f) => {
                const count = filterCounts.get(f.key) || 0;
                const isActive =
                  f.key === 'ALL'
                    ? activeFilter === 'ALL' && !selectedTag
                    : activeFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      onChangeFilter(f.key);
                      if (f.key === 'ALL') onChangeSelectedTag(null);
                    }}
                    className={`essential-focus flex h-10 shrink-0 items-center justify-center rounded-full px-space-md font-label-btn text-label-btn transition-colors ${
                      isActive
                        ? 'gap-space-xs bg-text-primary text-on-primary'
                        : 'gap-1.5 bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
                    }`}
                  >
                    <span className="leading-none">{f.label}</span>
                    {f.key !== 'ALL' && (
                      <sup
                        className={`relative -top-1 font-meta-mono text-badge-mono leading-none tabular-nums ${
                          isActive ? 'text-on-primary' : 'text-text-tertiary'
                        }`}
                      >
                        {count}
                      </sup>
                    )}
                  </button>
                );
              })}

              {availableTags.length > 0 && (
                <>
                  <span
                    aria-hidden="true"
                    className="mx-1 h-5 w-px shrink-0 bg-outline-variant"
                  />
                  {availableTags.map((tag) => {
                    const isTagActive = selectedTag === tag.key;
                    return (
                      <button
                        key={`tag-${tag.key}`}
                        type="button"
                        role="tab"
                        aria-selected={isTagActive}
                        onClick={() =>
                          onChangeSelectedTag((prev) => (prev === tag.key ? null : tag.key))
                        }
                        className={`essential-focus flex h-10 shrink-0 items-center justify-center rounded-full px-space-md font-label-btn text-label-btn transition-colors ${
                          isTagActive
                            ? 'gap-space-xs bg-text-primary text-on-primary'
                            : 'gap-1.5 bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
                        }`}
                      >
                        <span className="leading-none">#{tag.label}</span>
                        <sup
                          className={`relative -top-1 font-meta-mono text-badge-mono leading-none tabular-nums ${
                            isTagActive ? 'text-on-primary' : 'text-text-tertiary'
                          }`}
                        >
                          {tag.count}
                        </sup>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* 4-Column Masonry Grid (Stitch code.html line 56) */}
          {displayedCards.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[28px] bg-surface-card px-6 py-20 text-center">
              <p className="font-headline-lg text-headline-lg text-text-primary">
                Nothing here yet
              </p>
              <p className="mt-2 max-w-sm font-body-sm text-body-sm text-text-secondary">
                Capture a note, screenshot, voice recording, or link to populate your Essential
                Space.
              </p>
              <button
                type="button"
                onClick={onOpenCreateCapture}
                className="essential-focus mt-6 h-12 rounded-full bg-text-primary px-6 font-label-btn text-label-btn text-canvas"
              >
                Capture something
              </button>
            </div>
          ) : (
            <div
              id="captures-masonry"
              className="columns-1 gap-gutter space-y-gutter sm:columns-2 lg:columns-4"
            >
              {displayedCards.map((card) => (
                <CaptureCard
                  key={card.cardId}
                  card={card}
                  selectionMode={selectionMode}
                  isSelected={selectedIds.has(card.cardId)}
                  onToggleSelect={onToggleSelect}
                  onOpen={onOpenNote}
                  onToggleTodo={(cid, eid) => void toggleTodo(cid, eid)}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bulk Selection Action Bar */}
      {selectedIds.size > 0 && (
        <div
          role="region"
          aria-label="Bulk selection actions"
          className="animate-essential-in fixed inset-x-0 bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+4.5rem))] z-40 flex justify-center px-3 sm:bottom-24 sm:px-4"
        >
          <div className="flex max-w-full flex-wrap items-center justify-center gap-space-sm rounded-[24px] bg-surface-subtle px-space-md py-2 sm:rounded-full">
            <span className="px-2 font-meta-mono text-meta-mono text-text-primary tabular-nums">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={() => onOpenAddToCollection(Array.from(selectedIds))}
              className="essential-focus rounded-full bg-surface-card px-3.5 py-1.5 font-label-btn text-xs text-text-primary hover:bg-canvas"
            >
              Add to collection
            </button>
            <button
              type="button"
              onClick={() => onRequestBulkTrash(Array.from(selectedIds))}
              className="essential-focus rounded-full bg-accent-red/20 px-3.5 py-1.5 font-label-btn text-xs text-accent-red hover:bg-accent-red hover:text-text-primary"
            >
              Move to trash
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Clear selection"
              className="essential-focus rounded-full p-1 text-text-secondary hover:text-text-primary"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
