import type { NothingUser, SyncResult } from '@/types';
import {
  cacheMediaBlob,
  db,
  getCachedMediaBlob,
  isBrowser,
  saveDbAuth,
  setDbMeta,
} from '@/lib/db';
import {
  createDemoVoiceWavBlob,
  DEMO_CARDS,
  DEMO_COLLECTIONS,
  DEMO_USER_ID,
} from '@/lib/demo-data';

export function buildDemoUser(): NothingUser {
  return {
    uuid: DEMO_USER_ID,
    email: 'kartik@nothing.tech',
    userName: 'Kartik',
    nickName: 'Kartik',
    handle: 'kartik.nothing',
    bio: 'Exploring monochrome hardware semantics and calm ambient spatial notes.',
    deviceLabel: 'Phone (3a) Pro • Primary',
    country: 'IN',
    token: 'DEMO_MODE',
    isDemo: true,
    joinedAt: 'October 2024',
  };
}

/**
 * Seeds isolated demo data into Dexie ONLY for DEMO_USER_ID, never overwriting real account caches
 * unless forceReset is requested inside demo mode.
 */
export async function loadDemoWorkspaceIntoDb(forceReset = false): Promise<SyncResult> {
  if (!isBrowser()) {
    return {
      success: true,
      cardsCount: DEMO_CARDS.length,
      collectionsCount: DEMO_COLLECTIONS.length,
      lastSyncTime: Date.now(),
    };
  }

  const currentAuth = await db.auth.toArray();
  const existingCards = await db.cards.toArray();
  const hasRealUserData =
    currentAuth.length > 0 && currentAuth[0].uuid !== DEMO_USER_ID && !currentAuth[0].isDemo;

  if (hasRealUserData) {
    // Switching from a real account into demo mode: wipe real account cache first so demo data never mixes.
    await Promise.all([
      db.cards.clear(),
      db.collections.clear(),
      db.syncQueue.clear(),
      db.mediaCache.clear(),
      db.dismissedSuggestions.clear(),
    ]);
  }

  const hasDemoCardsAlready =
    !forceReset &&
    !hasRealUserData &&
    existingCards.some((c) => c.userId === DEMO_USER_ID);

  if (!hasDemoCardsAlready || forceReset) {
    await db.transaction('rw', db.cards, db.collections, db.syncQueue, async () => {
      await db.cards.clear();
      await db.collections.clear();
      await db.syncQueue.clear();
      await db.cards.bulkPut(DEMO_CARDS);
      await db.collections.bulkPut(DEMO_COLLECTIONS);
    });
  }

  // Ensure playable offline audio blob is cached for the Demo voice memo card
  const audioKey = 'demo-card-voice-standup:audio';
  const existingAudio = await getCachedMediaBlob(audioKey);
  if (!existingAudio) {
    const wavBlob = createDemoVoiceWavBlob(14);
    await cacheMediaBlob({
      key: audioKey,
      cardId: 'demo-card-voice-standup',
      kind: 'audio',
      blob: wavBlob,
      mimeType: 'audio/wav',
      updatedAt: Date.now(),
    });
  }

  await saveDbAuth(buildDemoUser());
  const now = Date.now();
  await setDbMeta('lastSyncTime', now);
  await setDbMeta('cardsCount', existingCards.length || DEMO_CARDS.length);

  return {
    success: true,
    cardsCount: hasDemoCardsAlready ? existingCards.length : DEMO_CARDS.length,
    collectionsCount: DEMO_COLLECTIONS.length,
    lastSyncTime: now,
    pushedCount: 0,
    conflictCount: 0,
  };
}
