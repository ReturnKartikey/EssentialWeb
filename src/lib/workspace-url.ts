export type ActiveView =
  | { type: 'library' }
  | { type: 'for_you' }
  | { type: 'events' }
  | { type: 'collection'; collectionId: string }
  | { type: 'note'; cardId: string; returnTo?: ActiveView }
  | { type: 'trash' }
  | { type: 'trash_cleanup' }
  | { type: 'profile' }
  | { type: 'personal_info' }
  | { type: 'settings' }
  | { type: 'language' }
  | { type: 'essential_privacy' };

const SIMPLE_VIEWS = new Set([
  'for_you',
  'events',
  'trash',
  'trash_cleanup',
  'profile',
  'personal_info',
  'settings',
  'language',
  'essential_privacy',
]);

/**
 * Parses URL query parameters into a strongly-typed workspace view state.
 */
export function parseWorkspaceUrl(search: string): ActiveView {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawView = (params.get('view') || '').trim();
  const id = (params.get('id') || '').trim();

  if (rawView === 'collection' && id) {
    return { type: 'collection', collectionId: id };
  }

  if (rawView === 'note' && id) {
    const from = (params.get('from') || '').trim();
    const fromId = (params.get('fromId') || '').trim();
    let returnTo: ActiveView | undefined;
    if (from === 'collection' && fromId) {
      returnTo = { type: 'collection', collectionId: fromId };
    } else if (SIMPLE_VIEWS.has(from)) {
      returnTo = { type: from } as ActiveView;
    } else if (from === 'library') {
      returnTo = { type: 'library' };
    }
    return { type: 'note', cardId: id, returnTo };
  }

  if (SIMPLE_VIEWS.has(rawView)) {
    return { type: rawView } as ActiveView;
  }

  return { type: 'library' };
}

/**
 * Serializes an ActiveView into a relative browser URL for pushState/replaceState.
 */
export function serializeWorkspaceView(view: ActiveView): string {
  if (view.type === 'library') {
    return '/';
  }

  const params = new URLSearchParams();
  params.set('view', view.type);

  if (view.type === 'collection') {
    params.set('id', view.collectionId);
  } else if (view.type === 'note') {
    params.set('id', view.cardId);
    if (view.returnTo && view.returnTo.type !== 'note') {
      params.set('from', view.returnTo.type);
      if (view.returnTo.type === 'collection') {
        params.set('fromId', view.returnTo.collectionId);
      }
    }
  }

  return `/?${params.toString()}`;
}
