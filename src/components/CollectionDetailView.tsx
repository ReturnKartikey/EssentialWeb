'use client';

import React, { useMemo, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { CaptureCard } from '@/components/CaptureCard';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  matchesLibraryFilter,
  sortCards,
  type LibraryFilterKey,
  type SortOrder,
} from '@/lib/formatters';

interface CollectionDetailViewProps {
  collectionId: string;
  onBack: () => void;
  onOpenNote: (cardId: string) => void;
  onOpenAddItemsModal: () => void;
}

export function CollectionDetailView({
  collectionId,
  onBack,
  onOpenNote,
  onOpenAddItemsModal,
}: CollectionDetailViewProps) {
  const {
    cards,
    collections,
    toggleTodo,
    renameCollection,
    deleteCollection,
    trashCards,
    assignCollections,
  } = useSync();

  const collection = useMemo(
    () => collections.find((c) => c.collectionId === collectionId),
    [collectionId, collections]
  );

  const [filter, setFilter] = useState<LibraryFilterKey>('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [layout, setLayout] = useState<'masonry' | 'list'>('masonry');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const collectionCards = useMemo(() => {
    const active = cards.filter(
      (c) =>
        c.targetState === 0 &&
        (c.collectionId === collectionId || c.collectionIds?.includes(collectionId))
    );
    const filtered = active.filter((c) => matchesLibraryFilter(c, filter));
    return sortCards(filtered, sortOrder);
  }, [cards, collectionId, filter, sortOrder]);

  const handleToggleSelect = (cardId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim()) return;
    await renameCollection(collectionId, draftName.trim());
    setEditingName(false);
  };

  const handleShareCopy = async () => {
    if (!collection) return;
    const summaryText = [
      `# ${collection.name}`,
      '',
      ...collectionCards.map(
        (c) => `- ${c.title || 'Capture'}${c.summary ? `: ${c.summary}` : ''}`
      ),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleRemoveFromCollection = async () => {
    for (const id of Array.from(selectedIds)) {
      const card = cards.find((c) => c.cardId === id);
      if (!card) continue;
      const nextCols = (
        card.collectionIds || (card.collectionId ? [card.collectionId] : [])
      ).filter((cid) => cid !== collectionId);
      await assignCollections([id], nextCols);
    }
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  if (!collection) {
    return (
      <section className="mx-auto w-full max-w-[1120px] px-6 py-16 text-center lg:px-margin">
        <p className="font-body-md text-body-md text-text-secondary">Collection not found.</p>
        <button
          type="button"
          onClick={onBack}
          className="essential-focus mt-4 h-10 rounded-full bg-surface-card px-5 font-label-btn text-xs text-text-primary"
        >
          Back to Library
        </button>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-[1120px] px-6 pb-32 pt-space-lg lg:px-margin">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to collections"
        className="essential-focus mb-5 inline-flex items-center gap-2 rounded-full bg-surface-card px-4 py-1.5 font-section-label text-section-label uppercase text-text-secondary hover:bg-surface-subtle hover:text-text-primary"
      >
        <span className="material-symbols-outlined text-[15px]">arrow_back</span>
        <span>LIBRARY / COLLECTIONS</span>
      </button>

      <div className="mb-space-lg flex flex-wrap items-end justify-between gap-4">
        <div>
          {editingName ? (
            <form onSubmit={handleRenameSubmit} className="flex items-center gap-2">
              <label htmlFor="rename-collection-input" className="sr-only">
                Rename collection
              </label>
              <input
                id="rename-collection-input"
                type="text"
                autoFocus
                required
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="essential-focus h-[48px] rounded-full bg-surface-card px-5 font-headline-lg text-2xl text-text-primary"
              />
              <button
                type="submit"
                className="essential-focus h-11 rounded-full bg-text-primary px-5 font-label-btn text-xs text-on-primary"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingName(false)}
                className="essential-focus h-11 rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-primary"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-3">
              <h1 className="font-headline-lg text-headline-lg text-text-primary sm:font-headline-xl sm:text-headline-xl">
                {collection.name}
              </h1>
              <span className="rounded-full bg-surface-card px-3 py-1 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                {collectionCards.length}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-space-sm">
          <button
            type="button"
            onClick={onOpenAddItemsModal}
            className="essential-focus inline-flex h-9 items-center gap-1.5 rounded-full bg-text-primary px-4 font-label-btn text-xs text-on-primary active:scale-[0.98]"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
            <span>Add items</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDraftName(collection.name);
              setEditingName(true);
            }}
            className="essential-focus inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-card px-4 font-label-btn text-xs text-text-primary hover:bg-surface-subtle"
          >
            <span className="material-symbols-outlined text-[15px]">edit</span>
            <span>Rename</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShareCopy()}
            className="essential-focus inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-card px-4 font-label-btn text-xs text-text-primary hover:bg-surface-subtle"
          >
            <span className="material-symbols-outlined text-[15px]">
              {copiedShare ? 'check' : 'ios_share'}
            </span>
            <span>{copiedShare ? 'Copied summary' : 'Export'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectionMode((prev) => !prev);
              setSelectedIds(new Set());
            }}
            className={`essential-focus h-9 rounded-full px-4 font-label-btn text-xs ${
              selectionMode
                ? 'bg-text-primary text-on-primary'
                : 'bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
            }`}
          >
            {selectionMode ? 'Done' : 'Select'}
          </button>

          <button
            type="button"
            aria-label="Delete collection"
            onClick={() => setConfirmDeleteOpen(true)}
            className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-accent-red"
          >
            <span className="material-symbols-outlined text-[17px]">delete</span>
          </button>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="mb-space-lg flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar flex items-center gap-space-sm overflow-x-auto pb-space-xs">
          {(
            [
              ['ALL', 'All'],
              ['TEXT', 'Notes'],
              ['SCREENSHOT', 'Images'],
              ['AUDIO', 'Voice'],
              ['LINK', 'Links'],
              ['TODO', 'Tasks'],
            ] as Array<[LibraryFilterKey, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`essential-focus h-10 rounded-full px-space-md font-label-btn text-label-btn transition-colors ${
                filter === key
                  ? 'bg-text-primary text-on-primary'
                  : 'bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-space-sm">
          <div className="relative inline-flex items-center rounded-full bg-surface-card">
            <select
              aria-label="Sort collection items"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as SortOrder)}
              className="essential-focus h-9 cursor-pointer appearance-none rounded-full bg-transparent pl-3.5 pr-7 font-label-btn text-xs leading-9 text-text-secondary focus:text-text-primary"
            >
              <option value="newest" className="bg-surface-card text-text-primary">
                Newest
              </option>
              <option value="oldest" className="bg-surface-card text-text-primary">
                Oldest
              </option>
              <option value="updated" className="bg-surface-card text-text-primary">
                Updated
              </option>
            </select>
            <span
              aria-hidden="true"
              className="material-symbols-outlined pointer-events-none absolute right-2 text-[15px] text-text-tertiary"
            >
              expand_more
            </span>
          </div>

          <div className="flex rounded-full bg-surface-card p-1">
            <button
              type="button"
              aria-label="Grid layout"
              onClick={() => setLayout('masonry')}
              className={`essential-focus flex h-7 w-7 items-center justify-center rounded-full ${
                layout === 'masonry' ? 'bg-surface-subtle text-text-primary' : 'text-text-tertiary'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">grid_view</span>
            </button>
            <button
              type="button"
              aria-label="List layout"
              onClick={() => setLayout('list')}
              className={`essential-focus flex h-7 w-7 items-center justify-center rounded-full ${
                layout === 'list' ? 'bg-surface-subtle text-text-primary' : 'text-text-tertiary'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">view_list</span>
            </button>
          </div>
        </div>
      </div>

      {collectionCards.length === 0 ? (
        <div className="rounded-[28px] bg-surface-card px-6 py-16 text-center">
          <p className="font-headline-lg text-2xl text-text-primary">
            No captures in this collection yet
          </p>
          <button
            type="button"
            onClick={onOpenAddItemsModal}
            className="essential-focus mt-4 h-11 rounded-full bg-text-primary px-6 font-label-btn text-xs text-on-primary"
          >
            Add items from Library
          </button>
        </div>
      ) : layout === 'masonry' ? (
        <div className="columns-1 gap-gutter space-y-gutter sm:columns-2 lg:columns-4">
          {collectionCards.map((card) => (
            <CaptureCard
              key={card.cardId}
              card={card}
              layout="masonry"
              selectionMode={selectionMode}
              isSelected={selectedIds.has(card.cardId)}
              onToggleSelect={handleToggleSelect}
              onOpen={onOpenNote}
              onToggleTodo={(cid, eid) => void toggleTodo(cid, eid)}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-space-sm">
          {collectionCards.map((card) => (
            <CaptureCard
              key={card.cardId}
              card={card}
              layout="list"
              selectionMode={selectionMode}
              isSelected={selectedIds.has(card.cardId)}
              onToggleSelect={handleToggleSelect}
              onOpen={onOpenNote}
              onToggleTodo={(cid, eid) => void toggleTodo(cid, eid)}
            />
          ))}
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
          <div className="flex items-center gap-2 rounded-full bg-surface-subtle px-4 py-2">
            <span className="px-2 font-meta-mono text-meta-mono text-text-primary tabular-nums">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={() => void handleRemoveFromCollection()}
              className="essential-focus rounded-full bg-surface-card px-3.5 py-1.5 font-label-btn text-xs text-text-primary"
            >
              Remove from collection
            </button>
            <button
              type="button"
              onClick={async () => {
                await trashCards(Array.from(selectedIds));
                setSelectedIds(new Set());
                setSelectionMode(false);
              }}
              className="essential-focus rounded-full bg-accent-red/20 px-3.5 py-1.5 font-label-btn text-xs text-accent-red"
            >
              Move to trash
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`Delete "${collection.name}"?`}
        description="Your captures inside this collection will remain safely in your Library."
        confirmLabel="Delete collection"
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          await deleteCollection(collectionId);
          setConfirmDeleteOpen(false);
          onBack();
        }}
      />
    </section>
  );
}
