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
  getDbCards,
  getDbCollections,
  getDbDismissedSuggestions,
  getDbMeta,
  getPendingSyncQueue,
  removeCachedMediaForCard,
  saveDbAuth,
  saveDbCollection,
  setDbMeta,
  updateDbCard,
} from '@/lib/db';
import { syncNothingCloud } from '@/lib/sync-engine';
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
  createCloudCard,
  setCardTrashState,
  updateCloudCards,
} from '@/lib/nothing-cards';
import {
  createCloudCollection,
  deleteCloudCollection,
  updateCloudCollection,
} from '@/lib/nothing-collections';
import { uploadMediaToGcs } from '@/lib/firebase-upload';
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
  conflictCards: Card[];
  syncIntervalMs: number;
  setSyncIntervalMs: (ms: number) => void;
  syncNow: () => Promise<SyncResult>;
  refreshFromDb: () => Promise<void>;
  createCard: (input: CreateCardInput) => Promise<Card>;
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
  deleteCollection: (collectionId: string) => Promise<void>;
  dismissSuggestion: (id: string) => Promise<void>;
  resolveCardConflict: (
    cardId: string,
    resolution: 'local' | 'remote' | 'both'
  ) => Promise<void>;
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
  const [syncIntervalMs, setSyncIntervalMsState] = useState<number>(() => {
    if (typeof window === 'undefined') return 30_000;
    const raw = window.localStorage.getItem(SYNC_INTERVAL_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : 30_000;
  });

  const userRef = useRef<SafeNothingUser | null>(null);
  userRef.current = user;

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

  const refreshFromDb = useCallback(async () => {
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
  }, []);

  const syncNow = useCallback(async (): Promise<SyncResult> => {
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
      await refreshFromDb();
      return {
        success: false,
        cardsCount: cards.length,
        collectionsCount: collections.length,
        lastSyncTime: lastSyncTime || 0,
        error: 'Offline. Pending edits are queued locally.',
      };
    }

    setSyncState('syncing');
    setSyncError(null);

    try {
      const result = await syncNothingCloud(toRuntimeUser(active));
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
      await refreshFromDb();
      return {
        success: false,
        cardsCount: cards.length,
        collectionsCount: collections.length,
        lastSyncTime: lastSyncTime || 0,
        error: msg,
      };
    }
  }, [cards.length, collections.length, lastSyncTime, refreshFromDb]);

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
          if (!cancelled) {
            setUser(null);
            setAuthLoading(false);
            router.replace('/login?expired=1');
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

    const handleVisibility = () => {
      if (
        !document.hidden &&
        navigator.onLine &&
        userRef.current &&
        !userRef.current.isDemo &&
        !sessionExpired
      ) {
        const last = lastSyncTime || 0;
        if (Date.now() - last > 10_000) {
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
    document.addEventListener('visibilitychange', handleVisibility);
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
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('essential:session-expired', handleSessionExpired);
      bc?.close();
    };
  }, [lastSyncTime, refreshFromDb, sessionExpired, syncNow]);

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
              }
            : undefined,
        pendingSync: !active.isDemo,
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
      await refreshFromDb();

      if (active.isDemo) {
        await db.cards.update(cardId, { pendingSync: false });
        await refreshFromDb();
        return optimisticCard;
      }

      const offlineOrQueued = async (reason?: string) => {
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
        if (reason) {
          await updateDbCard(cardId, { syncError: redactSensitiveTokens(reason) });
        }
        await refreshFromDb();
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await offlineOrQueued();
        return optimisticCard;
      }

      try {
        let imageGcsKey = input.imageGcsKey;
        let imageUrl = input.imageUrl;
        let audioGcsKey = input.audioGcsKey;
        let audioUri: string | undefined;

        if (input.imageBlob && !imageGcsKey) {
          const uploaded = await uploadMediaToGcs({
            nothingToken: 'SESSION_COOKIE',
            userId: active.uuid,
            fileBlob: input.imageBlob,
            contentType: input.imageMimeType || 'image/webp',
            type: 'image',
            cardId,
          });
          imageGcsKey = uploaded.gcsKey;
          imageUrl = uploaded.downloadUrl;
        }

        if (input.audioBlob && !audioGcsKey) {
          const uploaded = await uploadMediaToGcs({
            nothingToken: 'SESSION_COOKIE',
            userId: active.uuid,
            fileBlob: input.audioBlob,
            contentType: input.audioMimeType || 'audio/wav',
            type: 'audio',
            cardId,
          });
          audioGcsKey = uploaded.gcsKey;
          audioUri = uploaded.downloadUrl;
        }

        const res = await createCloudCard({
          token: 'SESSION_COOKIE',
          userId: active.uuid,
          cardId,
          type: optimisticCard.type,
          title: optimisticCard.title,
          content: optimisticCard.content,
          summary: optimisticCard.summary,
          imageUrl,
          cachedImageUrl: optimisticCard.cachedImageUrl,
          imageGcsKey,
          collectionId: optimisticCard.collectionId,
          collectionIds: optimisticCard.collectionIds,
          tags: optimisticCard.tags,
          bulletPoints: optimisticCard.bulletPoints,
          bulletPointsTitle: optimisticCard.bulletPointsTitle,
          infoExtract: optimisticCard.infoExtract,
          events: optimisticCard.events,
          linkUrl: input.linkUrl,
          linkMeta: input.linkMeta,
          audio:
            optimisticCard.audio
              ? {
                  audioUri,
                  transcript: input.audioTranscript,
                  duration: input.audioDuration,
                }
              : undefined,
          audioGcsKey,
          captureFrom: optimisticCard.captureFrom,
        });

        if (!res.success || !res.card) {
          await offlineOrQueued(res.error);
          return optimisticCard;
        }

        await updateDbCard(cardId, {
          ...res.card,
          pendingSync: false,
          syncError: undefined,
        });
        broadcastSyncUpdate('card-created');
        await refreshFromDb();
        return res.card;
      } catch (err: unknown) {
        await offlineOrQueued(err instanceof Error ? err.message : 'Offline capture queued');
        return optimisticCard;
      }
    },
    [collections, refreshFromDb]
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

      const idSet = new Set(cardIds);
      const targets = cards.filter((c) => idSet.has(c.cardId));
      const colMap = new Map(collections.map((c) => [c.collectionId, c.name]));
      const names = collectionIds
        .map((id) => colMap.get(id))
        .filter((x): x is string => Boolean(x));

      for (const c of targets) {
        await updateDbCard(c.cardId, {
          collectionIds,
          collectionId: collectionIds[0],
          collectionNames: names,
          collectionName: names.join(', '),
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
            action: 'ASSIGN_COLLECTIONS',
            payload: { collectionIds },
            baseUpdateTime: c.updateTime,
          });
        }
        await refreshFromDb();
        return;
      }

      const res = await bulkAssignCollectionCloudCards(
        'SESSION_COOKIE',
        targets,
        collectionIds
      );
      if (!res.success) {
        for (const c of targets) {
          await enqueueOfflineOperation({
            entityId: c.cardId,
            action: 'ASSIGN_COLLECTIONS',
            payload: { collectionIds },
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
    [cards, collections, refreshFromDb]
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

      await refreshFromDb();
      return res.collection;
    },
    [refreshFromDb]
  );

  const renameCollection = useCallback(
    async (collectionId: string, name: string, color?: string) => {
      const active = userRef.current;
      const trimmed = name.trim();
      if (!active || !trimmed) return;

      await db.collections.update(collectionId, {
        name: trimmed,
        color,
        updateTime: Date.now(),
        pendingSync: !active.isDemo,
      });
      await refreshFromDb();

      if (active.isDemo) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await enqueueOfflineOperation({
          entityId: collectionId,
          action: 'UPDATE_COLLECTION',
          payload: { name: trimmed, color },
        });
        await refreshFromDb();
        return;
      }

      const res = await updateCloudCollection('SESSION_COOKIE', collectionId, trimmed, color);
      if (!res.success) {
        await enqueueOfflineOperation({
          entityId: collectionId,
          action: 'UPDATE_COLLECTION',
          payload: { name: trimmed, color },
        });
      } else {
        await db.collections.update(collectionId, { pendingSync: false });
      }
      await refreshFromDb();
    },
    [refreshFromDb]
  );

  const deleteCollection = useCallback(
    async (collectionId: string) => {
      const active = userRef.current;
      if (!active) return;

      await db.collections.delete(collectionId);
      // Strip collection ref locally from affected cards cleanly
      const affected = cards.filter(
        (c) => c.collectionId === collectionId || c.collectionIds?.includes(collectionId)
      );
      for (const c of affected) {
        const nextIds = (c.collectionIds || (c.collectionId ? [c.collectionId] : [])).filter(
          (id) => id !== collectionId
        );
        await updateDbCard(c.cardId, {
          collectionIds: nextIds,
          collectionId: nextIds[0],
        });
      }
      await refreshFromDb();

      if (active.isDemo) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await enqueueOfflineOperation({
          entityId: collectionId,
          action: 'DELETE_COLLECTION',
          payload: {},
        });
        await refreshFromDb();
        return;
      }

      const res = await deleteCloudCollection('SESSION_COOKIE', collectionId);
      if (!res.success) {
        await enqueueOfflineOperation({
          entityId: collectionId,
          action: 'DELETE_COLLECTION',
          payload: {},
        });
      }
      await refreshFromDb();
    },
    [cards, refreshFromDb]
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
        window.localStorage.removeItem('essential_trash_retention_days');
        window.localStorage.removeItem('essential_trash_auto_purge');
      } catch {
        // ignore storage errors
      }
    }

    setUser(null);
    setCards([]);
    setCollections([]);
    setPendingCount(0);
    setLastSyncTime(null);
    setSessionExpired(false);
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
    conflictCards,
    syncIntervalMs,
    setSyncIntervalMs,
    syncNow,
    refreshFromDb,
    createCard,
    updateCard,
    toggleTodo,
    trashCards,
    restoreCards,
    hardDeleteCards,
    emptyTrash,
    assignCollections,
    createCollection,
    renameCollection,
    deleteCollection,
    dismissSuggestion,
    resolveCardConflict,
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
