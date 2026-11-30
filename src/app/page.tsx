'use client';

import React, { useEffect, useState } from 'react';
import { SyncProvider, useSync } from '@/components/SyncProvider';
import { WorkspaceHeader } from '@/components/WorkspaceHeader';
import { FloatingDock } from '@/components/FloatingDock';
import { LibraryView } from '@/components/LibraryView';
import { ForYouView } from '@/components/ForYouView';
import { SearchOverlay } from '@/components/SearchOverlay';
import { EventsView } from '@/components/EventsView';
import { CollectionDetailView } from '@/components/CollectionDetailView';
import { NoteDetailView } from '@/components/NoteDetailView';
import { TrashView } from '@/components/TrashView';
import { TrashCleanupView } from '@/components/TrashCleanupView';
import { ProfileView } from '@/components/ProfileView';
import { PersonalInfoView } from '@/components/PersonalInfoView';
import { SettingsView } from '@/components/SettingsView';
import { LanguagePickerView } from '@/components/LanguagePickerView';
import { CreateNoteModal } from '@/components/CreateNoteModal';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { AddToCollectionSheet } from '@/components/AddToCollectionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';

type ActiveView =
  | { type: 'library' }
  | { type: 'for_you' }
  | { type: 'events' }
  | { type: 'collection'; collectionId: string }
  | { type: 'note'; cardId: string; returnTo?: ActiveView }
  | { type: 'trash' }
  | { type: 'trash_cleanup' }
  | { type: 'profile' }
  | { type: 'personal_info' }
  | { type: 'settings' }
  | { type: 'language' };

const FILTERS_STORAGE_KEY = 'essential_library_filters_enabled';

function WorkspaceSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-6 pt-8 lg:px-margin">
      <div className="mb-10 flex items-center justify-between">
        <div className="h-8 w-44 animate-pulse rounded-full bg-surface-card" />
        <div className="h-9 w-36 animate-pulse rounded-full bg-surface-card" />
      </div>
      <div className="mb-10 grid grid-cols-1 gap-gutter md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-[168px] animate-pulse rounded-[28px] bg-surface-card"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-gutter sm:grid-cols-2 lg:grid-cols-4">
        {[220, 280, 190, 260].map((h, i) => (
          <div
            key={i}
            style={{ height: `${h}px` }}
            className="animate-pulse rounded-[24px] bg-surface-card"
          />
        ))}
      </div>
    </div>
  );
}

function EssentialWorkspace() {
  const { user, authLoading, cards, pendingCount, conflictCards, sessionExpired, trashCards } =
    useSync();

  const [view, setView] = useState<ActiveView>({ type: 'library' });
  const [searchOpen, setSearchOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [taskModalState, setTaskModalState] = useState<{
    open: boolean;
    defaultIsEvent: boolean;
  }>({ open: false, defaultIsEvent: false });

  const [collectionSheetState, setCollectionSheetState] = useState<{
    open: boolean;
    cardIds: string[];
    targetCollectionId?: string | null;
  }>({ open: false, cardIds: [], targetCollectionId: null });

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingBulkTrashIds, setPendingBulkTrashIds] = useState<string[] | null>(null);

  const [filtersEnabled, setFiltersEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem(FILTERS_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  });

  const toggleFilters = () => {
    setFiltersEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(FILTERS_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  // Global keyboard shortcuts (⌘K / / -> Search, N -> New Capture, T -> New Task)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key.toLowerCase() === 'n' && !captureOpen && !taskModalState.open) {
        e.preventDefault();
        setCaptureOpen(true);
      } else if (e.key.toLowerCase() === 't' && !captureOpen && !taskModalState.open) {
        e.preventDefault();
        setTaskModalState({ open: true, defaultIsEvent: false });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [captureOpen, taskModalState.open]);

  if (authLoading || (!user && cards.length === 0)) {
    return (
      <main className="min-h-screen bg-canvas">
        <WorkspaceSkeleton />
      </main>
    );
  }

  const openNote = (cardId: string) => {
    setView({ type: 'note', cardId, returnTo: view });
  };

  const toggleSelectCard = (cardId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const dockTab =
    view.type === 'for_you' ? 'for_you' : view.type === 'library' ? 'library' : 'other';

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <WorkspaceHeader
        onOpenCapture={() => setCaptureOpen(true)}
        onOpenTask={() => setTaskModalState({ open: true, defaultIsEvent: false })}
        onOpenTrash={() => setView({ type: 'trash' })}
        onOpenSettings={() => setView({ type: 'settings' })}
        onOpenNote={openNote}
        showSelectionToggle={view.type === 'library'}
        selectionMode={selectionMode}
        onToggleSelectionMode={() => {
          setSelectionMode((prev) => !prev);
          setSelectedIds(new Set());
        }}
      />

      <main>
        {view.type === 'library' && (
          <LibraryView
            filtersEnabled={filtersEnabled}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelectCard}
            onClearSelection={() => {
              setSelectedIds(new Set());
              setSelectionMode(false);
            }}
            onSelectAll={(ids) => setSelectedIds(new Set(ids))}
            onOpenNote={openNote}
            onOpenCollection={(collectionId) => setView({ type: 'collection', collectionId })}
            onOpenAddToCollection={(cardIds) =>
              setCollectionSheetState({ open: true, cardIds, targetCollectionId: null })
            }
            onOpenCreateCapture={() => setCaptureOpen(true)}
            onRequestBulkTrash={(cardIds) => setPendingBulkTrashIds(cardIds)}
          />
        )}

        {view.type === 'for_you' && (
          <ForYouView
            onOpenNote={openNote}
            onOpenEvents={() => setView({ type: 'events' })}
            onOpenCreateTask={() => setTaskModalState({ open: true, defaultIsEvent: false })}
            onOpenCollection={(collectionId) => setView({ type: 'collection', collectionId })}
          />
        )}

        {view.type === 'events' && (
          <EventsView
            onBack={() => setView({ type: 'for_you' })}
            onOpenNote={openNote}
            onCreateEvent={() => setTaskModalState({ open: true, defaultIsEvent: true })}
          />
        )}

        {view.type === 'collection' && (
          <CollectionDetailView
            collectionId={view.collectionId}
            onBack={() => setView({ type: 'library' })}
            onOpenNote={openNote}
            onOpenAddItemsModal={() =>
              setCollectionSheetState({
                open: true,
                cardIds: [],
                targetCollectionId: view.collectionId,
              })
            }
          />
        )}

        {view.type === 'note' && (
          <NoteDetailView
            cardId={view.cardId}
            onBack={() => setView(view.returnTo || { type: 'library' })}
            onOpenCollection={(collectionId) => setView({ type: 'collection', collectionId })}
            onOpenAddToCollection={(cid) =>
              setCollectionSheetState({
                open: true,
                cardIds: [cid],
                targetCollectionId: null,
              })
            }
          />
        )}

        {view.type === 'trash' && (
          <TrashView
            onBack={() => setView({ type: 'library' })}
            onOpenCleanupSettings={() => setView({ type: 'trash_cleanup' })}
            onOpenCapture={() => setCaptureOpen(true)}
          />
        )}

        {view.type === 'trash_cleanup' && (
          <TrashCleanupView onBack={() => setView({ type: 'trash' })} />
        )}

        {view.type === 'profile' && (
          <ProfileView
            onBack={() => setView({ type: 'library' })}
            onOpenPersonalInfo={() => setView({ type: 'personal_info' })}
            onOpenSettings={() => setView({ type: 'settings' })}
          />
        )}

        {view.type === 'personal_info' && (
          <PersonalInfoView onBack={() => setView({ type: 'profile' })} />
        )}

        {view.type === 'settings' && (
          <SettingsView
            filtersEnabled={filtersEnabled}
            onToggleFilters={toggleFilters}
            onBack={() => setView({ type: 'library' })}
            onOpenProfile={() => setView({ type: 'profile' })}
            onOpenLanguagePicker={() => setView({ type: 'language' })}
            onOpenTrash={() => setView({ type: 'trash' })}
            onOpenEvents={() => setView({ type: 'events' })}
            onOpenTasks={() => setView({ type: 'for_you' })}
          />
        )}

        {view.type === 'language' && (
          <LanguagePickerView onBack={() => setView({ type: 'settings' })} />
        )}
      </main>

      <FloatingDock
        activeTab={dockTab}
        user={user}
        hasWarningDot={pendingCount > 0 || conflictCards.length > 0 || sessionExpired}
        onSelectForYou={() => setView({ type: 'for_you' })}
        onSelectLibrary={() => setView({ type: 'library' })}
        onOpenProfile={() => setView({ type: 'profile' })}
        onOpenSearch={() => setSearchOpen(true)}
      />

      {/* Global Modals & Overlays */}
      <SearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenNote={openNote}
      />

      <CreateNoteModal
        open={captureOpen}
        defaultCollectionId={view.type === 'collection' ? view.collectionId : ''}
        onClose={() => setCaptureOpen(false)}
      />

      <CreateTaskModal
        open={taskModalState.open}
        defaultIsEvent={taskModalState.defaultIsEvent}
        onClose={() => setTaskModalState({ open: false, defaultIsEvent: false })}
      />

      <AddToCollectionSheet
        open={collectionSheetState.open}
        cardIds={collectionSheetState.cardIds}
        targetCollectionId={collectionSheetState.targetCollectionId}
        onClose={() =>
          setCollectionSheetState({ open: false, cardIds: [], targetCollectionId: null })
        }
      />

      <ConfirmDialog
        open={Boolean(pendingBulkTrashIds)}
        title={`Move ${pendingBulkTrashIds?.length || 0} captures to Trash?`}
        description="Selected items will move to Trash across web and Nothing Phone and can be restored anytime."
        confirmLabel="Move to Trash"
        destructive
        onCancel={() => setPendingBulkTrashIds(null)}
        onConfirm={async () => {
          if (pendingBulkTrashIds) {
            await trashCards(pendingBulkTrashIds);
          }
          setPendingBulkTrashIds(null);
          setSelectedIds(new Set());
          setSelectionMode(false);
        }}
      />
    </div>
  );
}

export default function HomePage() {
  return (
    <SyncProvider>
      <EssentialWorkspace />
    </SyncProvider>
  );
}
