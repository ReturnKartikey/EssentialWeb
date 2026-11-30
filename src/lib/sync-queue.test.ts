import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { coalesceSyncQueue, computeBackoffMs } from './sync-queue-utils.ts';
import type { SyncQueueItem } from './db.ts';

let seq = 0;
const nextId = () => `op_${++seq}`;

describe('Offline Sync Queue — Coalescing, Deduplication & Backoff', () => {
  test('computeBackoffMs grows exponentially up to 60s cap', () => {
    assert.equal(computeBackoffMs(0, 0), 1000);
    assert.equal(computeBackoffMs(1, 0), 2000);
    assert.equal(computeBackoffMs(2, 0), 4000);
    assert.equal(computeBackoffMs(5, 0), 32000);
    assert.equal(computeBackoffMs(8, 0), 60000);
  });

  test('coalesces rapid UPDATE_CARD edits on same card while preserving earliest baseUpdateTime', () => {
    let queue: SyncQueueItem[] = [];
    queue = coalesceSyncQueue(
      queue,
      {
        entityId: 'card-1',
        action: 'UPDATE_CARD',
        payload: { draft: 1 },
        baseUpdateTime: 1000,
        timestamp: 1100,
      },
      nextId
    );
    queue = coalesceSyncQueue(
      queue,
      {
        entityId: 'card-1',
        action: 'UPDATE_CARD',
        payload: { draft: 2 },
        baseUpdateTime: 1100,
        timestamp: 1200,
      },
      nextId
    );

    assert.equal(queue.length, 1);
    assert.equal(queue[0].baseUpdateTime, 1000);
    assert.equal(queue[0].timestamp, 1200);
    assert.equal(queue[0].payload.draft, 2);
  });

  test('merges offline UPDATE_CARD into pending CREATE_CARD without duplicate ops', () => {
    let queue: SyncQueueItem[] = [];
    queue = coalesceSyncQueue(
      queue,
      {
        entityId: 'offline-card-1',
        action: 'CREATE_CARD',
        payload: { card: { cardId: 'offline-card-1', title: 'Initial' } },
        timestamp: 2000,
      },
      nextId
    );
    queue = coalesceSyncQueue(
      queue,
      {
        entityId: 'offline-card-1',
        action: 'UPDATE_CARD',
        payload: { card: { cardId: 'offline-card-1', title: 'Edited offline' } },
        timestamp: 2500,
      },
      nextId
    );

    assert.equal(queue.length, 1);
    assert.equal(queue[0].action, 'CREATE_CARD');
    assert.equal(queue[0].payload.card.title, 'Edited offline');
  });

  test('HARD_DELETE_CARD removes un-synced offline CREATE_CARD cleanly', () => {
    let queue: SyncQueueItem[] = [];
    queue = coalesceSyncQueue(
      queue,
      {
        entityId: 'temp-card',
        action: 'CREATE_CARD',
        payload: {},
        timestamp: 100,
      },
      nextId
    );
    queue = coalesceSyncQueue(
      queue,
      {
        entityId: 'temp-card',
        action: 'HARD_DELETE_CARD',
        payload: {},
        timestamp: 200,
      },
      nextId
    );

    assert.equal(queue.length, 0);
  });

  test('TRASH_CARD and RESTORE_CARD flip cleanly without duplicate queue entries', () => {
    let queue: SyncQueueItem[] = [];
    queue = coalesceSyncQueue(
      queue,
      { entityId: 'card-9', action: 'TRASH_CARD', payload: {}, timestamp: 100 },
      nextId
    );
    queue = coalesceSyncQueue(
      queue,
      { entityId: 'card-9', action: 'RESTORE_CARD', payload: {}, timestamp: 200 },
      nextId
    );

    assert.equal(queue.length, 1);
    assert.equal(queue[0].action, 'RESTORE_CARD');
  });
});
