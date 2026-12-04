import Dexie, { type Table } from 'dexie';
import type { Card, Collection, NothingUser } from '@/types';
import { reconcileCardsWithRemote } from '@/lib/card-serialization';

export type SyncAction =
  | 'CREATE_CARD'
  | 'UPDATE_CARD'
  | 'TRASH_CARD'
  | 'RESTORE_CARD'
  | 'HARD_DELETE_CARD'
  | 'CREATE_COLLECTION'
  | 'UPDATE_COLLECTION'
  | 'DELETE_COLLECTION'
  | 'TOGGLE_TODO'
  | 'ASSIGN_COLLECTIONS';

export interface SyncQueueItem {
  id: string;
  entityId: string;
  action: SyncAction;
  payload: any;
  baseUpdateTime?: number;
  timestamp: number;
  retries: number;
  nextRetryAt?: number;
  lastError?: string;
  status: 'pending' | 'processing' | 'failed';
}

interface MediaCacheItem {
  key: string; // e.g., `${cardId}:image` or `${cardId}:audio`
  cardId: string;
  kind: 'image' | 'audio';
  blob: Blob;
  mimeType: string;
  remoteUrl?: string;
  pendingUpload?: boolean;
  duration?: number;
  peaks?: number[];
  updatedAt: number;
}

interface AppMetadata {
  key: string;
  value: any;
}

interface DismissedSuggestion {
  id: string;
  dismissedAt: number;
}

class EssentialSpaceDB extends Dexie {
  cards!: Table<Card, string>;
  collections!: Table<Collection, string>;
  auth!: Table<NothingUser, string>;
  meta!: Table<AppMetadata, string>;
  dismissedSuggestions!: Table<DismissedSuggestion, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  mediaCache!: Table<MediaCacheItem, string>;

  constructor() {
    super('EssentialSpaceDB');
    this.version(1).stores({
      cards: 'cardId, userId, targetState, type, createTime, updateTime, collectionId',
      collections: 'collectionId, userId, name, updateTime',
      auth: 'uuid',
      meta: 'key',
      dismissedSuggestions: 'id, dismissedAt',
      syncQueue: 'id, action, timestamp',
    });

    this.version(2)
      .stores({
        cards: 'cardId, userId, targetState, type, createTime, updateTime, collectionId',
        collections: 'collectionId, userId, name, updateTime',
        auth: 'uuid',
        meta: 'key',
        dismissedSuggestions: 'id, dismissedAt',
        syncQueue: 'id, entityId, action, status, nextRetryAt, timestamp',
        mediaCache: 'key, cardId, kind, updatedAt',
      })
      .upgrade(async (tx) => {
        const items = await tx.table('syncQueue').toArray();
        for (const item of items) {
          if (!item.entityId || !item.status) {
            await tx.table('syncQueue').update(item.id, {
              entityId: item.entityId || item.payload?.cardId || item.payload?.collectionId || item.id,
              status: item.status || 'pending',
            });
          }
        }
      });
  }
}

export const db = new EssentialSpaceDB();

export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

export async function getDbCards(options?: {
  targetState?: number;
  type?: string;
  collectionId?: string;
  search?: string;
}): Promise<Card[]> {
  if (!isBrowser()) return [];

  let cards = await db.cards.orderBy('createTime').reverse().toArray();

  if (options) {
    if (options.targetState !== undefined) {
      cards = cards.filter((c) => c.targetState === options.targetState);
    }
    if (options.type && options.type !== 'ALL') {
      cards = cards.filter((c) => c.type === options.type);
    }
    if (options.collectionId) {
      if (options.collectionId === 'NONE') {
        cards = cards.filter(
          (c) => !c.collectionId && (!c.collectionIds || c.collectionIds.length === 0)
        );
      } else {
        cards = cards.filter(
          (c) =>
            c.collectionId === options.collectionId ||
            c.collectionIds?.includes(options.collectionId!)
        );
      }
    }
    if (options.search) {
      const q = options.search.toLowerCase();
      cards = cards.filter(
        (c) =>
          (c.title && c.title.toLowerCase().includes(q)) ||
          (c.summary && c.summary.toLowerCase().includes(q)) ||
          (c.content && c.content.toLowerCase().includes(q)) ||
          (c.audio?.transcript && c.audio.transcript.toLowerCase().includes(q)) ||
          (c.tags && c.tags.some((t) => t.toLowerCase().includes(q))) ||
          (c.events && c.events.some((e) => e.title.toLowerCase().includes(q)))
      );
    }
  }

  return cards;
}

export async function saveDbCards(
  cards: Card[],
  replaceAll = false,
  baseUpdateTimes?: Map<string, number>
): Promise<{ conflictCount: number }> {
  if (!isBrowser()) return { conflictCount: 0 };

  let conflictCount = 0;

  await db.transaction('rw', db.cards, db.syncQueue, async () => {
    if (replaceAll) {
      const [localCards, queueItems] = await Promise.all([
        db.cards.toArray(),
        db.syncQueue.toArray(),
      ]);

      const queuedCardIds = new Set<string>();
      const inferredBaseTimes = new Map<string, number>(baseUpdateTimes || []);
      for (const q of queueItems) {
        if (q.entityId) {
          queuedCardIds.add(q.entityId);
          if (q.baseUpdateTime && !inferredBaseTimes.has(q.entityId)) {
            inferredBaseTimes.set(q.entityId, q.baseUpdateTime);
          }
        }
      }

      const reconciled = reconcileCardsWithRemote({
        remoteCards: cards,
        localCards,
        queuedCardIds,
        baseUpdateTimes: inferredBaseTimes,
      });

      conflictCount = reconciled.conflictCount;
      await db.cards.clear();
      if (reconciled.mergedCards.length > 0) {
        await db.cards.bulkPut(reconciled.mergedCards);
      }
    } else if (cards.length > 0) {
      await db.cards.bulkPut(cards);
    }
  });

  return { conflictCount };
}

export async function updateDbCard(cardId: string, changes: Partial<Card>): Promise<void> {
  if (!isBrowser()) return;
  await db.cards.update(cardId, changes);
}

export async function getDbCollections(): Promise<Collection[]> {
  if (!isBrowser()) return [];
  const list = await db.collections.toArray();
  return list.sort((a, b) => (b.updateTime || 0) - (a.updateTime || 0));
}

const DELETED_COLLECTION_TOMBSTONES_KEY = 'deletedCollectionTombstones';
const COLLECTION_TOMBSTONE_TTL_MS = 10 * 60 * 1000;

export async function markCollectionDeletedTombstone(collectionId: string): Promise<void> {
  if (!isBrowser()) return;
  await db.transaction('rw', db.meta, async () => {
    const existing = await db.meta.get(DELETED_COLLECTION_TOMBSTONES_KEY);
    const now = Date.now();
    const map: Record<string, number> = {};
    if (existing?.value && typeof existing.value === 'object') {
      for (const [id, exp] of Object.entries(existing.value as Record<string, number>)) {
        if (typeof exp === 'number' && exp > now) {
          map[id] = exp;
        }
      }
    }
    map[collectionId] = now + COLLECTION_TOMBSTONE_TTL_MS;
    await db.meta.put({ key: DELETED_COLLECTION_TOMBSTONES_KEY, value: map });
  });
}

export async function saveDbCollections(
  collections: Collection[],
  replaceAll = false
): Promise<void> {
  if (!isBrowser()) return;

  await db.transaction('rw', [db.collections, db.cards, db.syncQueue, db.meta], async () => {
    let finalCollections = collections;

    if (replaceAll) {
      const [localCols, queueItems, tombstoneMeta] = await Promise.all([
        db.collections.toArray(),
        db.syncQueue.toArray(),
        db.meta.get(DELETED_COLLECTION_TOMBSTONES_KEY),
      ]);

      const queuedCollectionIds = new Set(
        queueItems
          .filter(
            (q) =>
              q.action === 'CREATE_COLLECTION' ||
              q.action === 'UPDATE_COLLECTION' ||
              q.action === 'DELETE_COLLECTION'
          )
          .map((q) => q.entityId)
      );

      const deletedIds = new Set(
        queueItems
          .filter((q) => q.action === 'DELETE_COLLECTION')
          .map((q) => q.entityId)
      );

      const now = Date.now();
      const activeTombstones: Record<string, number> = {};
      let tombstonesChanged = false;
      if (tombstoneMeta?.value && typeof tombstoneMeta.value === 'object') {
        for (const [id, exp] of Object.entries(tombstoneMeta.value as Record<string, number>)) {
          if (typeof exp === 'number' && exp > now) {
            activeTombstones[id] = exp;
            deletedIds.add(id);
          } else {
            tombstonesChanged = true;
          }
        }
      }
      if (tombstonesChanged) {
        await db.meta.put({ key: DELETED_COLLECTION_TOMBSTONES_KEY, value: activeTombstones });
      }

      const localById = new Map(localCols.map((c) => [c.collectionId, c]));
      const mergedCols: Collection[] = [];
      const seen = new Set<string>();

      for (const remoteCol of collections) {
        if (deletedIds.has(remoteCol.collectionId)) continue;
        seen.add(remoteCol.collectionId);
        const localCol = localById.get(remoteCol.collectionId);
        if (queuedCollectionIds.has(remoteCol.collectionId) && localCol) {
          mergedCols.push({ ...localCol, pendingSync: true });
          continue;
        }
        mergedCols.push({
          ...remoteCol,
          coverCardId: localCol?.coverCardId,
          color: remoteCol.color || localCol?.color,
        });
      }

      const recentThreshold = Date.now() - 120_000;
      for (const localCol of localCols) {
        if (!seen.has(localCol.collectionId) && !deletedIds.has(localCol.collectionId)) {
          const isRecentlyCreated =
            typeof localCol.updateTime === 'number' && localCol.updateTime >= recentThreshold;
          if (
            queuedCollectionIds.has(localCol.collectionId) ||
            localCol.pendingSync ||
            isRecentlyCreated
          ) {
            mergedCols.push(localCol);
          }
        }
      }

      finalCollections = mergedCols;
    }

    const activeCards = await db.cards.where('targetState').equals(0).toArray();
    const countMap = new Map<string, number>();

    for (const c of activeCards) {
      const cIds =
        c.collectionIds && c.collectionIds.length > 0
          ? c.collectionIds
          : c.collectionId
            ? [c.collectionId]
            : [];
      for (const cid of Array.from(new Set(cIds))) {
        countMap.set(cid, (countMap.get(cid) || 0) + 1);
      }
    }

    const withCounts = finalCollections.map((col) => ({
      ...col,
      cardCount: countMap.get(col.collectionId) ?? col.cardCount ?? 0,
    }));

    if (replaceAll) {
      await db.collections.clear();
    }
    if (withCounts.length > 0) {
      await db.collections.bulkPut(withCounts);
    }
  });
}

export async function saveDbCollection(collection: Collection): Promise<void> {
  if (!isBrowser()) return;
  await db.collections.put(collection);
}

export async function deleteDbCollection(collectionId: string): Promise<void> {
  if (!isBrowser()) return;
  await db.collections.delete(collectionId);
}

export async function saveDbAuth(user: NothingUser): Promise<void> {
  if (!isBrowser()) return;
  // Never store raw bearer tokens or refresh tokens in IndexedDB; HttpOnly cookie owns credentials.
  const sanitized: NothingUser = {
    uuid: user.uuid,
    email: user.email,
    userName: user.userName,
    nickName: user.nickName,
    avatarLink: user.avatarLink,
    country: user.country,
    token: user.isDemo ? 'DEMO_MODE' : 'SESSION_COOKIE',
    isDemo: Boolean(user.isDemo),
    hasRefreshToken: Boolean(user.refreshToken || user.hasRefreshToken),
    handle: user.handle,
    bio: user.bio,
    deviceLabel: user.deviceLabel,
    joinedAt: user.joinedAt,
  };
  await db.auth.clear();
  await db.auth.put(sanitized);
}

export async function setDbMeta(key: string, value: any): Promise<void> {
  if (!isBrowser()) return;
  await db.meta.put({ key, value });
}

export async function getDbMeta<T = any>(key: string): Promise<T | null> {
  if (!isBrowser()) return null;
  const item = await db.meta.get(key);
  return item ? (item.value as T) : null;
}

export async function getDbDismissedSuggestions(): Promise<string[]> {
  if (!isBrowser()) return [];
  const items = await db.dismissedSuggestions.toArray();
  return items.map((i) => i.id);
}

export async function dismissDbSuggestion(id: string): Promise<void> {
  if (!isBrowser()) return;
  await db.dismissedSuggestions.put({ id, dismissedAt: Date.now() });
}

// --- Sync Queue Operations ---

export async function getPendingSyncQueue(): Promise<SyncQueueItem[]> {
  if (!isBrowser()) return [];
  return db.syncQueue.orderBy('timestamp').toArray();
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  if (!isBrowser()) return;
  await db.syncQueue.delete(id);
}

export async function updateSyncQueueItem(
  id: string,
  changes: Partial<SyncQueueItem>
): Promise<void> {
  if (!isBrowser()) return;
  await db.syncQueue.update(id, changes);
}

// --- Media Cache Operations ---

export async function cacheMediaBlob(item: MediaCacheItem): Promise<void> {
  if (!isBrowser()) return;
  await db.mediaCache.put(item);
}

export async function getCachedMediaBlob(key: string): Promise<MediaCacheItem | undefined> {
  if (!isBrowser()) return undefined;
  return db.mediaCache.get(key);
}

export async function removeCachedMediaForCard(cardId: string): Promise<void> {
  if (!isBrowser()) return;
  await db.mediaCache.where('cardId').equals(cardId).delete();
}

export async function getMediaCacheStats(): Promise<{ count: number; totalBytes: number }> {
  if (!isBrowser()) return { count: 0, totalBytes: 0 };
  const items = await db.mediaCache.toArray();
  let totalBytes = 0;
  for (const item of items) {
    totalBytes += item.blob?.size || 0;
  }
  return { count: items.length, totalBytes };
}

export async function clearMediaCache(): Promise<void> {
  if (!isBrowser()) return;
  await db.mediaCache.clear();
}

export async function clearAllDbData(): Promise<void> {
  if (!isBrowser()) return;
  await Promise.all([
    db.cards.clear(),
    db.collections.clear(),
    db.auth.clear(),
    db.meta.clear(),
    db.dismissedSuggestions.clear(),
    db.syncQueue.clear(),
    db.mediaCache.clear(),
  ]);
}
