'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { EssentialWebPrivacyView } from '@/components/EssentialWebPrivacyView';
import { CreateNoteModal } from '@/components/CreateNoteModal';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { AddToCollectionSheet } from '@/components/AddToCollectionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { LibraryFilterKey, SortOrder } from '@/lib/formatters';
import {
  parseWorkspaceUrl,
  serializeWorkspaceView,
  type ActiveView,
} from '@/lib/workspace-url';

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
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilterKey>('ALL');
  const [libraryTag, setLibraryTag] = useState<string | null>(null);
  const [librarySortOrder, setLibrarySortOrder] = useState<SortOrder>('newest');

  const savedScrollByUrlRef = useRef<Map<string, number>>(new Map());
  const pendingScrollRestoreRef = useRef<number | null>(null);
  const pendingScrollResetRef = useRef(false);

  const toggleFilters = () => {
    setFiltersEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(FILTERS_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  // Synchronize initial view from URL query parameters and handle browser Back/Forward
  useEffect(() => {
    let active = true;
    const initial = parseWorkspaceUrl(window.location.search);
    const normalized = serializeWorkspaceView(initial);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (normalized !== currentUrl) {
      window.history.replaceState({ essentialView: initial }, '', normalized);
    }
    queueMicrotask(() => {
      if (active) setView(initial);
    });

    const onPopState = () => {
      const parsed = parseWorkspaceUrl(window.location.search);
      const targetUrl = serializeWorkspaceView(parsed);
      const savedY = savedScrollByUrlRef.current.get(targetUrl);
      if (savedY !== undefined) {
        pendingScrollRestoreRef.current = savedY;
        pendingScrollResetRef.current = false;
      } else {
        pendingScrollRestoreRef.current = null;
      }
      setView(parsed);
      setSelectionMode(false);
      setSelectedIds(new Set());
      setSearchOpen(false);
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      active = false;
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const saveCurrentScroll = useCallback((currentView: ActiveView) => {
    if (typeof window !== 'undefined') {
      savedScrollByUrlRef.current.set(serializeWorkspaceView(currentView), window.scrollY);
    }
  }, []);

  const navigateTo = useCallback(
    (nextView: ActiveView, options?: { replace?: boolean; restoreScroll?: boolean }) => {
      const nextUrl = serializeWorkspaceView(nextView);
      if (options?.restoreScroll) {
        const savedY = savedScrollByUrlRef.current.get(nextUrl);
        pendingScrollRestoreRef.current = savedY ?? 0;
        pendingScrollResetRef.current = false;
      } else {
        pendingScrollRestoreRef.current = null;
        pendingScrollResetRef.current = true;
      }

      setView(nextView);
      if (nextView.type !== 'library') {
        setSelectionMode(false);
        setSelectedIds(new Set());
      }
      if (typeof window !== 'undefined') {
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (nextUrl !== currentUrl) {
          if (options?.replace) {
            window.history.replaceState({ essentialView: nextView }, '', nextUrl);
          } else {
            window.history.pushState({ essentialView: nextView }, '', nextUrl);
          }
        }
      }
    },
    []
  );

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

  const viewTransitionKey =
    view.type === 'note'
      ? `note:${view.cardId}`
      : view.type === 'collection'
        ? `collection:${view.collectionId}`
        : view.type;
  const isWorkspaceReady = !authLoading && (Boolean(user) || cards.length > 0);

  useEffect(() => {
    if (typeof window === 'undefined' || !isWorkspaceReady) return;
    if (pendingScrollRestoreRef.current !== null) {
      const targetY = pendingScrollRestoreRef.current;
      pendingScrollRestoreRef.current = null;
      const raf = window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: 'auto' });
      });
      return () => window.cancelAnimationFrame(raf);
    }
    if (pendingScrollResetRef.current) {
      pendingScrollResetRef.current = false;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [viewTransitionKey, isWorkspaceReady]);

  if (!isWorkspaceReady) {
    return (
      <main className="min-h-screen bg-canvas">
        <WorkspaceSkeleton />
      </main>
    );
  }

  const openNote = (cardId: string) => {
    saveCurrentScroll(view);
    navigateTo({ type: 'note', cardId, returnTo: view });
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
  const showPrimaryChrome = view.type === 'library' || view.type === 'for_you';

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-canvas text-ink-primary">
      <WorkspaceHeader
        showPrimaryActions={showPrimaryChrome}
        onOpenCapture={() => setCaptureOpen(true)}
        onOpenNote={openNote}
        showSelectionToggle={view.type === 'library'}
        selectionMode={selectionMode}
        onToggleSelectionMode={() => {
          setSelectionMode((prev) => !prev);
          setSelectedIds(new Set());
        }}
      />

      <main className="min-w-0 w-full">
        <div
          className={view.type === 'library' ? 'animate-view-enter block' : 'hidden'}
          aria-hidden={view.type !== 'library'}
        >
          <LibraryView
            filtersEnabled={filtersEnabled}
            activeFilter={libraryFilter}
            selectedTag={libraryTag}
            sortOrder={librarySortOrder}
            onChangeFilter={setLibraryFilter}
            onChangeSelectedTag={setLibraryTag}
            onChangeSortOrder={setLibrarySortOrder}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelectCard}
            onClearSelection={() => {
              setSelectedIds(new Set());
              setSelectionMode(false);
            }}
            onOpenNote={openNote}
            onOpenCollection={(collectionId) => {
              saveCurrentScroll(view);
              navigateTo({ type: 'collection', collectionId });
            }}
            onOpenAddToCollection={(cardIds) =>
              setCollectionSheetState({ open: true, cardIds, targetCollectionId: null })
            }
            onOpenCreateCapture={() => setCaptureOpen(true)}
            onRequestBulkTrash={(cardIds) => setPendingBulkTrashIds(cardIds)}
          />
        </div>

        <div
          className={view.type === 'for_you' ? 'animate-view-enter block' : 'hidden'}
          aria-hidden={view.type !== 'for_you'}
        >
          <ForYouView
            onOpenNote={openNote}
            onOpenEvents={() => {
              saveCurrentScroll(view);
              navigateTo({ type: 'events' });
            }}
            onOpenCreateTask={() => setTaskModalState({ open: true, defaultIsEvent: false })}
            onOpenCollection={(collectionId) => {
              saveCurrentScroll(view);
              navigateTo({ type: 'collection', collectionId });
            }}
          />
        </div>

        {view.type !== 'library' && view.type !== 'for_you' && (
          <div key={viewTransitionKey} className="animate-view-enter">

        {view.type === 'events' && (
          <EventsView
            onBack={() => navigateTo({ type: 'for_you' }, { restoreScroll: true })}
            onOpenNote={openNote}
            onCreateEvent={() => setTaskModalState({ open: true, defaultIsEvent: true })}
          />
        )}

        {view.type === 'collection' && (
          <CollectionDetailView
            collectionId={view.collectionId}
            onBack={() => navigateTo({ type: 'library' }, { restoreScroll: true })}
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
            onBack={() => navigateTo(view.returnTo || { type: 'library' }, { restoreScroll: true })}
            onOpenCollection={(collectionId) => navigateTo({ type: 'collection', collectionId })}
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
            onBack={() => navigateTo({ type: 'profile' })}
            onOpenCleanupSettings={() => navigateTo({ type: 'trash_cleanup' })}
            onOpenCapture={() => setCaptureOpen(true)}
          />
        )}

        {view.type === 'trash_cleanup' && (
          <TrashCleanupView onBack={() => navigateTo({ type: 'trash' })} />
        )}

        {view.type === 'profile' && (
          <ProfileView
            onOpenPersonalInfo={() => navigateTo({ type: 'personal_info' })}
            onOpenSettings={() => navigateTo({ type: 'settings' })}
            onOpenTrash={() => navigateTo({ type: 'trash' })}
            onOpenEssentialPrivacy={() => navigateTo({ type: 'essential_privacy' })}
          />
        )}

        {view.type === 'essential_privacy' && (
          <EssentialWebPrivacyView onBack={() => navigateTo({ type: 'profile' })} />
        )}

        {view.type === 'personal_info' && (
          <PersonalInfoView onBack={() => navigateTo({ type: 'profile' })} />
        )}

        {view.type === 'settings' && (
          <SettingsView
            filtersEnabled={filtersEnabled}
            onToggleFilters={toggleFilters}
            onBack={() => navigateTo({ type: 'profile' })}
            onOpenLanguagePicker={() => navigateTo({ type: 'language' })}
            onOpenTrash={() => navigateTo({ type: 'trash' })}
            onOpenEvents={() => navigateTo({ type: 'events' })}
            onOpenTasks={() => navigateTo({ type: 'for_you' })}
          />
        )}

        {view.type === 'language' && (
          <LanguagePickerView onBack={() => navigateTo({ type: 'settings' })} />
        )}
          </div>
        )}
      </main>

      <FloatingDock
        activeTab={dockTab}
        user={user}
        hasWarningDot={pendingCount > 0 || conflictCards.length > 0 || sessionExpired}
        onSelectForYou={() => {
          if (view.type === 'for_you') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          saveCurrentScroll(view);
          navigateTo({ type: 'for_you' }, { restoreScroll: true });
        }}
        onSelectLibrary={() => {
          if (view.type === 'library') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          saveCurrentScroll(view);
          navigateTo({ type: 'library' }, { restoreScroll: true });
        }}
        onOpenProfile={() => {
          saveCurrentScroll(view);
          navigateTo({ type: 'profile' });
        }}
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
