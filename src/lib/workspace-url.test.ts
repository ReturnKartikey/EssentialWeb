import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkspaceUrl, serializeWorkspaceView } from './workspace-url.ts';

describe('Workspace URL Deep-Linking & History Serialization', () => {
  it('defaults empty or unknown query params to library view at /', () => {
    assert.deepEqual(parseWorkspaceUrl(''), { type: 'library' });
    assert.deepEqual(parseWorkspaceUrl('?view=unknown_view'), { type: 'library' });
    assert.equal(serializeWorkspaceView({ type: 'library' }), '/');
  });

  it('round-trips note deep links including return destination context', () => {
    const serialized = serializeWorkspaceView({
      type: 'note',
      cardId: 'card_abc_123',
      returnTo: { type: 'collection', collectionId: 'col_99' },
    });
    assert.equal(serialized, '/?view=note&id=card_abc_123&from=collection&fromId=col_99');

    const parsed = parseWorkspaceUrl(serialized.replace('/?', '?'));
    assert.deepEqual(parsed, {
      type: 'note',
      cardId: 'card_abc_123',
      returnTo: { type: 'collection', collectionId: 'col_99' },
    });
  });

  it('round-trips collection and settings sub-views cleanly', () => {
    for (const view of [
      { type: 'for_you' as const },
      { type: 'events' as const },
      { type: 'trash' as const },
      { type: 'profile' as const },
      { type: 'settings' as const },
      { type: 'collection' as const, collectionId: 'goa_trip' },
    ]) {
      const url = serializeWorkspaceView(view);
      const parsed = parseWorkspaceUrl(url.replace('/?', '?'));
      assert.deepEqual(parsed, view);
    }
  });
});
