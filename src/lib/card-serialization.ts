import type { Card, CardConflictSnapshot } from '@/types';

function makeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Pure helper to apply editable Card fields onto Nothing OS Room's `client_request_response` JSON.
 * Preserves existing non-text resources (IMG, AUDIO, PDF, LINK) while keeping TEXT, events, tags, and collections in sync.
 */
export function applyCardToRawClientResponse(
  card: Card,
  existingCr: Record<string, any> | null | undefined,
  now: number
): Record<string, any> {
  const colIds =
    card.collectionIds && card.collectionIds.length > 0
      ? Array.from(new Set(card.collectionIds))
      : card.collectionId
        ? [card.collectionId]
        : [];

  const cr: Record<string, any> =
    existingCr && typeof existingCr === 'object'
      ? JSON.parse(JSON.stringify(existingCr))
      : {
          cards: {},
          card_resources: [],
          card_analysis: [],
          card_events: [],
          card_collection_cross_ref: [],
          card_hashtag_cross_ref: [],
        };

  if (!cr.cards || typeof cr.cards !== 'object') {
    cr.cards = {};
  }

  cr.cards.card_id = card.cardId;
  if (card.title !== undefined) cr.cards.title = card.title;
  if (card.summary !== undefined) {
    cr.cards.summary = card.summary;
  } else if (card.content !== undefined && !cr.cards.summary) {
    cr.cards.summary = card.content;
  }
  cr.cards.type = card.type || cr.cards.type || 'TEXT';
  cr.cards.create_time = card.createTime || cr.cards.create_time || now;
  cr.cards.update_time = now;
  cr.cards.target_state = card.targetState ?? cr.cards.target_state ?? 0;
  cr.cards.collection_id = colIds[0] || null;
  if (card.captureFrom) {
    cr.cards.capture_from = card.captureFrom;
  } else if (!cr.cards.capture_from) {
    cr.cards.capture_from =
      card.type === 'LINK' ? 'share_sheet' : card.type === 'AUDIO' ? 'recording' : 'note';
  }

  if (!Array.isArray(cr.card_resources)) {
    cr.card_resources = [];
  }

  let resourceMask = Number(cr.cards.resource_mask || 0);

  // Sync TEXT / NOTE_TEXT / CLIPPED_TEXT resource body if card.content is provided
  if (typeof card.content === 'string') {
    const textIdx = cr.card_resources.findIndex(
      (r: any) =>
        r?.raw_type === 'TEXT' ||
        r?.raw_type === 'NOTE_TEXT' ||
        r?.raw_type === 'CLIPPED_TEXT'
    );
    if (textIdx >= 0) {
      cr.card_resources[textIdx] = {
        ...cr.card_resources[textIdx],
        data: card.content,
        update_time: now,
      };
    } else if (card.content.trim().length > 0) {
      cr.card_resources.push({
        card_resource_id: makeId(),
        raw_type: 'TEXT',
        data: card.content,
        mime_type: 'text/plain',
        is_primary: cr.card_resources.length === 0,
        create_time: card.createTime || now,
        update_time: now,
      });
      resourceMask |= 128;
    }
  }

  // Ensure/update LINK resource if LINK card
  if (card.type === 'LINK' && card.link?.url) {
    const linkIdx = cr.card_resources.findIndex((r: any) => r?.raw_type === 'LINK');
    const linkMeta = JSON.stringify({
      fav_icon: card.link.favicon || '',
      type: 'website',
      title: card.link.title || card.title || '',
      description: card.link.description || card.summary || '',
      domain: card.link.domain || '',
      site_name: card.link.siteName || '',
      preview: card.link.preview || card.imageUrl || '',
    });

    if (linkIdx >= 0) {
      cr.card_resources[linkIdx] = {
        ...cr.card_resources[linkIdx],
        data: card.link.url,
        metadata: linkMeta,
        update_time: now,
      };
    } else {
      cr.card_resources.push({
        card_resource_id: makeId(),
        raw_type: 'LINK',
        data: card.link.url,
        mime_type: 'text/plain',
        is_primary: true,
        metadata: linkMeta,
        create_time: card.createTime || now,
        update_time: now,
      });
    }
    resourceMask |= 512;
  }

  cr.card_resources = cr.card_resources.map((r: any) => ({
    ...r,
    data: typeof r.data === 'string' ? r.data : '',
  }));

  cr.cards.resource_mask = resourceMask;

  // Sync card_events (updates existing, preserves additions/deletions)
  if (Array.isArray(card.events)) {
    const existingById = new Map<string, any>();
    if (Array.isArray(cr.card_events)) {
      for (const rawEv of cr.card_events) {
        const key = rawEv?.special_key || rawEv?.card_event_id;
        if (key) existingById.set(String(key), rawEv);
      }
    }

    cr.card_events = card.events.map((ev) => {
      const prev = existingById.get(ev.eventId);
      if (prev) {
        return {
          ...prev,
          title: ev.title,
          content: ev.content ?? prev.content ?? '',
          check: ev.check === 1,
          is_potential_reminder: ev.isPotentialReminder ? 1 : 0,
          time: ev.time ?? prev.time ?? now,
          update_time: now,
        };
      }
      return {
        type: 2,
        title: ev.title,
        content: ev.content || '',
        check: ev.check === 1,
        is_potential_reminder: ev.isPotentialReminder ? 1 : 0,
        time: ev.time || now,
        update_time: now,
        special_key: ev.eventId,
        start_time: -1,
        end_time: -1,
      };
    });
  }

  // Sync tags if present
  if (Array.isArray(card.tags)) {
    cr.card_hashtag_cross_ref = card.tags
      .map((t) => t.trim())
      .filter(Boolean)
      .map((tag) => ({
        hashtag_id: tag.toLowerCase(),
        hashtag_name: tag,
        create_time: now,
      }));
  }

  // Sync collections cross-references
  cr.card_collection_cross_ref = colIds.map((id) => ({
    collection_id: id,
    create_time: now,
  }));

  return cr;
}

/**
 * Extracts lightweight editable text/tags/title summary from a raw Room client_request_response payload
 * so conflict inspection and 300007 detection don't drop phone-authored edits.
 */
export function extractRemoteSummaryFromCr(
  cr: Record<string, any>,
  fallbackCard: Card
): Card {
  const c = cr?.cards || {};
  const resources: any[] = Array.isArray(cr?.card_resources) ? cr.card_resources : [];
  const textRes = resources.find(
    (r) =>
      r?.raw_type === 'TEXT' ||
      r?.raw_type === 'NOTE_TEXT' ||
      r?.raw_type === 'CLIPPED_TEXT'
  );

  const events = Array.isArray(cr?.card_events)
    ? cr.card_events.map((ev: any) => ({
        eventId: String(ev.special_key || ev.card_event_id || makeId()),
        cardId: fallbackCard.cardId,
        title: ev.title || '',
        content: ev.content || '',
        check: ev.check === true || ev.check === 1 ? 1 : 0,
        time: ev.time,
        isPotentialReminder: ev.is_potential_reminder === 1,
      }))
    : fallbackCard.events;

  const colIds: string[] = Array.isArray(cr?.card_collection_cross_ref)
    ? cr.card_collection_cross_ref
        .map((ref: any) => ref?.collection_id)
        .filter((id: any): id is string => typeof id === 'string' && id.length > 0)
    : fallbackCard.collectionIds || [];

  const tags: string[] = Array.isArray(cr?.card_hashtag_cross_ref)
    ? cr.card_hashtag_cross_ref
        .map((t: any) => t?.hashtag_name || t?.name || '')
        .filter(Boolean)
    : fallbackCard.tags || [];

  return {
    ...fallbackCard,
    title: typeof c.title === 'string' ? c.title : fallbackCard.title,
    summary: typeof c.summary === 'string' ? c.summary : fallbackCard.summary,
    content: typeof textRes?.data === 'string' ? textRes.data : fallbackCard.content,
    targetState: typeof c.target_state === 'number' ? c.target_state : fallbackCard.targetState,
    updateTime: Number(c.update_time || fallbackCard.updateTime),
    events,
    collectionIds: colIds,
    collectionId: colIds[0],
    tags,
    rawClientRequestResponse: JSON.stringify(cr),
    pendingSync: false,
    conflict: undefined,
  };
}

/**
 * Checks whether a remote card has diverged from a pending local edit based on baseUpdateTime
 * and field values. Used both during pull reconciliation and 300007 server conflict responses.
 */
export function buildConflictSnapshot(
  localCard: Card,
  remoteCard: Card,
  baseUpdateTime?: number
): CardConflictSnapshot | null {
  const baseline = baseUpdateTime ?? 0;
  // Remote hasn't moved ahead of our edit baseline -> safe to push local
  if (baseline > 0 && remoteCard.updateTime <= baseline + 500) {
    return null;
  }

  const normalize = (v?: string) => (v || '').trim();
  const titleDiffers = normalize(localCard.title) !== normalize(remoteCard.title);
  const summaryDiffers = normalize(localCard.summary) !== normalize(remoteCard.summary);
  const contentDiffers = normalize(localCard.content) !== normalize(remoteCard.content);

  if (!titleDiffers && !summaryDiffers && !contentDiffers) {
    return null;
  }

  return {
    detectedAt: Date.now(),
    remoteUpdateTime: remoteCard.updateTime,
    localTitle: localCard.title,
    localSummary: localCard.summary,
    localContent: localCard.content,
    remoteTitle: remoteCard.title,
    remoteSummary: remoteCard.summary,
    remoteContent: remoteCard.content,
    remoteCard,
  };
}

/**
 * Pure two-way reconciliation between freshly fetched remote cards and current IndexedDB cards + pending queue IDs.
 * Guarantees pending local creations, pending local edits, and unresolved conflicts are NEVER silently overwritten.
 */
export function reconcileCardsWithRemote(params: {
  remoteCards: Card[];
  localCards: Card[];
  queuedCardIds: Set<string>;
  baseUpdateTimes?: Map<string, number>;
}): { mergedCards: Card[]; conflictCount: number } {
  const { remoteCards, localCards, queuedCardIds, baseUpdateTimes } = params;
  const localById = new Map(localCards.map((c) => [c.cardId, c]));
  const remoteById = new Map(remoteCards.map((c) => [c.cardId, c]));

  const merged: Card[] = [];
  let conflictCount = 0;

  for (const remote of remoteCards) {
    const local = localById.get(remote.cardId);

    if (local && (queuedCardIds.has(remote.cardId) || local.pendingSync || local.conflict)) {
      const existingConflict = local.conflict;
      const baseTime = baseUpdateTimes?.get(remote.cardId);
      const detected = existingConflict || buildConflictSnapshot(local, remote, baseTime);

      if (detected) {
        conflictCount++;
        merged.push({
          ...local,
          pendingSync: true,
          conflict: {
            ...detected,
            remoteCard: remote,
            remoteTitle: remote.title,
            remoteSummary: remote.summary,
            remoteContent: remote.content,
            remoteUpdateTime: remote.updateTime,
          },
        });
      } else {
        // Non-conflicting pending edit (e.g., pending toggle or collection tag): preserve local state until queue flushes
        merged.push({
          ...local,
          pendingSync: true,
        });
      }
      continue;
    }

    // Preserve local cached image data URL if remote still uses same gcsKey to avoid UI flicker
    if (local?.cachedImageUrl && local.imageUrl && remote.imageUrl && !remote.cachedImageUrl) {
      merged.push({
        ...remote,
        cachedImageUrl: local.cachedImageUrl,
      });
    } else {
      merged.push(remote);
    }
  }

  // Retain purely offline-created cards that haven't been synced to Nothing Cloud yet
  for (const local of localCards) {
    if (!remoteById.has(local.cardId)) {
      if (queuedCardIds.has(local.cardId) || local.pendingSync || local.cardId.startsWith('offline_')) {
        merged.push(local);
        if (local.conflict) conflictCount++;
      }
    }
  }

  merged.sort((a, b) => (b.createTime || 0) - (a.createTime || 0));
  return { mergedCards: merged, conflictCount };
}
