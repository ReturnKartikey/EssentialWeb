import type { Card, NothingUser } from '@/types';
import {
  db,
  getCachedMediaBlob,
  getPendingSyncQueue,
  isBrowser,
  removeCachedMediaForCard,
  updateDbCard,
  updateSyncQueueItem,
  type SyncQueueItem,
} from '@/lib/db';
import {
  coalesceSyncQueue,
  computeBackoffMs,
  type IncomingQueueOperation,
} from '@/lib/sync-queue-utils';
import {
  bulkHardDeleteCloudCards,
  createCloudCard,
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
import { redactSensitiveTokens } from '@/lib/security';
import { generateUuid } from '@/lib/uuid';
import { getSavedAiLanguage } from '@/lib/languages';

export const SYNC_CHANNEL_NAME = 'essential_space_sync';

export function broadcastSyncUpdate(reason = 'updated') {
  if (!isBrowser()) return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ type: reason, at: Date.now() });
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel failures
  }
}

/**
 * Enqueues an offline/deferred mutation into Dexie syncQueue with deduplication & coalescing.
 */
export async function enqueueOfflineOperation(
  incoming: Omit<IncomingQueueOperation, 'timestamp'> & { timestamp?: number }
): Promise<SyncQueueItem[]> {
  if (!isBrowser()) return [];

  let updatedQueue: SyncQueueItem[] = [];
  await db.transaction('rw', db.syncQueue, async () => {
    const current = await db.syncQueue.orderBy('timestamp').toArray();
    updatedQueue = coalesceSyncQueue(
      current,
      {
        ...incoming,
        timestamp: incoming.timestamp ?? Date.now(),
      },
      generateUuid
    );
    await db.syncQueue.clear();
    if (updatedQueue.length > 0) {
      await db.syncQueue.bulkPut(updatedQueue);
    }
  });

  broadcastSyncUpdate('queue-updated');
  return updatedQueue;
}

export interface FlushQueueResult {
  pushedCount: number;
  conflictCount: number;
  failedCount: number;
  remainingCount: number;
  lastError?: string;
}

/**
 * Drains ready operations in `db.syncQueue` FIFO, uploading pending offline media blobs first,
 * respecting exponential backoff and halting silent overwrites on 300007 conflicts.
 */
export async function flushSyncQueue(user: NothingUser): Promise<FlushQueueResult> {
  if (!isBrowser() || user.isDemo) {
    return { pushedCount: 0, conflictCount: 0, failedCount: 0, remainingCount: 0 };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const q = await getPendingSyncQueue();
    return {
      pushedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      remainingCount: q.length,
      lastError: 'Device is offline. Changes will sync automatically on reconnect.',
    };
  }

  const queue = await getPendingSyncQueue();
  let pushedCount = 0;
  let conflictCount = 0;
  let failedCount = 0;
  let lastError: string | undefined;
  const now = Date.now();

  for (const item of queue) {
    if (item.nextRetryAt && item.nextRetryAt > now) {
      continue;
    }

    // Do not retry items already parked on an unresolved content conflict
    if (item.lastError?.startsWith('CONFLICT:')) {
      conflictCount++;
      continue;
    }

    await updateSyncQueueItem(item.id, { status: 'processing' });

    try {
      const outcome = await executeQueueItem(user, item);
      if (outcome.conflict) {
        conflictCount++;
        await updateSyncQueueItem(item.id, {
          status: 'failed',
          lastError: `CONFLICT: ${outcome.error || 'Modified on another device'}`,
        });
        continue;
      }

      if (!outcome.success) {
        failedCount++;
        const nextRetries = item.retries + 1;
        const safeErr = redactSensitiveTokens(outcome.error || 'Sync mutation failed');
        lastError = safeErr;
        await updateSyncQueueItem(item.id, {
          status: 'failed',
          retries: nextRetries,
          nextRetryAt: Date.now() + computeBackoffMs(nextRetries, Math.floor(Math.random() * 500)),
          lastError: safeErr,
        });
        continue;
      }

      await db.syncQueue.delete(item.id);
      pushedCount++;
    } catch (err: unknown) {
      failedCount++;
      const nextRetries = item.retries + 1;
      const safeErr = redactSensitiveTokens(
        err instanceof Error ? err.message : 'Unexpected sync queue error'
      );
      lastError = safeErr;
      await updateSyncQueueItem(item.id, {
        status: 'failed',
        retries: nextRetries,
        nextRetryAt: Date.now() + computeBackoffMs(nextRetries, Math.floor(Math.random() * 500)),
        lastError: safeErr,
      });
    }
  }

  const remaining = await db.syncQueue.count();
  if (pushedCount > 0 || conflictCount > 0) {
    broadcastSyncUpdate('queue-flushed');
  }

  return {
    pushedCount,
    conflictCount,
    failedCount,
    remainingCount: remaining,
    lastError,
  };
}

async function executeQueueItem(
  user: NothingUser,
  item: SyncQueueItem
): Promise<{ success: boolean; conflict?: boolean; error?: string }> {
  const token = user.token;

  switch (item.action) {
    case 'CREATE_CARD': {
      const card = (await db.cards.get(item.entityId)) || (item.payload?.card as Card | undefined);
      if (!card) return { success: true };

      let imageGcsKey = item.payload?.imageGcsKey as string | undefined;
      let audioGcsKey = item.payload?.audioGcsKey as string | undefined;
      let imageUrl = card.imageUrl;
      let audioUri = card.audio?.audioUri;

      // Upload offline-staged media blobs to Firebase Storage first
      const cachedImage = await getCachedMediaBlob(`${item.entityId}:image`);
      if (cachedImage?.pendingUpload && cachedImage.blob) {
        const mime = cachedImage.mimeType === 'image/webp' ? 'image/webp' : 'image/webp';
        const uploaded = await uploadMediaToGcs({
          nothingToken: token,
          userId: user.uuid,
          fileBlob: cachedImage.blob,
          contentType: mime,
          type: 'image',
          cardId: item.entityId,
        });
        imageGcsKey = uploaded.gcsKey;
        imageUrl = uploaded.downloadUrl;
        await db.mediaCache.update(cachedImage.key, {
          pendingUpload: false,
          remoteUrl: uploaded.downloadUrl,
          updatedAt: Date.now(),
        });
      }

      const cachedAudio = await getCachedMediaBlob(`${item.entityId}:audio`);
      if (cachedAudio?.pendingUpload && cachedAudio.blob) {
        const audioMime =
          cachedAudio.mimeType === 'audio/ogg' ||
          cachedAudio.mimeType === 'audio/mp4' ||
          cachedAudio.mimeType === 'audio/wav'
            ? cachedAudio.mimeType
            : 'audio/wav';
        const uploaded = await uploadMediaToGcs({
          nothingToken: token,
          userId: user.uuid,
          fileBlob: cachedAudio.blob,
          contentType: audioMime,
          type: 'audio',
          cardId: item.entityId,
        });
        audioGcsKey = uploaded.gcsKey;
        audioUri = uploaded.downloadUrl;
        await db.mediaCache.update(cachedAudio.key, {
          pendingUpload: false,
          remoteUrl: uploaded.downloadUrl,
          updatedAt: Date.now(),
        });
      }

      let title = card.title;
      let summary = card.summary;
      let bulletPoints = card.bulletPoints;
      let bulletPointsTitle = card.bulletPointsTitle;
      let infoExtract = card.infoExtract;
      let tags = card.tags;
      let transcript = card.audio?.transcript;
      let events = card.events;

      // Asynchronous AI enrichment when requested during optimistic capture or offline queueing
      if (item.payload?.runAiOnSync) {
        try {
          const lang = getSavedAiLanguage();
          if (audioGcsKey) {
            const aiRes = await requestAudioAiAnalysis({
              token,
              s3FileKey: audioGcsKey,
              imageS3FileKey: imageGcsKey,
              audioDurationMs: Math.max(1000, Math.round((card.audio?.duration || 10) * 1000)),
              userText: card.content || card.title,
              language: lang,
            });
            if (aiRes) {
              title = (!title || title === 'Voice Recording') ? (aiRes.title || title) : title;
              summary = aiRes.summary || summary;
              bulletPoints = aiRes.bulletPoints?.length ? aiRes.bulletPoints : bulletPoints;
              bulletPointsTitle = aiRes.bulletPointsTitle || bulletPointsTitle;
              tags = Array.from(new Set([...(tags || []), ...(aiRes.tags || [])]));
              transcript = aiRes.transcript || transcript;
              if (!events?.length && aiRes.events?.length) {
                events = aiRes.events.map((ev) => ({
                  ...ev,
                  eventId: ev.eventId || generateUuid(),
                  cardId: item.entityId,
                }));
              }
            }
          } else {
            const aiRes = await requestNothingAiAnalysis({
              token,
              promptType: card.type === 'LINK' ? 'SHARE_SHEET' : imageGcsKey ? 'IMG' : 'TEXT',
              userText: card.content || card.title,
              url: card.link?.url,
              linkPreviewMeta: card.link,
              s3FileKey: imageGcsKey,
              language: lang,
            });
            if (aiRes) {
              title = (!title || title === 'Quick Note' || title === 'Image Capture')
                ? (aiRes.title || title)
                : title;
              summary = aiRes.summary || summary;
              bulletPoints = aiRes.bulletPoints?.length ? aiRes.bulletPoints : bulletPoints;
              bulletPointsTitle = aiRes.bulletPointsTitle || bulletPointsTitle;
              infoExtract = aiRes.infoExtract?.length ? aiRes.infoExtract : infoExtract;
              tags = Array.from(new Set([...(tags || []), ...(aiRes.tags || [])]));
              if (!events?.length && aiRes.events?.length) {
                events = aiRes.events.map((ev) => ({
                  ...ev,
                  eventId: ev.eventId || generateUuid(),
                  cardId: item.entityId,
                }));
              }
            }
          }

          await updateDbCard(item.entityId, {
            title,
            summary,
            bulletPoints,
            bulletPointsTitle,
            infoExtract,
            tags,
            events,
            audio: card.audio
              ? {
                  ...card.audio,
                  audioUri,
                  transcript,
                }
              : undefined,
            imageUrl: imageUrl || card.imageUrl,
            aiPending: false,
          });
          broadcastSyncUpdate('ai-enriched');
        } catch {
          await updateDbCard(item.entityId, { aiPending: false });
          broadcastSyncUpdate('ai-enriched');
        }
      }

      const res = await createCloudCard({
        token,
        userId: user.uuid,
        cardId: item.entityId,
        type: card.type,
        title,
        content: card.content,
        summary,
        imageUrl,
        cachedImageUrl: card.cachedImageUrl,
        imageGcsKey,
        collectionId: card.collectionId,
        collectionIds: card.collectionIds,
        tags,
        bulletPoints,
        bulletPointsTitle,
        infoExtract,
        events,
        linkUrl: card.link?.url,
        linkMeta: card.link,
        audio: card.audio
          ? {
              audioUri,
              transcript,
              duration: card.audio.duration,
            }
          : undefined,
        audioGcsKey,
        captureFrom: card.captureFrom,
      });

      if (!res.success) {
        return { success: false, error: res.error };
      }

      if (res.card) {
        await updateDbCard(item.entityId, {
          ...res.card,
          audio: res.card.audio
            ? {
                ...res.card.audio,
                peaks: res.card.audio.peaks || card.audio?.peaks,
                duration: res.card.audio.duration || card.audio?.duration,
              }
            : card.audio,
          pendingSync: false,
          aiPending: false,
          syncError: undefined,
        });
      }

      if (card.targetState === 1) {
        await setCardTrashState(token, res.card || card, true);
      }

      return { success: true };
    }

    case 'UPDATE_CARD':
    case 'TOGGLE_TODO':
    case 'ASSIGN_COLLECTIONS': {
      const card = await db.cards.get(item.entityId);
      if (!card) return { success: true };

      const baseUpdateTimes = new Map<string, number>();
      if (item.baseUpdateTime) {
        baseUpdateTimes.set(card.cardId, item.baseUpdateTime);
      }

      const res = await updateCloudCards(token, [card], {
        forceOverwrite: Boolean(item.payload?.forceOverwrite),
        baseUpdateTimes,
      });

      if (res.conflictedCards && res.conflictedCards.length > 0) {
        return {
          success: false,
          conflict: true,
          error: 'Newer edits exist on your Nothing Phone.',
        };
      }

      if (!res.success) {
        return { success: false, error: res.error };
      }

      return { success: true };
    }

    case 'TRASH_CARD': {
      const card = await db.cards.get(item.entityId);
      if (!card) return { success: true };
      const res = await setCardTrashState(token, card, true);
      if (res.success) {
        await updateDbCard(card.cardId, { targetState: 1, pendingSync: false, syncError: undefined });
      }
      return res;
    }

    case 'RESTORE_CARD': {
      const card = await db.cards.get(item.entityId);
      if (!card) return { success: true };
      const res = await setCardTrashState(token, card, false);
      if (res.success) {
        await updateDbCard(card.cardId, { targetState: 0, pendingSync: false, syncError: undefined });
      }
      return res;
    }

    case 'HARD_DELETE_CARD': {
      const res = await bulkHardDeleteCloudCards(token, [item.entityId]);
      if (res.success) {
        await removeCachedMediaForCard(item.entityId);
      }
      return res;
    }

    case 'CREATE_COLLECTION': {
      const { name, color } = item.payload || {};
      if (!name) return { success: true };
      const res = await createCloudCollection(token, user.uuid, name, color);
      if (!res.success || !res.collection) {
        return { success: false, error: res.error };
      }

      const serverColId = res.collection.collectionId;
      const localColId = item.entityId;

      await db.transaction('rw', db.collections, db.cards, db.syncQueue, async () => {
        await db.collections.delete(localColId);
        await db.collections.put({ ...res.collection!, pendingSync: false });

        // Re-map any local cards referencing the temporary offline collection ID
        if (localColId !== serverColId) {
          const allCards = await db.cards.toArray();
          for (const c of allCards) {
            const hasCol =
              c.collectionId === localColId || c.collectionIds?.includes(localColId);
            if (hasCol) {
              const nextColIds = (c.collectionIds || (c.collectionId ? [c.collectionId] : [])).map(
                (id) => (id === localColId ? serverColId : id)
              );
              await db.cards.update(c.cardId, {
                collectionId: nextColIds[0],
                collectionIds: Array.from(new Set(nextColIds)),
              });
            }
          }
        }
      });

      return { success: true };
    }

    case 'UPDATE_COLLECTION': {
      const { name, color } = item.payload || {};
      return updateCloudCollection(token, item.entityId, name || 'Collection', color);
    }

    case 'DELETE_COLLECTION': {
      return deleteCloudCollection(token, item.entityId);
    }

    default:
      return { success: true };
  }
}
