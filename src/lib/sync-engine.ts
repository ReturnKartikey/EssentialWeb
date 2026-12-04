import type { Card, CardType, Collection, NothingUser, SyncResult } from '@/types';
import { generateNothingAuthHeaders, NOTHING_BASE_URL } from './crypto';
import { nothingFetch } from './nothing-fetch';
import {
  cacheMediaBlob,
  db,
  getCachedMediaBlob,
  getDbMeta,
  saveDbCards,
  saveDbCollections,
  setDbMeta,
  updateDbCard,
} from './db';
import { broadcastSyncUpdate, flushSyncQueue } from './sync-queue';
import { analyzeAudioBlob } from './audio-analysis';
import { loadDemoWorkspaceIntoDb } from './demo-data-store';

let inFlightSync: Promise<SyncResult> | null = null;

/**
 * Universal Two-Way Sync Engine (Phone <-> Nothing Cloud <-> Web).
 * Deduplicates concurrent calls, flushes pending local offline queue BEFORE pulling
 * remote state, paginates all active & trashed cards, refreshes signed media URLs,
 * and reconciles changes without silently overwriting newer remote edits.
 */
const TRASH_SYNC_INTERVAL_MS = 2 * 60 * 1000;

export interface SyncOptions {
  onProgress?: () => Promise<void> | void;
  forceTrashSync?: boolean;
}

export async function syncNothingCloud(
  user: NothingUser,
  options?: SyncOptions
): Promise<SyncResult> {
  if (inFlightSync) {
    return inFlightSync;
  }

  inFlightSync = runSyncNothingCloud(user, options).finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}

function parseRawInner(raw: any): any {
  try {
    if (typeof raw?.client_request_response === 'string') {
      return JSON.parse(raw.client_request_response);
    }
    return raw?.client_request_response || {};
  } catch {
    return {};
  }
}

function collectFilesToSign(
  items: any[],
  excludeKeys?: Set<string>
): Array<{ region: string; gcsKey: string }> {
  const filesToSign: Array<{ region: string; gcsKey: string }> = [];
  const seenKeys = new Set<string>(excludeKeys);

  for (const item of items) {
    if (Array.isArray(item.files)) {
      for (const f of item.files) {
        if (f.gcsKey && !seenKeys.has(f.gcsKey)) {
          seenKeys.add(f.gcsKey);
          filesToSign.push({ region: f.region || 'europe-west3', gcsKey: f.gcsKey });
        }
      }
    }
    const inner = parseRawInner(item);
    if (Array.isArray(inner.card_resources)) {
      for (const r of inner.card_resources) {
        if (r.remote_gcsKey && !seenKeys.has(r.remote_gcsKey)) {
          seenKeys.add(r.remote_gcsKey);
          filesToSign.push({ region: r.remote_region || 'europe-west3', gcsKey: r.remote_gcsKey });
        }
      }
    }
  }

  return filesToSign;
}

const SIGN_CHUNK_SIZE = 25;
const MAX_CONCURRENT_SIGN_BATCHES = 4;
const MAX_CONCURRENT_PAGE_FETCHES = 4;

function isSignedUrlStillValid(url?: string, minRemainingMs = 2 * 60 * 1000): boolean {
  if (!url) return false;
  if (url.startsWith('data:')) return true;
  try {
    const parsed = new URL(url);
    const expiresParam = parsed.searchParams.get('Expires');
    if (expiresParam && /^\d+$/.test(expiresParam)) {
      return Number(expiresParam) * 1000 - Date.now() > minRemainingMs;
    }
    const googDate = parsed.searchParams.get('X-Goog-Date');
    const googExpires = parsed.searchParams.get('X-Goog-Expires');
    if (googDate && googExpires && /^\d+$/.test(googExpires)) {
      const m = googDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      if (m) {
        const issuedMs = Date.UTC(
          Number(m[1]),
          Number(m[2]) - 1,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          Number(m[6])
        );
        return issuedMs + Number(googExpires) * 1000 - Date.now() > minRemainingMs;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function seedValidSignedUrlsFromDb(
  existingDbCards: Card[],
  targetMap = new Map<string, string>()
): Map<string, string> {
  for (const card of existingDbCards) {
    if (!Array.isArray(card.files) || card.files.length === 0) continue;
    const imgValid = isSignedUrlStillValid(card.imageUrl) ? card.imageUrl : undefined;
    const audioValid = isSignedUrlStillValid(card.audio?.audioUri)
      ? card.audio?.audioUri
      : undefined;
    if (!imgValid && !audioValid) continue;

    for (const f of card.files) {
      if (!f.gcsKey || targetMap.has(f.gcsKey)) continue;
      if (audioValid && isAudioKey(f.gcsKey)) {
        targetMap.set(f.gcsKey, audioValid);
      } else if (imgValid && isImageKey(f.gcsKey)) {
        targetMap.set(f.gcsKey, imgValid);
      }
    }
  }
  return targetMap;
}

async function signFilesBatch(
  headers: Record<string, string>,
  filesToSign: Array<{ region: string; gcsKey: string }>,
  targetMap = new Map<string, string>()
): Promise<Map<string, string>> {
  if (filesToSign.length === 0) return targetMap;

  const chunks: Array<Array<{ region: string; gcsKey: string }>> = [];
  for (let i = 0; i < filesToSign.length; i += SIGN_CHUNK_SIZE) {
    chunks.push(filesToSign.slice(i, i + SIGN_CHUNK_SIZE));
  }

  let nextChunkIdx = 0;
  const workerCount = Math.min(MAX_CONCURRENT_SIGN_BATCHES, chunks.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextChunkIdx < chunks.length) {
        const chunk = chunks[nextChunkIdx++];
        if (!chunk) break;
        try {
          const fileRes = await nothingFetch(`${NOTHING_BASE_URL}/storage/card/v1/files`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ files: chunk }),
          });

          if (fileRes.ok) {
            const fileData = await fileRes.json();
            if (Array.isArray(fileData.data)) {
              for (const item of fileData.data) {
                const resolvedUrl = item.signUrl || item.signedUrl;
                if (item.gcsKey && resolvedUrl) {
                  targetMap.set(item.gcsKey, resolvedUrl);
                }
              }
            }
          }
        } catch (fileErr) {
          console.warn('Failed to resolve signed URLs for files:', fileErr);
        }
      }
    })
  );

  return targetMap;
}

function attachCollectionsToCards(cards: Card[], collections: Collection[]) {
  if (collections.length === 0) return;
  const collMap = new Map(collections.map((c) => [c.collectionId, c.name]));
  for (const card of cards) {
    if (card.collectionIds && card.collectionIds.length > 0) {
      card.collectionNames = card.collectionIds
        .map((id) => collMap.get(id))
        .filter((n): n is string => Boolean(n));
      card.collectionName = card.collectionNames.join(', ');
    } else if (card.collectionId && collMap.has(card.collectionId)) {
      const colName = collMap.get(card.collectionId);
      if (colName) {
        card.collectionName = colName;
        card.collectionNames = [colName];
        card.collectionIds = [card.collectionId];
      }
    }
  }
}

async function runSyncNothingCloud(
  user: NothingUser,
  options?: SyncOptions
): Promise<SyncResult> {
  if (user.isDemo || user.token === 'DEMO_MODE') {
    const demoResult = await loadDemoWorkspaceIntoDb(false);
    return demoResult;
  }

  const activeToken = user.token;
  if (!activeToken) {
    throw new Error('NO_TOKEN: Please sign in with your Nothing account.');
  }

  // 0. Push any pending offline mutations BEFORE pulling remote state
  const pushOutcome = await flushSyncQueue(user);

  const headers = generateNothingAuthHeaders(activeToken);

  // 1a. Fetch Page 1, collections, existing IndexedDB cache, and trash watermark together
  const [firstPageRes, collRes, existingDbCards, lastTrashSync] = await Promise.all([
    nothingFetch(`${NOTHING_BASE_URL}/storage/card/v1/list`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ pageNo: 1, pageSize: 100 }),
    }),
    nothingFetch(`${NOTHING_BASE_URL}/storage/collection/v1/list`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    }).catch(() => null),
    db.cards.toArray().catch(() => [] as Card[]),
    getDbMeta<number>('lastTrashSyncTime').catch(() => null),
  ]);

  if (firstPageRes.status === 401 || firstPageRes.status === 403) {
    throw new Error('AUTH_EXPIRED: Session expired. Please sign in again.');
  }

  if (!firstPageRes.ok) {
    const errText = await firstPageRes.text().catch(() => '');
    throw new Error(`Failed to fetch cards from Nothing Cloud (${firstPageRes.status}): ${errText}`);
  }

  const firstPageData = await firstPageRes.json();
  const firstItems: any[] = firstPageData?.data?.page_data || [];
  const totalCount = Number(
    firstPageData?.data?.total ??
      firstPageData?.data?.total_count ??
      firstPageData?.data?.totalCount ??
      0
  );

  // Parse collections right away so Page 1 has full collection names
  let mappedCollections: Collection[] = [];
  let collectionsFetched = false;
  try {
    if (collRes && collRes.ok) {
      const collData = await collRes.json();
      const rawColl = Array.isArray(collData.data) ? collData.data : [];
      mappedCollections = rawColl.map((rc: any) => ({
        collectionId: rc.collectionId || rc.collection_id,
        userId: user.uuid,
        name: rc.name || rc.collectionName || 'Collection',
        color: rc.color || '#FFFFFF',
        updateTime: rc.updateTime || Date.now(),
      }));
      collectionsFetched = true;
    }
  } catch (collErr) {
    console.warn('Failed to fetch collections:', collErr);
  }

  // 1b. Fetch remaining active pages concurrently (using totalCount or speculative 3-page waves)
  const fetchRemainingActivePages = async (): Promise<any[]> => {
    if (firstItems.length < 100) return [];
    const fetchPage = async (pageNo: number): Promise<any[]> => {
      const res = await nothingFetch(`${NOTHING_BASE_URL}/storage/card/v1/list`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ pageNo, pageSize: 100 }),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.data?.page_data) ? data.data.page_data : [];
    };

    if (Number.isFinite(totalCount) && totalCount > firstItems.length) {
      const totalPages = Math.min(100, Math.ceil(totalCount / 100));
      const pageNums = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
      const pageResults = new Array<any[]>(pageNums.length);
      let cursor = 0;
      const workers = Math.min(MAX_CONCURRENT_PAGE_FETCHES, pageNums.length);
      await Promise.all(
        Array.from({ length: workers }, async () => {
          while (cursor < pageNums.length) {
            const idx = cursor++;
            const pg = pageNums[idx];
            if (pg) pageResults[idx] = await fetchPage(pg);
          }
        })
      );
      return pageResults.flat();
    }

    const extra: any[] = [];
    let startPage = 2;
    while (startPage <= 100) {
      const wave = [startPage, startPage + 1, startPage + 2].filter((p) => p <= 100);
      const results = await Promise.all(wave.map(fetchPage));
      let reachedEnd = false;
      for (const items of results) {
        extra.push(...items);
        if (items.length < 100) {
          reachedEnd = true;
          break;
        }
      }
      if (reachedEnd || results.length < wave.length) break;
      startPage += wave.length;
    }
    return extra;
  };

  const fetchTrashCards = async (): Promise<any[]> => {
    const trash: any[] = [];
    try {
      let trashPage = 1;
      let moreTrash = true;
      while (moreTrash && trashPage <= 50) {
        const restoreRes = await nothingFetch(`${NOTHING_BASE_URL}/storage/restore/v1/list`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ pageNo: trashPage, pageSize: 100 }),
        });
        if (!restoreRes.ok) break;
        const restoreJson = await restoreRes.json();
        const trashItems: any[] = Array.isArray(restoreJson?.data)
          ? restoreJson.data
          : restoreJson?.data?.page_data || [];
        for (const item of trashItems) {
          trash.push({ ...item, _isTrash: true });
        }
        if (trashItems.length < 100 || Array.isArray(restoreJson?.data)) {
          moreTrash = false;
        } else {
          trashPage++;
        }
      }
    } catch (restoreErr) {
      console.warn('Failed to fetch trash cards from Nothing Cloud:', restoreErr);
    }
    return trash;
  };

  const shouldSyncTrash =
    Boolean(options?.forceTrashSync) ||
    !lastTrashSync ||
    Date.now() - lastTrashSync >= TRASH_SYNC_INTERVAL_MS;

  const remainingActivePromise = fetchRemainingActivePages();
  const trashCardsPromise = shouldSyncTrash ? fetchTrashCards() : Promise.resolve<any[] | null>(null);

  const existingDbMap = new Map(existingDbCards.map(c => [c.cardId, c]));

  // Reuse still-valid signed URLs from IndexedDB so repeat syncs don't re-sign 100+ files
  const signUrlMap = seedValidSignedUrlsFromDb(existingDbCards);

  if (collectionsFetched) {
    await saveDbCollections(mappedCollections, true);
  }

  // Render Page 1 immediately (on cold login, sign top 20 first in parallel while remaining load)
  const page1PriorityFiles = collectFilesToSign(
    firstItems.slice(0, 20),
    new Set(signUrlMap.keys())
  );
  if (existingDbCards.length === 0 && page1PriorityFiles.length > 0) {
    const quickPage1 = mapRawItemsToCards(firstItems, user.uuid, signUrlMap, existingDbMap);
    attachCollectionsToCards(quickPage1, mappedCollections);
    if (quickPage1.length > 0) {
      await saveDbCards(quickPage1, false);
      await options?.onProgress?.();
    }
  }

  if (page1PriorityFiles.length > 0) {
    await signFilesBatch(headers, page1PriorityFiles, signUrlMap);
  }

  const page1RemainingFiles = collectFilesToSign(
    firstItems.slice(20),
    new Set(signUrlMap.keys())
  );
  if (page1RemainingFiles.length > 0) {
    // Publish priority images before finishing the remaining Page 1 batch
    const priorityMapped = mapRawItemsToCards(firstItems, user.uuid, signUrlMap, existingDbMap);
    attachCollectionsToCards(priorityMapped, mappedCollections);
    if (priorityMapped.length > 0) {
      await saveDbCards(priorityMapped, false);
      await options?.onProgress?.();
    }
    await signFilesBatch(headers, page1RemainingFiles, signUrlMap);
  }

  const page1Mapped = mapRawItemsToCards(firstItems, user.uuid, signUrlMap, existingDbMap);
  attachCollectionsToCards(page1Mapped, mappedCollections);
  if (page1Mapped.length > 0 && (existingDbCards.length === 0 || page1PriorityFiles.length > 0)) {
    await saveDbCards(page1Mapped, false);
    await options?.onProgress?.();
    broadcastSyncUpdate('sync-progress');
  }

  // 3. Await remaining active pages + optional Trash sync concurrently, signing ONLY active media
  const [remainingActive, fetchedTrash] = await Promise.all([
    remainingActivePromise,
    trashCardsPromise,
  ]);

  if (remainingActive.length > 0) {
    const signedKeys = new Set(signUrlMap.keys());
    const extraActiveFiles = collectFilesToSign(remainingActive, signedKeys);
    await signFilesBatch(headers, extraActiveFiles, signUrlMap);
  }

  const activeMapped = mapRawItemsToCards(
    [...firstItems, ...remainingActive],
    user.uuid,
    signUrlMap,
    existingDbMap
  );
  const trashMapped =
    fetchedTrash !== null
      ? mapRawItemsToCards(fetchedTrash, user.uuid, signUrlMap, existingDbMap)
      : existingDbCards.filter((c) => c.targetState === 1);

  const mappedCards = [...activeMapped, ...trashMapped];
  attachCollectionsToCards(mappedCards, mappedCollections);

  // 5. Save complete reconciled workspace to IndexedDB
  const { conflictCount: pullConflicts } = await saveDbCards(mappedCards, true);
  if (collectionsFetched) {
    await saveDbCollections(mappedCollections, true);
  }
  const syncCompletedAt = Date.now();
  await setDbMeta('lastSyncTime', syncCompletedAt);
  if (fetchedTrash !== null) {
    await setDbMeta('lastTrashSyncTime', syncCompletedAt);
  }
  await setDbMeta('cardsCount', mappedCards.length);

  // Opportunistically warm recent uncached media assets in background (first 60 cards)
  void prefetchRecentMediaBlobs(mappedCards.slice(0, 60));
  broadcastSyncUpdate('sync-completed');

  return {
    success: true,
    cardsCount: mappedCards.length,
    collectionsCount: mappedCollections.length,
    lastSyncTime: syncCompletedAt,
    pushedCount: pushOutcome.pushedCount,
    conflictCount: Math.max(pushOutcome.conflictCount, pullConflicts),
  };
}

function isAudioKey(key?: string): boolean {
  return Boolean(
    key && (/\.(aac|wav|m4a|mp3|ogg|flac|opus)$/i.test(key) || key.includes('/audioRequest/'))
  );
}

function isImageKey(key?: string): boolean {
  return Boolean(
    key &&
      (/\.(webp|jpg|jpeg|png|gif|heic)$/i.test(key) ||
        (key.includes('/imageRequest/') && !isAudioKey(key)))
  );
}

function mapRawItemsToCards(
  rawCardItems: any[],
  userUuid: string,
  signUrlMap: Map<string, string>,
  existingDbMap: Map<string, Card>
): Card[] {
  return rawCardItems.map((raw, idx) => {
    const inner = parseRawInner(raw);

    const cardInfo = inner.cards || {};
    const cardId =
      raw.cardId ||
      raw.card_id ||
      cardInfo.card_id ||
      cardInfo.cardId ||
      raw.id ||
      (cardInfo.create_time ? `card_${cardInfo.create_time}_${idx}` : `card_${idx}`);
    const resources: any[] = Array.isArray(inner.card_resources) ? inner.card_resources : [];
    const analysis: any[] = Array.isArray(inner.card_analysis) ? inner.card_analysis : [];
    const speakers: any[] = Array.isArray(inner.meeting_speakers) ? inner.meeting_speakers : [];
    const rawEvents: any[] = Array.isArray(inner.card_events) ? inner.card_events : [];
    const events = rawEvents
      .map((ev: any, evIdx: number) => ({
        eventId: ev.special_key || ev.card_event_id || `${cardId}_ev_${evIdx}`,
        cardId,
        title: String(ev.title || ''),
        content: ev.content ? String(ev.content) : undefined,
        check: ev.check === true || ev.check === 1 ? 1 : 0,
        time: typeof ev.time === 'number' && ev.time > 0 ? ev.time : undefined,
        isPotentialReminder: Boolean(ev.is_potential_reminder),
      }))
      .filter(ev => ev.title);
    const tagMap = new Map<string, string>();
    const addTagValue = (val: unknown) => {
      if (!val) return;
      if (typeof val === 'string') {
        for (const piece of val.split(/[\n,]/)) {
          const clean = piece.trim().replace(/^#+/, '').trim();
          if (clean && !tagMap.has(clean.toLowerCase())) {
            tagMap.set(clean.toLowerCase(), clean);
          }
        }
        return;
      }
      if (typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        const candidate =
          obj.hashtag_name ??
          obj.hashtagName ??
          obj.hashtag ??
          obj.tag_name ??
          obj.tagName ??
          obj.tag ??
          obj.name ??
          obj.label ??
          obj.title;
        if (typeof candidate === 'string') {
          addTagValue(candidate);
        }
      }
    };

    const collectTagSource = (source: unknown) => {
      if (Array.isArray(source)) {
        source.forEach(addTagValue);
      } else if (typeof source === 'string') {
        addTagValue(source);
      }
    };

    collectTagSource(inner.card_hashtag_cross_ref);
    collectTagSource(inner.hashtags);
    collectTagSource(inner.tags);
    collectTagSource(cardInfo.hashtags);
    collectTagSource(cardInfo.tags);
    collectTagSource(raw.hashtags);
    collectTagSource(raw.tags);

    for (const a of analysis) {
      let meta: any = {};
      try {
        meta = typeof a.metadata === 'string' ? JSON.parse(a.metadata) : a.metadata || {};
      } catch {
        meta = {};
      }
      if (a.raw_type === 'HASHTAG' || a.raw_type === 'TAGS' || a.raw_type === 'CARD_HASHTAGS') {
        collectTagSource(meta?.hashtags ?? meta?.tags ?? meta?.name ?? a.metadata);
      } else {
        collectTagSource(meta?.hashtags);
        collectTagSource(meta?.tags);
      }
    }

    const tags: string[] = Array.from(tagMap.values());

    // Primary image resource
    let imageUrl: string | undefined;
    const imageRes = resources.find(
      r => r.raw_type === 'IMAGE' || r.mime_type?.includes('image') || isImageKey(r.remote_gcsKey)
    );
    if (imageRes?.remote_gcsKey && signUrlMap.has(imageRes.remote_gcsKey)) {
      imageUrl = signUrlMap.get(imageRes.remote_gcsKey);
    } else if (Array.isArray(raw.files)) {
      const imgFile = raw.files.find((f: any) => isImageKey(f.gcsKey));
      if (imgFile?.gcsKey && signUrlMap.has(imgFile.gcsKey)) {
        imageUrl = signUrlMap.get(imgFile.gcsKey);
      }
    }

    // Audio resource & Whisper transcription
    let audioUri: string | undefined;
    let transcript: string | undefined;
    let audioDurationSec = 45;
    let audioStartTime: number | undefined;
    let audioEndTime: number | undefined;
    let audioTimestampsRaw: string | undefined;
    let highlightTimestamps: number[] | undefined;

    const audioRes = resources.find(
      r =>
        r.raw_type === 'AUDIO' ||
        r.raw_type === 'RECORDING' ||
        r.mime_type?.includes('audio') ||
        isAudioKey(r.remote_gcsKey)
    );
    if (audioRes?.remote_gcsKey && signUrlMap.has(audioRes.remote_gcsKey)) {
      audioUri = signUrlMap.get(audioRes.remote_gcsKey);
    } else if (Array.isArray(raw.files)) {
      const audFile = raw.files.find((f: any) => isAudioKey(f.gcsKey));
      if (audFile?.gcsKey && signUrlMap.has(audFile.gcsKey)) {
        audioUri = signUrlMap.get(audFile.gcsKey);
      }
    }

    if (audioRes?.metadata) {
      try {
        const audMeta =
          typeof audioRes.metadata === 'string'
            ? JSON.parse(audioRes.metadata)
            : audioRes.metadata;
        if (typeof audMeta?.duration === 'number' && audMeta.duration > 0) {
          audioDurationSec =
            audMeta.duration > 500
              ? Math.max(1, Math.round(audMeta.duration / 1000))
              : audMeta.duration;
        }
        if (typeof audMeta?.start_time === 'number') audioStartTime = audMeta.start_time;
        if (typeof audMeta?.end_time === 'number') audioEndTime = audMeta.end_time;
        if (audMeta?.timestamps) {
          audioTimestampsRaw = String(audMeta.timestamps);
          const parsedMarks = audioTimestampsRaw
            .split(',')
            .map(s => Number(s.trim()))
            .filter(n => !isNaN(n) && n >= 0)
            .map(n => (n > 500 ? Math.round(n / 1000) : n));
          if (parsedMarks.length > 0) {
            highlightTimestamps = parsedMarks;
          }
        }
      } catch {}
    }

    const transcriptRes = resources.find(
      r => r.raw_type === 'TRANSCRIPTION' || (r.mime_type?.includes('text') && r.raw_type !== 'LINK' && r.raw_type !== 'URL')
    );
    if (transcriptRes?.data) {
      transcript = transcriptRes.data;
    }

    const textRes = resources.find(
      r => r.raw_type === 'TEXT' || r.raw_type === 'CLIPPED_TEXT' || r.raw_type === 'NOTE_TEXT'
    );
    const userText = textRes?.data || inner.card_input_extras?.[0]?.content || transcript;
    if (!transcript && userText) {
      transcript = userText;
    }

    const rawType = (cardInfo.type || '').toUpperCase();
    let cardType: CardType = 'TEXT';
    if (
      rawType.includes('AUDIO') ||
      rawType.includes('RECORD') ||
      rawType.includes('VOICE') ||
      (audioUri && !imageUrl)
    ) {
      cardType = 'AUDIO';
    } else if (rawType.includes('LINK') || rawType.includes('URL')) {
      cardType = 'LINK';
    } else if (rawType.includes('TODO')) {
      cardType = 'TODO';
    } else if (rawType.includes('IMAGE') || imageUrl) {
      cardType = 'IMAGE';
    }

    let linkUrl: string | undefined;
    let linkMeta: any = {};
    const linkRes = resources.find(
      r =>
        r.raw_type === 'URL' ||
        r.raw_type === 'LINK' ||
        (typeof r.data === 'string' && /^https?:\/\/\S+$/i.test(r.data.trim()))
    );
    if (linkRes?.data) {
      linkUrl = String(linkRes.data).trim();
      if (linkRes.metadata) {
        try {
          linkMeta =
            typeof linkRes.metadata === 'string'
              ? JSON.parse(linkRes.metadata)
              : linkRes.metadata || {};
        } catch {
          linkMeta = {};
        }
      }
    } else if (cardType === 'LINK' && transcript && /^https?:\/\/\S+$/i.test(transcript.trim())) {
      linkUrl = transcript.trim();
    }

    if (cardType === 'LINK' && !audioUri && transcript && /^https?:\/\/\S+$/i.test(transcript.trim())) {
      transcript = undefined;
    }

    let linkDomain: string | undefined = linkMeta.domain;
    if (!linkDomain && linkUrl) {
      try {
        linkDomain = new URL(linkUrl).hostname.replace(/^www\./, '');
      } catch {
        linkDomain = undefined;
      }
    }

    const linkPreview: string | undefined = linkMeta.preview || imageUrl;
    const linkFavicon: string | undefined = linkMeta.fav_icon || linkMeta.favicon;
    const linkSiteName: string | undefined = linkMeta.site_name;

    let bulletPointsTitle: string | undefined;
    const bulletPoints: string[] = [];
    const infoExtract: Array<{ title: string; value: string }> = [];
    const keyTopics: Array<{
      title: string;
      detailedSummary: string;
      timestampReference?: string;
    }> = [];
    const mainTopics: Array<{ title: string; content: string }> = [];
    let emotionalSummary: string | undefined;
    const locations: Array<{ locationName: string; locationUrl: string }> = [];
    const freeformInsights: Array<{
      title?: string;
      content?: string;
      nextActions?: Array<{ title: string; prompt: string }>;
    }> = [];

    for (const a of analysis) {
      let meta: any = {};
      try {
        meta = typeof a.metadata === 'string' ? JSON.parse(a.metadata) : a.metadata || {};
      } catch {
        meta = {};
      }

      if (a.raw_type === 'BULLET_POINTS' && meta.bulletPointItem) {
        if (meta.title && !bulletPointsTitle) {
          bulletPointsTitle = String(meta.title);
        }
        const items = String(meta.bulletPointItem).split('\n').filter(Boolean);
        bulletPoints.push(...items);
      } else if (a.raw_type === 'INFO_EXTRACT' && meta.extractedInformation) {
        infoExtract.push({
          title: meta.title || 'Info',
          value: String(meta.extractedInformation),
        });
      } else if (a.raw_type === 'MEETING_KEY_TOPIC_ANALYSIS') {
        if (meta.title || meta.detailed_summary) {
          keyTopics.push({
            title: meta.title || 'Key Moment',
            detailedSummary: meta.detailed_summary || '',
            timestampReference: meta.timestamp_reference || undefined,
          });
        }
        if (!transcript && meta.detailed_summary) {
          transcript = meta.detailed_summary;
        }
      } else if (a.raw_type === 'MEETING_MAIN_TOPIC') {
        if (meta.title || meta.content) {
          mainTopics.push({
            title: meta.title || 'Topic',
            content: meta.content || '',
          });
        }
      } else if (a.raw_type === 'MEETING_EMOTIONAL_SUMMARY') {
        if (typeof a.metadata === 'string' && !a.metadata.trim().startsWith('{')) {
          emotionalSummary = a.metadata.trim();
        } else if (meta.summary || meta.content) {
          emotionalSummary = String(meta.summary || meta.content);
        }
      } else if (a.raw_type === 'LOCATION' && (meta.locationName || meta.location)) {
        locations.push({
          locationName: meta.locationName || 'Location',
          locationUrl: meta.location || '',
        });
      } else if (a.raw_type === 'FREEFORM' && (meta.title || meta.content)) {
        let nextActions: Array<{ title: string; prompt: string }> | undefined;
        if (meta.nextActionJson) {
          try {
            const parsedNext =
              typeof meta.nextActionJson === 'string'
                ? JSON.parse(meta.nextActionJson)
                : meta.nextActionJson;
            if (Array.isArray(parsedNext) && parsedNext.length > 0) {
              nextActions = parsedNext
                .map((na: any) => ({
                  title: String(na.title || ''),
                  prompt: String(na.prompt || ''),
                }))
                .filter((na: any) => na.title);
            }
          } catch {}
        }
        freeformInsights.push({
          title: meta.title || undefined,
          content: meta.content || undefined,
          nextActions,
        });
      }
    }

    const crossRefs = Array.isArray(inner.card_collection_cross_ref)
      ? inner.card_collection_cross_ref
          .map((r: any) => r?.collection_id || r?.collectionId)
          .filter((id: any): id is string => typeof id === 'string' && Boolean(id.trim()))
      : [];
    const rawCollectionIds = Array.isArray(raw.collectionIds)
      ? raw.collectionIds.filter((id: any): id is string => typeof id === 'string' && Boolean(id.trim()))
      : [];
    const allColIds = Array.from(new Set([...crossRefs, ...rawCollectionIds]));
    if (raw.collectionId && !allColIds.includes(raw.collectionId)) allColIds.push(raw.collectionId);
    if (cardInfo.collection_id && !allColIds.includes(cardInfo.collection_id)) allColIds.push(cardInfo.collection_id);

    const collectionIds: string[] = allColIds;
    const collectionId: string | undefined = collectionIds[0] || undefined;

    return {
      cardId,
      userId: userUuid,
      collectionId,
      collectionIds,
      type: cardType,
      title: cardInfo.title || (cardType === 'AUDIO' ? 'Voice Note' : 'Untitled Note'),
      summary: cardInfo.summary || undefined,
      content: userText || cardInfo.summary || undefined,
      imageUrl: imageUrl || (cardType === 'LINK' ? linkPreview : undefined),
      cachedImageUrl: existingDbMap.get(cardId)?.cachedImageUrl,
      captureFrom: cardInfo.capture_from || undefined,
      tags,
      bulletPointsTitle,
      bulletPoints: bulletPoints.length > 0 ? bulletPoints : undefined,
      infoExtract: infoExtract.length > 0 ? infoExtract : undefined,
      keyTopics: keyTopics.length > 0 ? keyTopics : undefined,
      mainTopics: mainTopics.length > 0 ? mainTopics : undefined,
      emotionalSummary,
      locations: locations.length > 0 ? locations : undefined,
      freeformInsights: freeformInsights.length > 0 ? freeformInsights : undefined,
      speakers:
        speakers.length > 0
          ? speakers.map(s => ({ speakerId: s.speaker_id, description: s.description }))
          : undefined,
      targetState: raw._isTrash ? 1 : (cardInfo.target_state ?? 0),
      createTime: cardInfo.create_time || raw.clientCreateTime || raw.deleteAt || Date.now(),
      updateTime:
        raw.deleteAt ||
        cardInfo.update_time ||
        raw.clientUpdateTime ||
        existingDbMap.get(cardId)?.updateTime ||
        Date.now(),
      events: events.length > 0 ? events : undefined,
      link:
        cardType === 'LINK' || linkUrl
          ? {
              url: linkUrl || '',
              title: cardInfo.title || linkMeta.title || linkUrl || 'Saved Link',
              description: cardInfo.summary || linkMeta.description || undefined,
              domain: linkDomain,
              siteName: linkSiteName,
              favicon: linkFavicon,
              preview: linkPreview,
            }
          : undefined,
      audio:
        cardType === 'AUDIO' || audioUri || transcript
          ? {
              audioUri,
              transcript,
              duration: audioDurationSec,
              startTime: audioStartTime,
              endTime: audioEndTime,
              timestamps: audioTimestampsRaw,
              highlightTimestamps,
            }
          : undefined,
      clientVersion: raw.clientVersion || 2,
      rawClientRequestResponse:
        typeof raw.client_request_response === 'string'
          ? raw.client_request_response
          : JSON.stringify(raw.client_request_response || {}),
      files: Array.isArray(raw.files) ? raw.files : [],
    };
  });
}

/**
 * Re-requests a fresh signed GCS URL for an expired media file on demand.
 */
export async function refreshSignedMediaUrls(
  token: string,
  files: Array<{ region?: string; gcsKey?: string }>
): Promise<Map<string, string>> {
  const urlMap = new Map<string, string>();
  const validFiles = files
    .filter((f) => Boolean(f.gcsKey))
    .map((f) => ({ region: f.region || 'europe-west3', gcsKey: f.gcsKey! }));

  if (validFiles.length === 0) return urlMap;

  try {
    const res = await nothingFetch(`${NOTHING_BASE_URL}/storage/card/v1/files`, {
      method: 'POST',
      headers: generateNothingAuthHeaders(token),
      body: JSON.stringify({ files: validFiles }),
    });
    if (!res.ok) return urlMap;
    const json = await res.json();
    if (Array.isArray(json?.data)) {
      for (const f of json.data) {
        if (f.gcsKey && f.signedUrl) {
          urlMap.set(f.gcsKey, f.signedUrl);
        }
      }
    }
  } catch {
    // ignore refresh failure while offline
  }

  return urlMap;
}

async function cacheAndAnalyzeSingleAudioCard(card: Card): Promise<{ cached: boolean; analyzed: boolean }> {
  if (!card.audio) return { cached: false, analyzed: false };
  const key = `${card.cardId}:audio`;
  let cached = await getCachedMediaBlob(key);
  let downloadedNow = false;

  if (!cached?.blob && card.audio.audioUri && /^https?:\/\//i.test(card.audio.audioUri)) {
    try {
      let audioRes = await nothingFetch(card.audio.audioUri);
      if (!audioRes.ok && card.files?.length) {
        const refreshed = await refreshSignedMediaUrls('SESSION_COOKIE', card.files);
        const freshUrl = Array.from(refreshed.values())[0];
        if (freshUrl) {
          audioRes = await nothingFetch(freshUrl);
        }
      }
      if (audioRes.ok) {
        const blob = await audioRes.blob();
        if (blob.size > 0 && blob.size < 25 * 1024 * 1024) {
          await cacheMediaBlob({
            key,
            cardId: card.cardId,
            kind: 'audio',
            blob,
            mimeType: blob.type || 'audio/wav',
            remoteUrl: card.audio.audioUri,
            updatedAt: Date.now(),
          });
          cached = await getCachedMediaBlob(key);
          downloadedNow = true;
        }
      }
    } catch {
      return { cached: false, analyzed: false };
    }
  }

  if (cached?.blob && (!card.audio.peaks?.length || !cached.peaks?.length)) {
    try {
      const analyzed = await analyzeAudioBlob(cached.blob, 24);
      const nextPeaks = analyzed.peaks || cached.peaks;
      const nextDuration = card.audio.duration || analyzed.duration || cached.duration;
      if (nextPeaks?.length || nextDuration) {
        await cacheMediaBlob({
          ...cached,
          peaks: nextPeaks,
          duration: nextDuration,
          updatedAt: Date.now(),
        });
        await updateDbCard(card.cardId, {
          audio: {
            ...card.audio,
            peaks: nextPeaks,
            duration: nextDuration,
          },
        });
        return { cached: downloadedNow, analyzed: Boolean(nextPeaks?.length) };
      }
    } catch {
      // ignore decode failure on unsupported codec
    }
  }

  return { cached: downloadedNow, analyzed: false };
}

async function prefetchSingleCardMedia(card: Card): Promise<boolean> {
  if (card.targetState !== 0) return false;
  let analyzed = false;

  if (card.imageUrl && /^https?:\/\//i.test(card.imageUrl)) {
    const key = `${card.cardId}:image`;
    try {
      const existing = await getCachedMediaBlob(key);
      if (!existing) {
        const res = await nothingFetch(card.imageUrl);
        if (res.ok) {
          const blob = await res.blob();
          if (blob.size > 0 && blob.size < 8 * 1024 * 1024) {
            await cacheMediaBlob({
              key,
              cardId: card.cardId,
              kind: 'image',
              blob,
              mimeType: blob.type || 'image/webp',
              remoteUrl: card.imageUrl,
              updatedAt: Date.now(),
            });
          }
        }
      }
    } catch {
      // best-effort offline cache
    }
  }

  if (card.audio && !card.audio.peaks?.length) {
    const res = await cacheAndAnalyzeSingleAudioCard(card);
    if (res.analyzed) analyzed = true;
  }

  return analyzed;
}

async function prefetchRecentMediaBlobs(cards: Card[]): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const cachedKeys = new Set(
    (await db.mediaCache.toCollection().primaryKeys().catch(() => [])).map(String)
  );
  const eligible = cards.filter((c) => {
    if (c.targetState !== 0) return false;
    const needsImg =
      Boolean(c.imageUrl && /^https?:\/\//i.test(c.imageUrl)) &&
      !cachedKeys.has(`${c.cardId}:image`);
    const needsAudio = Boolean(c.audio && !c.audio.peaks?.length);
    return needsImg || needsAudio;
  });
  if (eligible.length === 0) return;

  let anyWaveformAnalyzed = false;
  let nextIdx = 0;
  const workerCount = Math.min(8, eligible.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < eligible.length) {
        const current = eligible[nextIdx++];
        if (!current) break;
        const didAnalyze = await prefetchSingleCardMedia(current);
        if (didAnalyze) anyWaveformAnalyzed = true;
      }
    })
  );

  if (anyWaveformAnalyzed) {
    broadcastSyncUpdate('waveforms-analyzed');
  }
}

/**
 * Explicitly pre-caches all active image & audio assets locally and extracts real audio waveforms.
 */
export async function precacheOfflineWorkspaceMedia(
  cards: Card[],
  onProgress?: (done: number, total: number) => void
): Promise<{ cachedImages: number; cachedAudio: number; analyzedWaveforms: number }> {
  const active = cards.filter((c) => c.targetState === 0);
  const targets = active.filter(
    (c) => (c.imageUrl && /^https?:\/\//i.test(c.imageUrl)) || Boolean(c.audio)
  );
  const cachedKeys = new Set(
    (await db.mediaCache.toCollection().primaryKeys().catch(() => [])).map(String)
  );

  let cachedImages = 0;
  let cachedAudio = 0;
  let analyzedWaveforms = 0;
  let completed = 0;
  let nextIdx = 0;
  const workerCount = Math.min(6, Math.max(1, targets.length));

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < targets.length) {
        const card = targets[nextIdx++];
        if (!card) break;

        if (card.imageUrl && /^https?:\/\//i.test(card.imageUrl)) {
          const imgKey = `${card.cardId}:image`;
          if (!cachedKeys.has(imgKey)) {
            try {
              const res = await nothingFetch(card.imageUrl);
              if (res.ok) {
                const blob = await res.blob();
                if (blob.size > 0 && blob.size < 8 * 1024 * 1024) {
                  await cacheMediaBlob({
                    key: imgKey,
                    cardId: card.cardId,
                    kind: 'image',
                    blob,
                    mimeType: blob.type || 'image/webp',
                    remoteUrl: card.imageUrl,
                    updatedAt: Date.now(),
                  });
                  cachedImages++;
                }
              }
            } catch {
              // ignore single media fetch error
            }
          }
        }

        if (card.audio) {
          const audioRes = await cacheAndAnalyzeSingleAudioCard(card);
          if (audioRes.cached) cachedAudio++;
          if (audioRes.analyzed) analyzedWaveforms++;
        }

        completed++;
        onProgress?.(completed, targets.length);
      }
    })
  );

  if (analyzedWaveforms > 0 || cachedImages > 0 || cachedAudio > 0) {
    broadcastSyncUpdate('media-precached');
  }

  return { cachedImages, cachedAudio, analyzedWaveforms };
}
