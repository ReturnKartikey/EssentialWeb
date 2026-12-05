'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { useScrollLock } from '@/lib/useScrollLock';

interface AddToCollectionSheetProps {
  open: boolean;
  cardIds: string[];
  targetCollectionId?: string | null;
  onClose: () => void;
}

export function AddToCollectionSheet({
  open,
  cardIds,
  targetCollectionId = null,
  onClose,
}: AddToCollectionSheetProps) {
  const { cards, collections, assignCollections, createCollection } = useSync();

  const isPickCardsMode = Boolean(targetCollectionId);
  const [search, setSearch] = useState('');
  const [selectedCols, setSelectedCols] = useState<Set<string>>(new Set());
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [newColName, setNewColName] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [prevOpen, setPrevOpen] = useState(false);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setSearch('');
    setShowCreate(false);
    setNewColName('');

    if (targetCollectionId) {
      const existingInCol = new Set(
        cards
          .filter(
            (c) =>
              c.targetState === 0 &&
              (c.collectionId === targetCollectionId ||
                c.collectionIds?.includes(targetCollectionId))
          )
          .map((c) => c.cardId)
      );
      setSelectedCardIds(existingInCol);
    } else if (cardIds.length === 1) {
      const target = cards.find((c) => c.cardId === cardIds[0]);
      const cols =
        target?.collectionIds && target.collectionIds.length > 0
          ? target.collectionIds
          : target?.collectionId
            ? [target.collectionId]
            : [];
      setSelectedCols(new Set(cols));
    } else {
      setSelectedCols(new Set());
    }
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, open, saving]);

  const activeCards = useMemo(
    () => cards.filter((c) => c.targetState === 0),
    [cards]
  );

  const filteredCollections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return collections;
    return collections.filter((c) => c.name.toLowerCase().includes(q));
  }, [collections, search]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeCards;
    return activeCards.filter(
      (c) =>
        c.title?.toLowerCase().includes(q) ||
        c.summary?.toLowerCase().includes(q) ||
        c.content?.toLowerCase().includes(q)
    );
  }, [activeCards, search]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      if (targetCollectionId) {
        for (const card of activeCards) {
          const existingCols =
            card.collectionIds && card.collectionIds.length > 0
              ? card.collectionIds
              : card.collectionId
                ? [card.collectionId]
                : [];
          const hasTarget = existingCols.includes(targetCollectionId);
          const shouldHaveTarget = selectedCardIds.has(card.cardId);
          if (hasTarget !== shouldHaveTarget) {
            const nextCols = shouldHaveTarget
              ? Array.from(new Set([...existingCols, targetCollectionId]))
              : existingCols.filter((id) => id !== targetCollectionId);
            await assignCollections([card.cardId], nextCols);
          }
        }
      } else {
        await assignCollections(cardIds, Array.from(selectedCols));
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCol = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    const created = await createCollection(trimmed);
    if (created) {
      setSelectedCols((prev) => {
        const next = new Set(prev);
        next.add(created.collectionId);
        return next;
      });
    }
    setNewColName('');
    setShowCreate(false);
  };

  const toggleCol = (id: string) => {
    setSelectedCols((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCard = (id: string) => {
    setSelectedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-canvas/90 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheet-collection-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="animate-essential-in flex max-h-[88vh] w-full max-w-xl flex-col rounded-t-[32px] bg-surface-card p-space-lg sm:rounded-[32px] sm:p-space-xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2
              id="sheet-collection-title"
              className="font-headline-lg text-2xl text-text-primary"
            >
              {isPickCardsMode ? 'Add captures to collection' : 'Add to collection'}
            </h2>
            <p className="mt-0.5 font-body-sm text-body-sm text-text-secondary">
              {isPickCardsMode
                ? 'Choose which Library captures belong in this space.'
                : `Organize ${cardIds.length} capture${cardIds.length === 1 ? '' : 's'} into collections.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="essential-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:text-text-primary"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="relative mb-4">
          <label htmlFor="sheet-search-input" className="sr-only">
            Filter items
          </label>
          <span className="material-symbols-outlined pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[18px] text-text-tertiary">
            search
          </span>
          <input
            id="sheet-search-input"
            type="search"
            spellCheck={false}
            placeholder={isPickCardsMode ? 'Search captures...' : 'Search collections...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="essential-focus h-[44px] w-full rounded-full bg-surface-subtle pl-11 pr-4 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
          />
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
          {isPickCardsMode ? (
            filteredCards.map((card) => {
              const checked = selectedCardIds.has(card.cardId);
              return (
                <button
                  key={card.cardId}
                  type="button"
                  onClick={() => toggleCard(card.cardId)}
                  className="essential-focus flex w-full items-center justify-between gap-3 rounded-[20px] bg-surface-container-low px-4 py-3 text-left transition-colors hover:bg-surface-subtle"
                >
                  <div className="min-w-0">
                    <p className="truncate font-body-md text-body-md text-text-primary">
                      {card.title || 'Untitled Capture'}
                    </p>
                    {card.summary && (
                      <p className="truncate font-body-sm text-body-sm text-text-secondary">
                        {card.summary}
                      </p>
                    )}
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] ${
                      checked
                        ? 'border-text-primary bg-text-primary text-canvas'
                        : 'border-text-tertiary'
                    }`}
                  >
                    {checked && (
                      <span className="material-symbols-outlined text-[13px]">check</span>
                    )}
                  </span>
                </button>
              );
            })
          ) : (
            <>
              {filteredCollections.map((col) => {
                const checked = selectedCols.has(col.collectionId);
                return (
                  <button
                    key={col.collectionId}
                    type="button"
                    onClick={() => toggleCol(col.collectionId)}
                    className="essential-focus flex w-full items-center justify-between rounded-[20px] bg-surface-container-low px-4 py-3.5 text-left transition-colors hover:bg-surface-subtle"
                  >
                    <div>
                      <p className="font-body-md text-body-md font-medium text-text-primary">
                        {col.name}
                      </p>
                      <p className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                        {col.cardCount ?? 0} captures
                      </p>
                    </div>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] ${
                        checked
                          ? 'border-text-primary bg-text-primary text-canvas'
                          : 'border-text-tertiary'
                      }`}
                    >
                      {checked && (
                        <span className="material-symbols-outlined text-[13px]">check</span>
                      )}
                    </span>
                  </button>
                );
              })}

              {showCreate ? (
                <form onSubmit={handleCreateCol} className="mt-2 flex items-center gap-2">
                  <label htmlFor="inline-col-create" className="sr-only">
                    New collection title
                  </label>
                  <input
                    id="inline-col-create"
                    type="text"
                    autoFocus
                    required
                    placeholder="Collection name..."
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    className="essential-focus h-11 flex-1 rounded-full bg-surface-subtle px-5 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
                  />
                  <button
                    type="submit"
                    className="essential-focus h-11 rounded-full bg-text-primary px-5 font-label-btn text-xs text-on-primary"
                  >
                    Add
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="essential-focus mt-2 flex w-full items-center gap-2 rounded-[20px] bg-surface-subtle/60 px-4 py-3 font-label-btn text-xs text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                  <span>Create new collection</span>
                </button>
              )}
            </>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-space-sm border-t border-surface-subtle pt-4">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="essential-focus h-11 rounded-full bg-surface-subtle px-5 font-label-btn text-xs text-text-secondary hover:text-text-primary"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="essential-focus h-11 rounded-full bg-text-primary px-6 font-label-btn text-xs text-on-primary active:scale-[0.98] disabled:opacity-50"
          >
            {saving
              ? 'Saving...'
              : isPickCardsMode
                ? `Save items (${selectedCardIds.size})`
                : `Save changes (${selectedCols.size})`}
          </button>
        </div>
      </div>
    </div>
  );
}
