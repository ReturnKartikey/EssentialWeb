import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCardToRawClientResponse,
  buildConflictSnapshot,
  reconcileCardsWithRemote,
} from './card-serialization.ts';
import type { Card } from '../types/index.ts';

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    cardId: 'card-100',
    userId: 'user-1',
    type: 'TEXT',
    title: 'Original Title',
    summary: 'Original summary',
    content: 'Original body text',
    targetState: 0,
    createTime: 1000,
    updateTime: 2000,
    tags: ['design'],
    events: [],
    ...overrides,
  };
}

describe('Two-Way Sync Serialization & Conflict Resolution', () => {
  test('applyCardToRawClientResponse updates TEXT card_resources, tags, events, and collections without losing IMG', () => {
    const existingRaw = {
      cards: {
        card_id: 'card-100',
        title: 'Old',
        summary: 'Old sum',
        resource_mask: 256,
      },
      card_resources: [
        {
          card_resource_id: 'img-1',
          raw_type: 'IMG',
          data: 'gcs://bucket/img.webp',
          remote_gcsKey: 'bucket/img.webp',
        },
        {
          card_resource_id: 'txt-1',
          raw_type: 'TEXT',
          data: 'Old note text',
        },
      ],
      card_events: [
        {
          special_key: 'ev-1',
          title: 'Old task',
          check: false,
        },
      ],
      card_collection_cross_ref: [],
    };

    const edited = makeCard({
      title: 'Updated Web Title',
      summary: 'Updated summary',
      content: 'Updated note body synced to phone',
      tags: ['synced', 'monochrome'],
      collectionIds: ['col-a', 'col-b'],
      events: [
        {
          eventId: 'ev-1',
          cardId: 'card-100',
          title: 'Old task renamed',
          check: 1,
          time: 3000,
        },
        {
          eventId: 'ev-2',
          cardId: 'card-100',
          title: 'Brand new task',
          check: 0,
          time: 4000,
        },
      ],
    });

    const nextCr = applyCardToRawClientResponse(edited, existingRaw, 5000);
    assert.equal(nextCr.cards.title, 'Updated Web Title');
    assert.equal(nextCr.cards.summary, 'Updated summary');
    assert.equal(nextCr.cards.collection_id, 'col-a');

    const imgRes = nextCr.card_resources.find((r: any) => r.raw_type === 'IMG');
    const txtRes = nextCr.card_resources.find((r: any) => r.raw_type === 'TEXT');
    assert.equal(imgRes.remote_gcsKey, 'bucket/img.webp');
    assert.equal(txtRes.data, 'Updated note body synced to phone');

    assert.equal(nextCr.card_events.length, 2);
    assert.equal(nextCr.card_events[0].check, true);
    assert.equal(nextCr.card_events[0].title, 'Old task renamed');
    assert.equal(nextCr.card_events[1].special_key, 'ev-2');
    assert.equal(nextCr.card_hashtag_cross_ref.length, 2);
    assert.equal(nextCr.card_collection_cross_ref.length, 2);
  });

  test('buildConflictSnapshot detects diverging phone edits after baseUpdateTime', () => {
    const localEdited = makeCard({
      title: 'Edited on Web',
      content: 'Web body edit',
      updateTime: 3500,
    });
    const remoteEditedOnPhone = makeCard({
      title: 'Edited on Nothing Phone',
      content: 'Phone body edit',
      updateTime: 3200,
    });

    // Base edit started at 2000, phone pushed at 3200
    const conflict = buildConflictSnapshot(localEdited, remoteEditedOnPhone, 2000);
    assert.ok(conflict);
    assert.equal(conflict.localTitle, 'Edited on Web');
    assert.equal(conflict.remoteTitle, 'Edited on Nothing Phone');

    // No conflict if remote hasn't moved since baseUpdateTime
    const noConflict = buildConflictSnapshot(localEdited, remoteEditedOnPhone, 3200);
    assert.equal(noConflict, null);
  });

  test('reconcileCardsWithRemote preserves offline-created cards and flags conflicting phone updates instead of overwriting', () => {
    const offlineNewCard = makeCard({
      cardId: 'offline-created-1',
      title: 'Created offline on plane',
      pendingSync: true,
    });
    const dirtyLocalCard = makeCard({
      cardId: 'card-shared',
      title: 'Web offline edit',
      updateTime: 4000,
      pendingSync: true,
    });
    const phoneNewerCard = makeCard({
      cardId: 'card-shared',
      title: 'Phone newer edit',
      updateTime: 3500,
    });
    const cleanPhoneCard = makeCard({
      cardId: 'card-phone-only',
      title: 'Captured with Essential Key',
      updateTime: 3600,
    });

    const result = reconcileCardsWithRemote({
      remoteCards: [phoneNewerCard, cleanPhoneCard],
      localCards: [offlineNewCard, dirtyLocalCard],
      queuedCardIds: new Set(['offline-created-1', 'card-shared']),
      baseUpdateTimes: new Map([['card-shared', 2000]]),
    });

    assert.equal(result.conflictCount, 1);
    assert.equal(result.mergedCards.length, 3);

    const shared = result.mergedCards.find((c) => c.cardId === 'card-shared');
    assert.ok(shared?.conflict);
    assert.equal(shared.title, 'Web offline edit');
    assert.equal(shared.conflict.remoteTitle, 'Phone newer edit');

    assert.ok(result.mergedCards.find((c) => c.cardId === 'offline-created-1'));
    assert.ok(result.mergedCards.find((c) => c.cardId === 'card-phone-only'));
  });
});
