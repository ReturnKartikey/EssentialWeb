'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import type {
  Card,
  CardEvent,
  CardType,
  Collection,
  NothingUser,
  SafeNothingUser,
  SyncResult,
} from '@/types';
import {
  cacheMediaBlob,
  clearAllDbData,
  db,
  dismissDbSuggestion,
  getCachedMediaBlob,
  getDbCards,
  getDbCollections,
  getDbDismissedSuggestions,
  getDbMeta,
  getPendingSyncQueue,
  markCollectionDeletedTombstone,
  removeCachedMediaForCard,
  removeSyncQueueItem,
  saveDbAuth,
  saveDbCollection,
  setDbMeta,
  updateDbCard,
  updateSyncQueueItem,
  type SyncQueueItem,
} from '@/lib/db';
import { precacheOfflineWorkspaceMedia, syncNothingCloud } from '@/lib/sync-engine';
import {
  broadcastSyncUpdate,
  enqueueOfflineOperation,
  flushSyncQueue,
  SYNC_CHANNEL_NAME,
} from '@/lib/sync-queue';
import {
  bulkAssignCollectionCloudCards,
  bulkDeleteCloudCards,
  bulkHardDeleteCloudCards,
  bulkRestoreCloudCards,
  requestAudioAiAnalysis,
  requestNothingAiAnalysis,
  setCardTrashState,
  updateCloudCards,
} from '@/lib/nothing-cards';
import {
  createCloudCollection,
  deleteCloudCollection,
  updateCloudCollection,
} from '@/lib/nothing-collections';
import { uploadMediaToGcs } from '@/lib/firebase-upload';
import { getSavedAiLanguage } from '@/lib/languages';
import { loadDemoWorkspaceIntoDb } from '@/lib/demo-data-store';
import { generateUuid } from '@/lib/uuid';
import { redactSensitiveTokens } from '@/lib/security';

export type SyncState = 'idle' | 'syncing' | 'error' | 'offline';

export interface CreateCardInput {
  type: CardType;
  title?: string;
  content?: string;
  summary?: string;
  imageUrl?: string;
  cachedImageUrl?: string;
  imageGcsKey?: string;
  imageBlob?: Blob;
  imageMimeType?: 'image/webp';
  audioBlob?: Blob;
  audioMimeType?: 'audio/wav' | 'audio/ogg' | 'audio/mp4';
  audioDuration?: number;
  audioPeaks?: number[];
  audioGcsKey?: string;
  audioTranscript?: string;
  collectionId?: string;
  collectionIds?: string[];
  tags?: string[];
  bulletPoints?: string[];
  bulletPointsTitle?: string;
  infoExtract?: Array<{ title: string; value: string }>;
  events?: CardEvent[];
  linkUrl?: string;
  linkMeta?: {
    title?: string;
    description?: string;
    domain?: string;
    siteName?: string;
    favicon?: string;
    preview?: string;
  };
  captureFrom?: string;
  runAiOnSync?: boolean;
}

interface SyncContextValue {
  user: SafeNothingUser | null;
  authLoading: boolean;
  sessionExpired: boolean;
  cards: Card[];
  collections: Collection[];
  dismissedSuggestions: string[];
  lastSyncTime: number | null;
  syncState: SyncState;
  syncError: string | null;
  isOnline: boolean;
  pendingCount: number;
  syncQueue: SyncQueueItem[];
  conflictCards: Card[];
  syncIntervalMs: number;
  setSyncIntervalMs: (ms: number) => void;
  syncNow: (options?: { forceTrashSync?: boolean }) => Promise<SyncResult>;
  precacheAllMedia: (
    onProgress?: (done: number, total: number) => void
  ) => Promise<{ cachedImages: number; cachedAudio: number; analyzedWaveforms: number }>;
  retryQueueItem: (id: string) => Promise<void>;
  discardQueueItem: (id: string) => Promise<void>;
  refreshFromDb: () => Promise<void>;
  createCard: (input: CreateCardInput) => Promise<Card>;
  reanalyzeCardWithAi: (
    cardId: string,
    customPrompt?: string
  ) => Promise<{ success: boolean; error?: string }>;
  updateCard: (
    updatedCard: Card,
    options?: { forceOverwrite?: boolean; baseUpdateTime?: number }
  ) => Promise<{ success: boolean; conflict?: boolean; error?: string }>;
  toggleTodo: (cardId: string, eventId: string) => Promise<void>;
  trashCards: (cardIds: string[]) => Promise<void>;
  restoreCards: (cardIds: string[]) => Promise<void>;
  hardDeleteCards: (cardIds: string[]) => Promise<void>;
  emptyTrash: () => Promise<void>;
  assignCollections: (cardIds: string[], collectionIds: string[]) => Promise<void>;
  createCollection: (name: string, color?: string) => Promise<Collection | null>;
  renameCollection: (collectionId: string, name: string, color?: string) => Promise<void>;
  updateCollectionAppearance: (
    collectionId: string,
    patch: { name?: string; color?: string; coverCardId?: string | null }
  ) => Promise<void>;
  deleteCollection: (collectionId: string) => Promise<void>;
  dismissSuggestion: (id: string) => Promise<void>;
  resolveCardConflict: (
    cardId: string,
    resolution: 'local' | 'remote' | 'both'
  ) => Promise<void>;
  remindersEnabled: boolean;
  toggleEventReminders: () => Promise<NotificationPermission | 'unsupported'>;
  updateProfile: (patch: {
    nickName?: string;
    userName?: string;
    handle?: string;
    bio?: string;
    deviceLabel?: string;
  }) => Promise<boolean>;
  logout: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

const SYNC_INTERVAL_STORAGE_KEY = 'essential_sync_interval_ms';
const REMINDERS_STORAGE_KEY = 'essential_event_notifications_enabled';
const NOTIFIED_EVENTS_KEY = 'essential_notified_event_ids';

function toRuntimeUser(safe: SafeNothingUser): NothingUser {
  return {
    ...safe,
    token: safe.isDemo ? 'DEMO_MODE' : 'SESSION_COOKIE',
  };
}

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<SafeNothingUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

  const [cards, setCards] = useState<Card[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<string[]>([]);
  const [lastSyncTime, setLastSyncTime] = useState<number | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [syncIntervalMs, setSyncIntervalMsState] = useState<number>(() => {
    if (typeof window === 'undefined') return 30_000;
    const raw = window.localStorage.getItem(SYNC_INTERVAL_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : 30_000;
  });
  const [remindersEnabled, setRemindersEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
    return (
      window.localStorage.getItem(REMINDERS_STORAGE_KEY) === 'true' &&
      Notification.permission === 'granted'
    );
  });

  const userRef = useRef<SafeNothingUser | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const lastSyncTimeRef = useRef<number | null>(null);
  useEffect(() => {
    lastSyncTimeRef.current = lastSyncTime;
  }, [lastSyncTime]);
  const flushInFlightRef = useRef<Promise<void> | null>(null);
  const syncInFlightRef = useRef<Promise<SyncResult> | null>(null);

  const setSyncIntervalMs = useCallback((ms: number) => {
    setSyncIntervalMsState(ms);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SYNC_INTERVAL_STORAGE_KEY, String(ms));
      } catch {
        // ignore
      }
    }
  }, []);

  const syncDbSnapshot = useCallback(async () => {
    const [dbCards, dbCols, dismissed, metaLastSync, queue] = await Promise.all([
      getDbCards(),
      getDbCollections(),
      getDbDismissedSuggestions(),
      getDbMeta<number>('lastSyncTime'),
      getPendingSyncQueue(),
    ]);

    setCards(dbCards);
    setCollections(dbCols);
    setDismissedSuggestions(dismissed);
    setLastSyncTime(metaLastSync);
    setPendingCount(queue.length);
    setSyncQueue(queue);

    return {
      cardsCount: dbCards.length,
      collectionsCount: dbCols.length,
      lastSyncTime: metaLastSync || 0,
    };
  }, []);

  const refreshFromDb = useCallback(async () => {
    await syncDbSnapshot();
  }, [syncDbSnapshot]);

  const flushQueueInBackground = useCallback(async () => {
    const active = userRef.current;
    if (!active || active.isDemo) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncState('offline');
      await refreshFromDb();
      return;
    }

    if (flushInFlightRef.current) {
      return flushInFlightRef.current;
    }

    const runner = (async () => {
      setSyncState('syncing');
      try {
        const res = await flushSyncQueue(toRuntimeUser(active));
        await refreshFromDb();
        if (res.lastError?.includes('401') || res.lastError?.includes('AUTH_EXPIRED')) {
          setSessionExpired(true);
          setSyncError('Nothing Cloud session expired. Sign in again to resume syncing.');
          setSyncState('error');
        } else if (res.lastError) {
          setSyncError(res.lastError);
          setSyncState('error');
        } else {
          setSyncError(null);
          setSyncState('idle');
        }
      } catch (err: unknown) {
        await refreshFromDb();
        setSyncError(
          redactSensitiveTokens(
            err instanceof Error ? err.message : 'Background sync failed'
          )
        );
        setSyncState(navigator.onLine === false ? 'offline' : 'error');
      } finally {
        flushInFlightRef.current = null;
      }
    })();

    flushInFlightRef.current = runner;
    return runner;
  }, [refreshFromDb]);

  const retryQueueItem = useCallback(
    async (id: string) => {
      await updateSyncQueueItem(id, {
        status: 'pending',
        nextRetryAt: undefined,
      });
      await refreshFromDb();
      await flushQueueInBackground();
    },
    [flushQueueInBackground, refreshFromDb]
  );

  const discardQueueItem = useCallback(
    async (id: string) => {
      const target = await db.syncQueue.get(id);
      await removeSyncQueueItem(id);
      if (target?.entityId) {
        const remainingForEntity = await db.syncQueue
          .where('entityId')
          .equals(target.entityId)
          .count();
        if (remainingForEntity === 0) {
          const card = await db.cards.get(target.entityId);
          if (card) {
            await updateDbCard(target.entityId, {
              pendingSync: false,
              aiPending: false,
              syncError: undefined,
            });
          } else {
            const col = await db.collections.get(target.entityId);
            if (col) {
              await db.collections.update(target.entityId, { pendingSync: false });
            }
          }
          await db.mediaCache
            .where('cardId')
            .equals(target.entityId)
            .modify({ pendingUpload: false });
        }
      }
      broadcastSyncUpdate('queue-updated');
      await refreshFromDb();
    },
    [refreshFromDb]
  );

  const syncNow = useCallback(async (options?: { forceTrashSync?: boolean }): Promise<SyncResult> => {
    if (syncInFlightRef.current) {
      return syncInFlightRef.current;
    }

    const active = userRef.current;
    if (!active) {
      return {
        success: false,
        cardsCount: 0,
        collectionsCount: 0,
        lastSyncTime: 0,
        error: 'Not authenticated',
      };
    }

    const run = (async (): Promise<SyncResult> => {
      if (active.isDemo) {
        setSyncState('syncing');
        const res = await loadDemoWorkspaceIntoDb(false);
        await refreshFromDb();
        setSyncState('idle');
        setSyncError(null);
        return res;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        setSyncState('offline');
        const snapshot = await syncDbSnapshot();
        return {
          success: false,
          ...snapshot,
          error: 'Offline. Pending edits are queued locally.',
        };
      }

      setSyncState('syncing');
      setSyncError(null);

      try {
        const result = await syncNothingCloud(toRuntimeUser(active), {
          onProgress: refreshFromDb,
          forceTrashSync: options?.forceTrashSync,
        });
        await refreshFromDb();
        setSessionExpired(false);
        setSyncState('idle');
        return result;
      } catch (err: unknown) {
        const msg = redactSensitiveTokens(
          err instanceof Error ? err.message : 'Synchronization failed'
        );
        if (msg.includes('AUTH_EXPIRED') || msg.includes('401')) {
          setSessionExpired(true);
        }
        setSyncError(msg);
        setSyncState(navigator.onLine === false ? 'offline' : 'error');
        const snapshot = await syncDbSnapshot();
        return {
          success: false,
          ...snapshot,
          error: msg,
        };
      }
    })();

    syncInFlightRef.current = run;
    try {
      return await run;
    } finally {
      syncInFlightRef.current = null;
    }
  }, [refreshFromDb, syncDbSnapshot]);

  // Initial session hydration + local cache isolation check
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        });

        if (!res.ok) {
          if (res.status === 401) {
            if (!cancelled) {
              setUser(null);
              setAuthLoading(false);
              router.replace('/login?expired=1');
            }
            return;
          }

          // Transient server/network hiccup: hydrate cached offline user & cards cleanly
          const cachedAuth = await db.auth.toArray().catch(() => []);
          if (!cancelled && cachedAuth.length > 0) {
            const safeCached = cachedAuth[0] as SafeNothingUser;
            setUser(safeCached);
            userRef.current = safeCached;
            await refreshFromDb();
            setAuthLoading(false);
          } else if (!cancelled) {
            setAuthLoading(false);
          }
          return;
        }

        const json = await res.json();
        const sessionUser: SafeNothingUser | null = json?.user || null;
        if (!sessionUser) {
          if (!cancelled) {
            setUser(null);
            setAuthLoading(false);
            router.replace('/login?expired=1');
          }
          return;
        }

        // Prevent cross-account leakage in IndexedDB if session switched accounts
        const cachedAuth = await db.auth.toArray();
        if (cachedAuth.length > 0 && cachedAuth[0].uuid !== sessionUser.uuid) {
          await clearAllDbData();
        }

        await saveDbAuth(toRuntimeUser(sessionUser));

        if (!cancelled) {
          setUser(sessionUser);
          userRef.current = sessionUser;
          await refreshFromDb();
          setAuthLoading(false);

          // Trigger initial/demo sync
          if (sessionUser.isDemo) {
            await loadDemoWorkspaceIntoDb(false);
            await refreshFromDb();
          } else if (typeof navigator === 'undefined' || navigator.onLine) {
            void syncNow();
          } else {
            setSyncState('offline');
          }
        }
      } catch {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [refreshFromDb, router, syncNow]);

  // Online/offline, visibility, session-expired, and BroadcastChannel listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsOnline(true);
      setSyncState((prev) => (prev === 'offline' ? 'idle' : prev));
      if (userRef.current && !userRef.current.isDemo) {
        void syncNow();
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      setSyncState('offline');
    };

    const handleReturnToApp = () => {
      if (
        !document.hidden &&
        navigator.onLine &&
        userRef.current &&
        !userRef.current.isDemo &&
        !sessionExpired
      ) {
        if (Date.now() - (lastSyncTimeRef.current || 0) > 20_000) {
          void syncNow();
        }
      }
    };

    const handleSessionExpired = () => {
      setSessionExpired(true);
      setSyncState('error');
      setSyncError('Nothing Cloud session expired. Sign in again to resume syncing.');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleReturnToApp);
    document.addEventListener('visibilitychange', handleReturnToApp);
    window.addEventListener('essential:session-expired', handleSessionExpired);

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
        bc.onmessage = () => {
          void refreshFromDb();
        };
      }
    } catch {
      bc = null;
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleReturnToApp);
      document.removeEventListener('visibilitychange', handleReturnToApp);
      window.removeEventListener('essential:session-expired', handleSessionExpired);
      bc?.close();
    };
  }, [refreshFromDb, sessionExpired, syncNow]);

  // Background polling for real two-way phone -> cloud -> web sync
  useEffect(() => {
    if (!user || user.isDemo || syncIntervalMs <= 0 || sessionExpired) return;

    const id = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) {
        void syncNow();
      }
    }, syncIntervalMs);

    return () => window.clearInterval(id);
  }, [sessionExpired, syncIntervalMs, syncNow, user]);

  // Proactive 35-minute token & 30-day rolling cookie keepalive for real Nothing sessions
  useEffect(() => {
    if (!user || user.isDemo || !user.hasRefreshToken || sessionExpired) return;

    const id = window.setInterval(async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (res.status === 401) {
          setSessionExpired(true);
        } else if (res.ok) {
          const json = await res.json().catch(() => null);
          if (json?.user) {
            setUser(json.user);
            userRef.current = json.user;
          }
        }
      } catch {
        // ignore transient keepalive error
      }
    }, 35 * 60 * 1000);

    return () => window.clearInterval(id);
  }, [sessionExpired, user]);

  const conflictCards = useMemo(
    () => cards.filter((c) => Boolean(c.conflict)),
    [cards]
  );

  // --- Mutations ---

  const createCard = useCallback(
    async (input: CreateCardInput): Promise<Card> => {
      const active = userRef.current;
      if (!active) throw new Error('Not signed in');

      const cardId = generateUuid();
      const now = Date.now();
      const colIds =
        input.collectionIds && input.collectionIds.length > 0
          ? input.collectionIds
          : input.collectionId
            ? [input.collectionId]
            : [];
      const colMap = new Map(collections.map((c) => [c.collectionId, c.name]));

      const optimisticCard: Card = {
        cardId,
        userId: active.uuid,
        type: input.type,
        title: input.title || 'New Capture',
        content: input.content,
        summary: input.summary || input.content,
        imageUrl: input.imageUrl || input.cachedImageUrl,
        cachedImageUrl: input.cachedImageUrl,
        captureFrom: input.captureFrom || 'web.essential.space',
        tags: input.tags || [],
        bulletPoints: input.bulletPoints,
        bulletPointsTitle: input.bulletPointsTitle,
        infoExtract: input.infoExtract,
        collectionId: colIds[0],
        collectionIds: colIds,
        collectionNames: colIds.map((id) => colMap.get(id)).filter((x): x is string => Boolean(x)),
        collectionName: colIds
          .map((id) => colMap.get(id))
          .filter(Boolean)
          .join(', '),
        targetState: 0,
        createTime: now,
        updateTime: now,
        events: (input.events || []).map((ev) => ({ ...ev, cardId })),
        link: input.linkUrl
          ? {
              url: input.linkUrl,
              ...input.linkMeta,
            }
          : undefined,
        audio:
          input.type === 'AUDIO' || input.audioBlob || input.audioGcsKey
            ? {
                duration: input.audioDuration || 0,
                transcript: input.audioTranscript,
                peaks: input.audioPeaks,
              }
            : undefined,
        pendingSync: !active.isDemo,
        aiPending: Boolean(input.runAiOnSync && !active.isDemo),
      };

      await db.cards.put(optimisticCard);
      if (input.audioBlob) {
        await cacheMediaBlob({
          key: `${cardId}:audio`,
          cardId,
          kind: 'audio',
          blob: input.audioBlob,
          mimeType: input.audioMimeType || 'audio/wav',
          pendingUpload: !active.isDemo,
          duration: input.audioDuration,
          peaks: input.audioPeaks,
          updatedAt: now,
        });
      }
      if (input.imageBlob) {
        await cacheMediaBlob({
          key: `${cardId}:image`,
          cardId,
          kind: 'image',
          blob: input.imageBlob,
          mimeType: input.imageMimeType || 'image/webp',
          pendingUpload: !active.isDemo,
          updatedAt: now,
        });
      }

      if (active.isDemo) {
        await db.cards.update(cardId, { pendingSync: false, aiPending: false });
        await refreshFromDb();
        return optimisticCard;
      }

      // Persist immediately in the Dexie queue and close composer without waiting on GCS/AI
      await enqueueOfflineOperation({
        entityId: cardId,
        action: 'CREATE_CARD',
        payload: {
          card: optimisticCard,
          imageGcsKey: input.imageGcsKey,
          audioGcsKey: input.audioGcsKey,
          runAiOnSync: Boolean(input.runAiOnSync),
        },
        baseUpdateTime: now,
      });
      await refreshFromDb();

      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void flushQueueInBackground();
      } else {
        setSyncState('offline');
      }

      return optimisticCard;
    },
    [collections, flushQueueInBackground, refreshFromDb]
  );

  const updateCard = useCallback(
    async (
      updatedCard: Card,
      options?: { forceOverwrite?: boolean; baseUpdateTime?: number }
    ): Promise<{ success: boolean; conflict?: boolean; error?: string }> => {
      const active = userRef.current;
      if (!active) return { success: false, error: 'Not signed in' };

      const existing = await db.cards.get(updatedCard.cardId);
      const baseTime = options?.baseUpdateTime ?? existing?.updateTime ?? updatedCard.updateTime;
      const now = Date.now();

      const colMap = new Map(collections.map((c) => [c.collectionId, c.name]));
      const colIds =
        updatedCard.collectionIds && updatedCard.collectionIds.length > 0
          ? updatedCard.collectionIds
          : updatedCard.collectionId
            ? [updatedCard.collectionId]
            : [];

      const nextCard: Card = {
        ...updatedCard,
        collectionIds: colIds,
        collectionId: colIds[0],
        collectionNames: colIds.map((id) => colMap.get(id)).filter((x): x is string => Boolean(x)),
        collectionName: colIds
          .map((id) => colMap.get(id))
          .filter(Boolean)
          .join(', '),
        updateTime: now,
        pendingSync: !active.isDemo,
        syncError: undefined,
      };

      await db.cards.put(nextCard);
      await refreshFromDb();

      if (active.isDemo) {
        await updateDbCard(nextCard.cardId, { pendingSync: false, conflict: undefined });
        await refreshFromDb();
        return { success: true };
      }

      const enqueue = async (errMsg?: string) => {
        await enqueueOfflineOperation({
          entityId: nextCard.cardId,
          action: 'UPDATE_CARD',
          payload: { forceOverwrite: Boolean(options?.forceOverwrite) },
          baseUpdateTime: baseTime,
        });
        if (errMsg) {
          await updateDbCard(nextCard.cardId, { syncError: redactSensitiveTokens(errMsg) });
        }
        await refreshFromDb();
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await enqueue();
        return { success: true };
      }

      const baseUpdateTimes = new Map<string, number>([[nextCard.cardId, baseTime]]);
      const res = await updateCloudCards('SESSION_COOKIE', [nextCard], {
        forceOverwrite: options?.forceOverwrite,
        baseUpdateTimes,
      });

      if (res.conflictedCards && res.conflictedCards.length > 0) {
        await refreshFromDb();
        return {
          success: false,
          conflict: true,
          error: res.error || 'Conflicting phone edit detected',
        };
      }

      if (!res.success) {
        await enqueue(res.error);
        return { success: false, error: res.error };
      }

      // Clear any superseded queued updates for this card
      await db.syncQueue
        .where('entityId')
        .equals(nextCard.cardId)
        .filter((q) => q.action === 'UPDATE_CARD' || q.action === 'TOGGLE_TODO' || q.action === 'ASSIGN_COLLECTIONS')
        .delete();

      broadcastSyncUpdate('card-updated');
      await refreshFromDb();
      return { success: true };
    },
    [collections, refreshFromDb]
  );

  const toggleTodo = useCallback(
    async (cardId: string, eventId: string) => {
      const target = cards.find((c) => c.cardId === cardId);
      if (!target || !target.events) return;
      const nextEvents = target.events.map((ev) =>
        ev.eventId === eventId ? { ...ev, check: ev.check === 1 ? 0 : 1 } : ev
      );
      await updateCard({ ...target, events: nextEvents }, { baseUpdateTime: target.updateTime });
    },
    [cards, updateCard]
  );

  const trashCards = useCallback(
    async (cardIds: string[]) => {
      const active = userRef.current;
      if (!active || cardIds.length === 0) return;

      const idSet = new Set(cardIds);
      const targets = cards.filter((c) => idSet.has(c.cardId));

      for (const c of targets) {
        await updateDbCard(c.cardId, {
          targetState: 1,
          updateTime: Date.now(),
          pendingSync: !active.isDemo,
        });
      }
      await refreshFromDb();

      if (active.isDemo) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        for (const c of targets) {
          await enqueueOfflineOperation({
            entityId: c.cardId,
            action: 'TRASH_CARD',
            payload: {},
            baseUpdateTime: c.updateTime,
          });
        }
        await refreshFromDb();
        return;
      }

      if (targets.length === 1) {
        const res = await setCardTrashState('SESSION_COOKIE', targets[0], true);
        if (!res.success) {
          await enqueueOfflineOperation({
            entityId: targets[0].cardId,
            action: 'TRASH_CARD',
            payload: {},
            baseUpdateTime: targets[0].updateTime,
          });
        } else {
          await updateDbCard(targets[0].cardId, { pendingSync: false });
        }
      } else {
        const res = await bulkDeleteCloudCards('SESSION_COOKIE', cardIds);
        if (!res.success) {
          for (const c of targets) {
            await enqueueOfflineOperation({
              entityId: c.cardId,
              action: 'TRASH_CARD',
              payload: {},
              baseUpdateTime: c.updateTime,
            });
          }
        } else {
          for (const c of targets) {
            await updateDbCard(c.cardId, { pendingSync: false });
          }
        }
      }
      broadcastSyncUpdate('cards-trashed');
      await refreshFromDb();
    },
    [cards, refreshFromDb]
  );

  const restoreCards = useCallback(
    async (cardIds: string[]) => {
      const active = userRef.current;
      if (!active || cardIds.length === 0) return;

      const idSet = new Set(cardIds);
      const targets = cards.filter((c) => idSet.has(c.cardId));

      for (const c of targets) {
        await updateDbCard(c.cardId, {
          targetState: 0,
          updateTime: Date.now(),
          pendingSync: !active.isDemo,
        });
      }
      await refreshFromDb();

      if (active.isDemo) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        for (const c of targets) {
          await enqueueOfflineOperation({
            entityId: c.cardId,
            action: 'RESTORE_CARD',
            payload: {},
            baseUpdateTime: c.updateTime,
          });
        }
        await refreshFromDb();
        return;
      }

      if (targets.length === 1) {
        const res = await setCardTrashState('SESSION_COOKIE', targets[0], false);
        if (!res.success) {
          await enqueueOfflineOperation({
            entityId: targets[0].cardId,
            action: 'RESTORE_CARD',
            payload: {},
            baseUpdateTime: targets[0].updateTime,
          });
        } else {
          await updateDbCard(targets[0].cardId, { pendingSync: false });
        }
      } else {
        const res = await bulkRestoreCloudCards('SESSION_COOKIE', cardIds);
        if (!res.success) {
          for (const c of targets) {
            await enqueueOfflineOperation({
              entityId: c.cardId,
              action: 'RESTORE_CARD',
              payload: {},
              baseUpdateTime: c.updateTime,
            });
          }
        } else {
          for (const c of targets) {
            await updateDbCard(c.cardId, { pendingSync: false });
          }
        }
      }
      broadcastSyncUpdate('cards-restored');
      await refreshFromDb();
    },
    [cards, refreshFromDb]
  );

  const hardDeleteCards = useCallback(
    async (cardIds: string[]) => {
      const active = userRef.current;
      if (!active || cardIds.length === 0) return;

      const offlineUnsynced = new Set(
        (await db.syncQueue.toArray())
          .filter((q) => q.action === 'CREATE_CARD')
          .map((q) => q.entityId)
      );

      for (const id of cardIds) {
        await db.cards.delete(id);
        await removeCachedMediaForCard(id);
      }

      if (active.isDemo) {
        await refreshFromDb();
        return;
      }

      const toDeleteRemotely: string[] = [];
      for (const id of cardIds) {
        if (offlineUnsynced.has(id)) {
          await enqueueOfflineOperation({
            entityId: id,
            action: 'HARD_DELETE_CARD',
            payload: {},
          });
        } else {
          toDeleteRemotely.push(id);
        }
      }

      if (toDeleteRemotely.length > 0) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          for (const id of toDeleteRemotely) {
            await enqueueOfflineOperation({
              entityId: id,
              action: 'HARD_DELETE_CARD',
              payload: {},
            });
          }
        } else {
          const res = await bulkHardDeleteCloudCards('SESSION_COOKIE', toDeleteRemotely);
          if (!res.success) {
            for (const id of toDeleteRemotely) {
              await enqueueOfflineOperation({
                entityId: id,
                action: 'HARD_DELETE_CARD',
                payload: {},
              });
            }
          }
        }
      }

      broadcastSyncUpdate('cards-deleted');
      await refreshFromDb();
    },
    [refreshFromDb]
  );

  const emptyTrash = useCallback(async () => {
    const trashIds = cards.filter((c) => c.targetState === 1).map((c) => c.cardId);
    if (trashIds.length > 0) {
      await hardDeleteCards(trashIds);
    }
  }, [cards, hardDeleteCards]);

  const assignCollections = useCallback(
    async (cardIds: string[], collectionIds: string[]) => {
      const active = userRef.current;
      if (!active || cardIds.length === 0) return;

      const normalizedColIds = Array.from(
        new Set(collectionIds.map((id) => id.trim()).filter(Boolean))
      );

      // Read latest cards and collections directly from IndexedDB so newly created collections aren't missed by stale React closures
      const [dbCols, dbTargets] = await Promise.all([
        getDbCollections(),
        db.cards.bulkGet(cardIds),
      ]);
      const targets = dbTargets.filter((c): c is Card => Boolean(c));
      if (targets.length === 0) return;

      const colMap = new Map(dbCols.map((c) => [c.collectionId, c.name]));
      const names = normalizedColIds
        .map((id) => colMap.get(id))
        .filter((x): x is string => Boolean(x));

      const affectedColIds = new Set<string>(normalizedColIds);
      const nextTargets: Card[] = [];
      for (const c of targets) {
        for (const existingId of c.collectionIds || (c.collectionId ? [c.collectionId] : [])) {
          affectedColIds.add(existingId);
        }
        const updatedLocal: Card = {
          ...c,
          collectionIds: normalizedColIds,
          collectionId: normalizedColIds[0],
          collectionNames: names,
          collectionName: names.join(', '),
          updateTime: Date.now(),
          pendingSync: !active.isDemo,
        };
        nextTargets.push(updatedLocal);
        await updateDbCard(c.cardId, updatedLocal);
      }

      // Keep collection cardCount in sync immediately in IndexedDB
      const activeCards = await db.cards.where('targetState').equals(0).toArray();
      const liveCounts = new Map<string, number>();
      for (const ac of activeCards) {
        const ids =
          ac.collectionIds && ac.collectionIds.length > 0
            ? ac.collectionIds
            : ac.collectionId
              ? [ac.collectionId]
              : [];
        for (const cid of new Set(ids)) {
          liveCounts.set(cid, (liveCounts.get(cid) || 0) + 1);
        }
      }
      for (const cid of affectedColIds) {
        await db.collections.update(cid, { cardCount: liveCounts.get(cid) || 0 });
      }
      await refreshFromDb();

      if (active.isDemo) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        for (const c of targets) {
          await enqueueOfflineOperation({
            entityId: c.cardId,
            action: 'ASSIGN_COLLECTIONS',
            payload: { collectionIds: normalizedColIds },
            baseUpdateTime: c.updateTime,
          });
        }
        await refreshFromDb();
        return;
      }

      const res = await bulkAssignCollectionCloudCards(
        'SESSION_COOKIE',
        nextTargets,
        normalizedColIds
      );
      if (!res.success) {
        for (const c of targets) {
          await enqueueOfflineOperation({
            entityId: c.cardId,
            action: 'ASSIGN_COLLECTIONS',
            payload: { collectionIds: normalizedColIds },
            baseUpdateTime: c.updateTime,
          });
        }
      } else {
        for (const c of targets) {
          await updateDbCard(c.cardId, { pendingSync: false });
        }
      }

      broadcastSyncUpdate('collections-assigned');
      await refreshFromDb();
    },
    [refreshFromDb]
  );

  const createCollection = useCallback(
    async (name: string, color?: string): Promise<Collection | null> => {
      const active = userRef.current;
      const trimmed = name.trim();
      if (!active || !trimmed) return null;

      if (active.isDemo) {
        const col: Collection = {
          collectionId: `demo-col-${generateUuid().slice(0, 8)}`,
          userId: active.uuid,
          name: trimmed,
          color: color || '#F4F4F4',
          updateTime: Date.now(),
          cardCount: 0,
        };
        await saveDbCollection(col);
        await refreshFromDb();
        return col;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const offlineId = `offline-col-${generateUuid()}`;
        const col: Collection = {
          collectionId: offlineId,
          userId: active.uuid,
          name: trimmed,
          color: color || '#F4F4F4',
          updateTime: Date.now(),
          cardCount: 0,
          pendingSync: true,
        };
        await saveDbCollection(col);
        await enqueueOfflineOperation({
          entityId: offlineId,
          action: 'CREATE_COLLECTION',
          payload: { name: trimmed, color: color || '#F4F4F4' },
        });
        await refreshFromDb();
        return col;
      }

      const res = await createCloudCollection('SESSION_COOKIE', active.uuid, trimmed, color);
      if (!res.success || !res.collection) {
        const offlineId = `offline-col-${generateUuid()}`;
        const col: Collection = {
          collectionId: offlineId,
          userId: active.uuid,
          name: trimmed,
          color: color || '#F4F4F4',
          updateTime: Date.now(),
          cardCount: 0,
          pendingSync: true,
        };
        await saveDbCollection(col);
        await enqueueOfflineOperation({
          entityId: offlineId,
          action: 'CREATE_COLLECTION',
          payload: { name: trimmed, color: color || '#F4F4F4' },
        });
        await refreshFromDb();
        return col;
      }

      await saveDbCollection(res.collection);
      await refreshFromDb();
      return res.collection;
    },
    [refreshFromDb]
  );

  const updateCollectionAppearance = useCallback(
    async (
      collectionId: string,
      patch: { name?: string; color?: string; coverCardId?: string | null }
    ) => {
      const active = userRef.current;
      const existing = collections.find((c) => c.collectionId === collectionId);
      if (!active || !existing) return;

      const nextName = patch.name?.trim() || existing.name;
      const nextColor = patch.color !== undefined ? patch.color : existing.color;
      const nextCoverId =
        patch.coverCardId === null
          ? undefined
          : patch.coverCardId !== undefined
            ? patch.coverCardId
            : existing.coverCardId;

      await db.collections.update(collectionId, {
        name: nextName,
        color: nextColor,
        coverCardId: nextCoverId,
        updateTime: Date.now(),
        pendingSync: !active.isDemo,
      });
      await refreshFromDb();

      if (active.isDemo) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await enqueueOfflineOperation({
          entityId: collectionId,
          action: 'UPDATE_COLLECTION',
          payload: { name: nextName, color: nextColor },
        });
        await refreshFromDb();
        return;
      }

      const res = await updateCloudCollection('SESSION_COOKIE', collectionId, nextName, nextColor);
      if (!res.success) {
        await enqueueOfflineOperation({
          entityId: collectionId,
          action: 'UPDATE_COLLECTION',
          payload: { name: nextName, color: nextColor },
        });
      } else {
        await db.collections.update(collectionId, { pendingSync: false });
      }
      await refreshFromDb();
    },
    [collections, refreshFromDb]
  );

  const renameCollection = useCallback(
    async (collectionId: string, name: string, color?: string) => {
      await updateCollectionAppearance(collectionId, { name, color });
    },
    [updateCollectionAppearance]
  );

  const deleteCollection = useCallback(
    async (collectionId: string) => {
      const active = userRef.current;
      if (!active) return;

      await markCollectionDeletedTombstone(collectionId);
      await db.collections.delete(collectionId);

      // Cancel pending unsynced create/update queue entries for this collection
      const pendingColOps = await db.syncQueue.where('entityId').equals(collectionId).toArray();
      const hadPendingCreate = pendingColOps.some((op) => op.action === 'CREATE_COLLECTION');
      if (pendingColOps.length > 0) {
        await db.syncQueue.where('entityId').equals(collectionId).delete();
      }

      // Strip collection ref locally from affected cards using authoritative IndexedDB rows
      const [allDbCards, remainingDbCols] = await Promise.all([
        db.cards.toArray(),
        db.collections.toArray(),
      ]);
      const colNameMap = new Map(remainingDbCols.map((c) => [c.collectionId, c.name]));
      const affected = allDbCards.filter(
        (c) => c.collectionId === collectionId || c.collectionIds?.includes(collectionId)
      );
      const updatedTargets: Card[] = [];
      for (const c of affected) {
        const nextIds = (c.collectionIds || (c.collectionId ? [c.collectionId] : [])).filter(
          (id) => id !== collectionId
        );
        const nextNames = nextIds
          .map((id) => colNameMap.get(id))
          .filter((n): n is string => Boolean(n));
        const patched: Card = {
          ...c,
          collectionIds: nextIds,
          collectionId: nextIds[0],
          collectionNames: nextNames,
          collectionName: nextNames.join(', '),
          updateTime: Date.now(),
          pendingSync: !active.isDemo,
        };
        updatedTargets.push(patched);
        await updateDbCard(c.cardId, patched);
      }
      await refreshFromDb();

      if (active.isDemo) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        for (const c of updatedTargets) {
          await enqueueOfflineOperation({
            entityId: c.cardId,
            action: 'ASSIGN_COLLECTIONS',
            payload: { collectionIds: c.collectionIds || [] },
            baseUpdateTime: c.updateTime,
          });
        }
        if (!hadPendingCreate) {
          await enqueueOfflineOperation({
            entityId: collectionId,
            action: 'DELETE_COLLECTION',
            payload: {},
          });
        }
        await refreshFromDb();
        return;
      }

      // Sync stripped collection references on affected cards cleanly
      if (updatedTargets.length > 0) {
        for (const c of updatedTargets) {
          const assignRes = await bulkAssignCollectionCloudCards(
            'SESSION_COOKIE',
            [c],
            c.collectionIds || []
          );
          if (!assignRes.success) {
            await enqueueOfflineOperation({
              entityId: c.cardId,
              action: 'ASSIGN_COLLECTIONS',
              payload: { collectionIds: c.collectionIds || [] },
              baseUpdateTime: c.updateTime,
            });
          } else {
            await updateDbCard(c.cardId, { pendingSync: false });
          }
        }
      }

      if (!hadPendingCreate) {
        const res = await deleteCloudCollection('SESSION_COOKIE', collectionId);
        if (!res.success) {
          await enqueueOfflineOperation({
            entityId: collectionId,
            action: 'DELETE_COLLECTION',
            payload: {},
          });
        }
      }

      broadcastSyncUpdate('collection-deleted');
      await refreshFromDb();
    },
    [refreshFromDb]
  );

  const dismissSuggestion = useCallback(
    async (id: string) => {
      await dismissDbSuggestion(id);
      await refreshFromDb();
    },
    [refreshFromDb]
  );

  const resolveCardConflict = useCallback(
    async (cardId: string, resolution: 'local' | 'remote' | 'both') => {
      const card = await db.cards.get(cardId);
      if (!card || !card.conflict) return;
      const remoteCard = card.conflict.remoteCard;

      if (resolution === 'remote') {
        await db.cards.put({
          ...remoteCard,
          pendingSync: false,
          syncError: undefined,
          conflict: undefined,
        });
        await db.syncQueue.where('entityId').equals(cardId).delete();
        await refreshFromDb();
        return;
      }

      if (resolution === 'local') {
        const cleanLocal: Card = {
          ...card,
          conflict: undefined,
          syncError: undefined,
          rawClientRequestResponse: remoteCard.rawClientRequestResponse,
          clientVersion: remoteCard.clientVersion,
        };
        await db.syncQueue.where('entityId').equals(cardId).delete();
        await updateCard(cleanLocal, { forceOverwrite: true, baseUpdateTime: remoteCard.updateTime });
        return;
      }

      // 'both': keep phone version cleanly on original ID, and publish local edits as a fresh capture
      await db.cards.put({
        ...remoteCard,
        pendingSync: false,
        syncError: undefined,
        conflict: undefined,
      });
      await db.syncQueue.where('entityId').equals(cardId).delete();
      await createCard({
        type: card.type,
        title: `${card.title || 'Capture'} (Web copy)`,
        content: card.content,
        summary: card.summary,
        collectionIds: card.collectionIds,
        tags: card.tags,
        events: card.events,
        linkUrl: card.link?.url,
        linkMeta: card.link,
        captureFrom: 'web.essential.space',
      });
      await refreshFromDb();
    },
    [createCard, refreshFromDb, updateCard]
  );

  const precacheAllMedia = useCallback(
    async (onProgress?: (done: number, total: number) => void) => {
      const res = await precacheOfflineWorkspaceMedia(cards, onProgress);
      await refreshFromDb();
      return res;
    },
    [cards, refreshFromDb]
  );

  const reanalyzeCardWithAi = useCallback(
    async (
      cardId: string,
      customPrompt?: string
    ): Promise<{ success: boolean; error?: string }> => {
      const active = userRef.current;
      if (!active) return { success: false, error: 'Not signed in.' };
      if (active.isDemo) {
        return {
          success: false,
          error: 'AI re-analysis requires a signed-in Nothing Account while online.',
        };
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { success: false, error: 'Device is offline. Connect to re-analyze with AI.' };
      }

      const card = (await db.cards.get(cardId)) || cards.find((c) => c.cardId === cardId);
      if (!card) return { success: false, error: 'Capture not found.' };

      const lang = getSavedAiLanguage();
      const files = card.files || [];
      let imageGcsKey = files.find((f) =>
        f.gcsKey?.match(/\.(webp|png|jpg|jpeg)$/i)
      )?.gcsKey;
      let audioGcsKey = files.find((f) =>
        f.gcsKey?.match(/\.(ogg|wav|mp3|m4a|aac|mp4)$/i)
      )?.gcsKey;

      try {
        if (!imageGcsKey) {
          const cachedImg = await getCachedMediaBlob(`${card.cardId}:image`);
          if (cachedImg?.blob) {
            const uploaded = await uploadMediaToGcs({
              nothingToken: 'SESSION_COOKIE',
              userId: active.uuid,
              fileBlob: cachedImg.blob,
              contentType: 'image/webp',
              type: 'image',
              cardId: card.cardId,
            });
            imageGcsKey = uploaded.gcsKey;
          }
        }

        if (card.type === 'AUDIO' && !audioGcsKey) {
          const cachedAudio = await getCachedMediaBlob(`${card.cardId}:audio`);
          if (cachedAudio?.blob) {
            const mime =
              cachedAudio.mimeType === 'audio/ogg' ||
              cachedAudio.mimeType === 'audio/mp4' ||
              cachedAudio.mimeType === 'audio/wav'
                ? cachedAudio.mimeType
                : 'audio/wav';
            const uploaded = await uploadMediaToGcs({
              nothingToken: 'SESSION_COOKIE',
              userId: active.uuid,
              fileBlob: cachedAudio.blob,
              contentType: mime,
              type: 'audio',
              cardId: card.cardId,
            });
            audioGcsKey = uploaded.gcsKey;
          }
        }

        const promptContext = [customPrompt?.trim(), card.content || card.title]
          .filter(Boolean)
          .join('\n\n');

        let aiRes:
          | Awaited<ReturnType<typeof requestAudioAiAnalysis>>
          | Awaited<ReturnType<typeof requestNothingAiAnalysis>>
          | null = null;

        if (card.type === 'AUDIO' && audioGcsKey) {
          aiRes = await requestAudioAiAnalysis({
            token: 'SESSION_COOKIE',
            s3FileKey: audioGcsKey,
            imageS3FileKey: imageGcsKey,
            audioDurationMs: Math.max(1000, Math.round((card.audio?.duration || 10) * 1000)),
            userText: promptContext,
            language: lang,
          });
        } else {
          aiRes = await requestNothingAiAnalysis({
            token: 'SESSION_COOKIE',
            promptType: card.type === 'LINK' ? 'SHARE_SHEET' : imageGcsKey ? 'IMG' : 'TEXT',
            userText: promptContext,
            url: card.link?.url,
            linkPreviewMeta: card.link,
            s3FileKey: imageGcsKey,
            language: lang,
          });
        }

        if (!aiRes) {
          return {
            success: false,
          };
        }

        const mergedTags = Array.from(
          new Set([...(card.tags || []), ...(aiRes.tags || [])])
        );
        const mergedEvents =
          aiRes.events && aiRes.events.length > 0 && (!card.events || card.events.length === 0)
            ? aiRes.events.map((ev) => ({
                ...ev,
                eventId: ev.eventId || generateUuid(),
                cardId: card.cardId,
              }))
            : card.events;

        await updateCard(
          {
            ...card,
            title: aiRes.title || card.title,
            summary: aiRes.summary || card.summary,
            bulletPoints: aiRes.bulletPoints?.length ? aiRes.bulletPoints : card.bulletPoints,
            bulletPointsTitle: aiRes.bulletPointsTitle || card.bulletPointsTitle,
            infoExtract:
              'infoExtract' in aiRes && aiRes.infoExtract?.length
                ? aiRes.infoExtract
                : card.infoExtract,
            tags: mergedTags,
            events: mergedEvents,
            audio: card.audio
              ? {
                  ...card.audio,
                  transcript:
                    ('transcript' in aiRes ? aiRes.transcript : undefined) ||
                    card.audio.transcript,
                }
              : card.audio,
            aiPending: false,
          },
          { baseUpdateTime: card.updateTime }
        );

        return { success: true };
      } catch (err: unknown) {
        return {
          success: false,
          error: redactSensitiveTokens(
            err instanceof Error ? err.message : 'AI analysis request failed'
          ),
        };
      }
    },
    [cards, updateCard]
  );

  const toggleEventReminders = useCallback(async (): Promise<
    NotificationPermission | 'unsupported'
  > => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }

    if (remindersEnabled) {
      setRemindersEnabled(false);
      try {
        window.localStorage.setItem(REMINDERS_STORAGE_KEY, 'false');
      } catch {}
      return Notification.permission;
    }

    let perm: NotificationPermission = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }

    if (perm === 'granted') {
      setRemindersEnabled(true);
      try {
        window.localStorage.setItem(REMINDERS_STORAGE_KEY, 'true');
      } catch {}
    } else {
      setRemindersEnabled(false);
    }
    return perm;
  }, [remindersEnabled]);

  // Periodically notify about upcoming due events when desktop notifications are enabled
  useEffect(() => {
    if (!remindersEnabled || typeof window === 'undefined' || typeof Notification === 'undefined') {
      return;
    }
    if (Notification.permission !== 'granted') return;

    const checkUpcoming = () => {
      const now = Date.now();
      let sentIds: string[] = [];
      try {
        const raw = window.localStorage.getItem(NOTIFIED_EVENTS_KEY);
        if (raw) sentIds = JSON.parse(raw);
      } catch {
        sentIds = [];
      }
      const sentSet = new Set(Array.isArray(sentIds) ? sentIds : []);
      let changed = false;

      for (const card of cards) {
        if (card.targetState !== 0 || !card.events?.length) continue;
        for (const ev of card.events) {
          if (ev.check === 1 || !ev.time || sentSet.has(ev.eventId)) continue;
          const diff = ev.time - now;
          if (diff <= 60 * 60 * 1000 && diff >= -15 * 60 * 1000) {
            try {
              new Notification(ev.title || card.title || 'Essential Reminder', {
                body:
                  diff <= 0
                    ? 'Happening now in Essential Space'
                    : `Upcoming at ${new Date(ev.time).toLocaleTimeString('en-US', {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}`,
                tag: `essential-ev-${ev.eventId}`,
              });
              sentSet.add(ev.eventId);
              changed = true;
            } catch {
              // ignore browser notification failures
            }
          }
        }
      }

      if (changed) {
        try {
          window.localStorage.setItem(
            NOTIFIED_EVENTS_KEY,
            JSON.stringify(Array.from(sentSet).slice(-100))
          );
        } catch {}
      }
    };

    checkUpcoming();
    const id = window.setInterval(checkUpcoming, 60_000);
    return () => window.clearInterval(id);
  }, [cards, remindersEnabled]);

  const updateProfile = useCallback(
    async (patch: {
      nickName?: string;
      userName?: string;
      handle?: string;
      bio?: string;
      deviceLabel?: string;
    }): Promise<boolean> => {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(patch),
        });
        if (!res.ok) return false;
        const json = await res.json();
        if (json?.user) {
          setUser(json.user);
          await saveDbAuth(toRuntimeUser(json.user));
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // still proceed with full local cleanup
    }

    await clearAllDbData();

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('essential_search_recent');
        window.localStorage.removeItem('essential_library_filters_enabled');
        window.localStorage.removeItem(REMINDERS_STORAGE_KEY);
        window.localStorage.removeItem(NOTIFIED_EVENTS_KEY);
      } catch {
        // ignore storage errors
      }
    }

    setUser(null);
    setCards([]);
    setCollections([]);
    setPendingCount(0);
    setSyncQueue([]);
    setLastSyncTime(null);
    setSessionExpired(false);
    setRemindersEnabled(false);
    router.replace('/login');
  }, [router]);

  const value: SyncContextValue = {
    user,
    authLoading,
    sessionExpired,
    cards,
    collections,
    dismissedSuggestions,
    lastSyncTime,
    syncState,
    syncError,
    isOnline,
    pendingCount,
    syncQueue,
    conflictCards,
    syncIntervalMs,
    setSyncIntervalMs,
    syncNow,
    precacheAllMedia,
    retryQueueItem,
    discardQueueItem,
    refreshFromDb,
    createCard,
    reanalyzeCardWithAi,
    updateCard,
    toggleTodo,
    trashCards,
    restoreCards,
    hardDeleteCards,
    emptyTrash,
    assignCollections,
    createCollection,
    renameCollection,
    updateCollectionAppearance,
    deleteCollection,
    dismissSuggestion,
    resolveCardConflict,
    remindersEnabled,
    toggleEventReminders,
    updateProfile,
    logout,
  };

  // Expose queue flusher helper for manual diagnostics in dev/tests without leaking tokens
  void flushSyncQueue;
  void setDbMeta;

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSync must be used inside SyncProvider');
  }
  return ctx;
}
