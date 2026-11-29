import type { SyncAction, SyncQueueItem } from '@/lib/db';

export const MAX_BACKOFF_MS = 60_000;

/**
 * Exponential backoff delay with deterministic ceiling for safe offline retries.
 */
export function computeBackoffMs(retries: number, jitterMs = 0): number {
  const safeRetries = Math.max(0, Math.min(retries, 8));
  const base = Math.min(1000 * Math.pow(2, safeRetries), MAX_BACKOFF_MS);
  return base + Math.max(0, Math.min(jitterMs, 1000));
}

export interface IncomingQueueOperation {
  entityId: string;
  action: SyncAction;
  payload: any;
  baseUpdateTime?: number;
  timestamp: number;
}

/**
 * Pure coalescing engine for deduplicating and merging offline mutations before enqueueing.
 * Prevents duplicate network mutations when the user edits the same note/task rapidly or offline.
 */
export function coalesceSyncQueue(
  existingQueue: SyncQueueItem[],
  incoming: IncomingQueueOperation,
  generateId: () => string
): SyncQueueItem[] {
  const queue = existingQueue.map((item) => ({ ...item }));
  const sameEntity = queue.filter((q) => q.entityId === incoming.entityId);

  // If entity was created offline and not yet synced, any delete cancels the pending create cleanly.
  if (incoming.action === 'HARD_DELETE_CARD') {
    const hasPendingCreate = sameEntity.some((q) => q.action === 'CREATE_CARD');
    if (hasPendingCreate) {
      return queue.filter((q) => q.entityId !== incoming.entityId);
    }
    return [
      ...queue.filter((q) => q.entityId !== incoming.entityId),
      {
        id: generateId(),
        ...incoming,
        retries: 0,
        status: 'pending',
      },
    ];
  }

  if (incoming.action === 'DELETE_COLLECTION') {
    const hasPendingCreate = sameEntity.some((q) => q.action === 'CREATE_COLLECTION');
    if (hasPendingCreate) {
      return queue.filter((q) => q.entityId !== incoming.entityId);
    }
    return [
      ...queue.filter((q) => q.entityId !== incoming.entityId),
      {
        id: generateId(),
        ...incoming,
        retries: 0,
        status: 'pending',
      },
    ];
  }

  // Merge updates/toggles/collections into an un-flushed CREATE_CARD
  const pendingCreateIdx = queue.findIndex(
    (q) => q.entityId === incoming.entityId && q.action === 'CREATE_CARD'
  );
  if (
    pendingCreateIdx >= 0 &&
    (incoming.action === 'UPDATE_CARD' ||
      incoming.action === 'TOGGLE_TODO' ||
      incoming.action === 'ASSIGN_COLLECTIONS' ||
      incoming.action === 'TRASH_CARD' ||
      incoming.action === 'RESTORE_CARD')
  ) {
    const prev = queue[pendingCreateIdx];
    queue[pendingCreateIdx] = {
      ...prev,
      payload: {
        ...prev.payload,
        ...incoming.payload,
        card: incoming.payload?.card || prev.payload?.card,
      },
      timestamp: incoming.timestamp,
      nextRetryAt: undefined,
      lastError: undefined,
      status: 'pending',
    };
    return queue;
  }

  // Coalesce repeated UPDATE_CARD / TOGGLE_TODO / ASSIGN_COLLECTIONS for the same card,
  // preserving the earliest baseUpdateTime so remote conflict checks compare against pre-edit state.
  const isCardMutation =
    incoming.action === 'UPDATE_CARD' ||
    incoming.action === 'TOGGLE_TODO' ||
    incoming.action === 'ASSIGN_COLLECTIONS';

  if (isCardMutation) {
    const existingUpdateIdx = queue.findIndex(
      (q) =>
        q.entityId === incoming.entityId &&
        (q.action === 'UPDATE_CARD' ||
          q.action === 'TOGGLE_TODO' ||
          q.action === 'ASSIGN_COLLECTIONS')
    );
    if (existingUpdateIdx >= 0) {
      const prev = queue[existingUpdateIdx];
      queue[existingUpdateIdx] = {
        ...prev,
        action: incoming.action === 'UPDATE_CARD' ? 'UPDATE_CARD' : prev.action,
        payload: { ...prev.payload, ...incoming.payload },
        baseUpdateTime: prev.baseUpdateTime ?? incoming.baseUpdateTime,
        timestamp: incoming.timestamp,
        nextRetryAt: undefined,
        lastError: undefined,
        status: 'pending',
      };
      return queue;
    }
  }

  // Coalesce repeated TRASH_CARD / RESTORE_CARD flips
  if (incoming.action === 'TRASH_CARD' || incoming.action === 'RESTORE_CARD') {
    const filtered = queue.filter(
      (q) =>
        !(
          q.entityId === incoming.entityId &&
          (q.action === 'TRASH_CARD' || q.action === 'RESTORE_CARD')
        )
    );
    filtered.push({
      id: generateId(),
      ...incoming,
      retries: 0,
      status: 'pending',
    });
    return filtered;
  }

  // Coalesce UPDATE_COLLECTION into CREATE_COLLECTION or previous UPDATE_COLLECTION
  if (incoming.action === 'UPDATE_COLLECTION') {
    const createColIdx = queue.findIndex(
      (q) => q.entityId === incoming.entityId && q.action === 'CREATE_COLLECTION'
    );
    if (createColIdx >= 0) {
      queue[createColIdx] = {
        ...queue[createColIdx],
        payload: { ...queue[createColIdx].payload, ...incoming.payload },
        timestamp: incoming.timestamp,
      };
      return queue;
    }

    const updateColIdx = queue.findIndex(
      (q) => q.entityId === incoming.entityId && q.action === 'UPDATE_COLLECTION'
    );
    if (updateColIdx >= 0) {
      queue[updateColIdx] = {
        ...queue[updateColIdx],
        payload: { ...queue[updateColIdx].payload, ...incoming.payload },
        timestamp: incoming.timestamp,
        nextRetryAt: undefined,
        lastError: undefined,
        status: 'pending',
      };
      return queue;
    }
  }

  queue.push({
    id: generateId(),
    ...incoming,
    retries: 0,
    status: 'pending',
  });
  return queue;
}
