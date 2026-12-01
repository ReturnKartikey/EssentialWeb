'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { SelectMenu } from '@/components/SelectMenu';
import { formatShortDate, getCardSourceBadge } from '@/lib/formatters';
import { useScrollLock } from '@/lib/useScrollLock';

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
  onOpenNote: (cardId: string) => void;
}

const RECENT_SEARCH_KEY = 'essential_search_recent';

export function SearchOverlay({ open, onClose, onOpenNote }: SearchOverlayProps) {
  const { cards, collections } = useSync();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(RECENT_SEARCH_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 6);
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [scopeFilter, setScopeFilter] = useState<'ALL' | 'HAS_TASKS' | 'HAS_LOCATION'>('ALL');
  const [collectionFilterId, setCollectionFilterId] = useState<string>('');
  const [prevOpen, setPrevOpen] = useState(false);
  const [prevQuery, setPrevQuery] = useState(query);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setScopeFilter('ALL');
    setCollectionFilterId('');
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  if (query !== prevQuery) {
    setPrevQuery(query);
    setSelectedIndex(0);
  }

  useScrollLock(open);

  const activeCards = useMemo(
    () => cards.filter((c) => c.targetState === 0),
    [cards]
  );

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  const suggestedTopics = useMemo(() => {
    const tagCounts = new Map<string, number>();
    for (const c of activeCards) {
      for (const tag of c.tags || []) {
        const clean = tag.trim().toLowerCase();
        if (clean) tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([tag]) => `#${tag.replace(/^#+/, '')}`);

    return [...topTags, 'Images', 'Voice', 'Links', 'Tasks'];
  }, [activeCards]);

  const hasActiveFilter = scopeFilter !== 'ALL' || Boolean(collectionFilterId);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q && !hasActiveFilter) return [];

    return activeCards
      .filter((card) => {
        if (scopeFilter === 'HAS_TASKS' && (!card.events || card.events.length === 0)) {
          return false;
        }
        if (scopeFilter === 'HAS_LOCATION' && (!card.locations || card.locations.length === 0)) {
          return false;
        }
        if (collectionFilterId) {
          const matchesCol =
            card.collectionId === collectionFilterId ||
            card.collectionIds?.includes(collectionFilterId);
          if (!matchesCol) return false;
        }
        return true;
      })
      .map((card) => {
        if (!q) {
          return {
            card,
            matchedIn:
              scopeFilter === 'HAS_LOCATION'
                ? 'Location'
                : scopeFilter === 'HAS_TASKS'
                  ? 'Tasks'
                  : 'Collection',
          };
        }

        const cleanTag = q.startsWith('#') ? q.slice(1) : q;
        let matchedIn = '';

        if (q === 'images' && card.type === 'IMAGE') matchedIn = 'Image';
        else if (q === 'voice' && card.type === 'AUDIO') matchedIn = 'Voice';
        else if (q === 'links' && card.type === 'LINK') matchedIn = 'Link';
        else if (q === 'tasks' && (card.type === 'TODO' || (card.events && card.events.length > 0)))
          matchedIn = 'Tasks';
        else if (card.title?.toLowerCase().includes(q)) matchedIn = 'Title';
        else if (card.summary?.toLowerCase().includes(q)) matchedIn = 'Summary';
        else if (card.content?.toLowerCase().includes(q)) matchedIn = 'Note';
        else if (card.audio?.transcript?.toLowerCase().includes(q)) matchedIn = 'Transcript';
        else if (card.tags?.some((t) => t.toLowerCase().includes(cleanTag))) matchedIn = 'Tag';
        else if (card.events?.some((e) => e.title.toLowerCase().includes(q))) matchedIn = 'Task';
        else if (card.locations?.some((l) => l.locationName.toLowerCase().includes(q)))
          matchedIn = 'Location';
        else if (
          card.collectionName?.toLowerCase().includes(q) ||
          card.collectionNames?.some((n) => n.toLowerCase().includes(q))
        )
          matchedIn = 'Collection';
        else if (card.link?.url?.toLowerCase().includes(q)) matchedIn = 'URL';

        return matchedIn ? { card, matchedIn } : null;
      })
      .filter((x): x is { card: (typeof activeCards)[number]; matchedIn: string } => Boolean(x));
  }, [activeCards, collectionFilterId, hasActiveFilter, query, scopeFilter]);

  const recordSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    const next = [clean, ...recentSearches.filter((r) => r !== clean)].slice(0, 6);
    setRecentSearches(next);
    try {
      window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const openResult = (cardId: string) => {
    recordSearch(query);
    onClose();
    onOpenNote(cardId);
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' && results.length > 0) {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % results.length);
      } else if (e.key === 'ArrowUp' && results.length > 0) {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
      } else if (e.key === 'Enter' && results[selectedIndex]) {
        e.preventDefault();
        openResult(results[selectedIndex].card.cardId);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-canvas px-6 py-8 sm:py-12"
      role="dialog"
      aria-modal="true"
      aria-label="Global Search"
    >
      <div className="animate-essential-in mx-auto w-full max-w-[840px]">
        {/* Search Bar Row */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="essential-focus flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>

          <div className="relative flex flex-1 items-center">
            <label htmlFor="global-search-input" className="sr-only">
              Search Essential Space captures
            </label>
            <span
              aria-hidden="true"
              className="material-symbols-outlined pointer-events-none absolute left-5 text-[20px] text-text-secondary"
            >
              search
            </span>
            <input
              ref={inputRef}
              id="global-search-input"
              type="search"
              spellCheck={false}
              autoComplete="off"
              placeholder="Search notes, voice transcripts, tags, links..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="essential-focus h-[52px] w-full rounded-full bg-surface-card pl-12 pr-12 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="essential-focus absolute right-3.5 rounded-full p-1.5 text-text-secondary hover:text-text-primary"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            )}
          </div>
        </div>

        {/* Search Filters (Has Tasks, Has Location, By Collection) */}
        <div className="mt-4 flex flex-wrap items-center gap-space-sm">
          {(
            [
              { key: 'ALL', label: 'All captures', icon: 'apps' },
              { key: 'HAS_TASKS', label: 'Has Tasks', icon: 'check_box' },
              { key: 'HAS_LOCATION', label: 'Has Location', icon: 'location_on' },
            ] as const
          ).map((chip) => {
            const active = scopeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                onClick={() => setScopeFilter(chip.key)}
                className={`essential-focus inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 font-label-btn text-xs transition-colors ${
                  active
                    ? 'bg-text-primary text-on-primary'
                    : 'bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">{chip.icon}</span>
                <span>{chip.label}</span>
              </button>
            );
          })}

          {collections.length > 0 && (
            <SelectMenu
              ariaLabel="Filter search by collection"
              value={collectionFilterId}
              onChange={setCollectionFilterId}
              variant="card"
              size="sm"
              options={[
                { value: '', label: 'All collections' },
                ...collections.map((col) => ({
                  value: col.collectionId,
                  label: col.name,
                })),
              ]}
            />
          )}
        </div>

        {/* Suggested Topics */}
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-section-label text-section-label uppercase text-text-secondary">
              SUGGESTED TOPICS
            </span>
          </div>
          <div className="flex flex-wrap gap-space-sm">
            {suggestedTopics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => setQuery(topic)}
                className="essential-focus h-9 rounded-full bg-surface-card px-4 font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle"
              >
                {topic}
              </button>
            ))}
          </div>
        </div>

        {/* Instant Matches or Recent Searches */}
        {query.trim() || hasActiveFilter ? (
          <div className="mt-8">
            <div className="mb-3 flex items-center justify-between font-section-label text-section-label uppercase text-text-secondary">
              <span>INSTANT MATCHES</span>
              <span className="font-meta-mono tabular-nums">{results.length}</span>
            </div>

            {results.length === 0 ? (
              <div className="rounded-[28px] bg-surface-card p-space-lg text-center font-body-md text-body-md text-text-secondary">
                No captures match your current search filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-space-md sm:grid-cols-2">
                {results.map(({ card, matchedIn }, idx) => (
                  <button
                    key={card.cardId}
                    type="button"
                    onClick={() => openResult(card.cardId)}
                    className={`essential-focus flex flex-col justify-between rounded-[24px] p-space-lg text-left transition-colors ${
                      idx === selectedIndex
                        ? 'bg-surface-subtle ring-1 ring-text-primary/50'
                        : 'bg-surface-card hover:bg-surface-subtle'
                    }`}
                  >
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2 font-meta-mono text-meta-mono text-text-tertiary">
                        <span>
                          {getCardSourceBadge(card)} · {formatShortDate(card.createTime)}
                        </span>
                        <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-badge-mono text-text-primary">
                          {matchedIn}
                        </span>
                      </div>
                      <h3 className="font-body-lg text-body-lg font-medium text-text-primary">
                        {card.title || 'Untitled Capture'}
                      </h3>
                      {(card.summary || card.content || card.audio?.transcript) && (
                        <p className="mt-1.5 line-clamp-2 font-body-sm text-body-sm text-text-secondary">
                          {card.summary || card.content || card.audio?.transcript}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : recentSearches.length > 0 ? (
          <div className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-section-label text-section-label uppercase text-text-secondary">
                RECENT SEARCHES
              </span>
              <button
                type="button"
                onClick={() => {
                  setRecentSearches([]);
                  try {
                    window.localStorage.removeItem(RECENT_SEARCH_KEY);
                  } catch {}
                }}
                className="font-label-btn text-xs text-text-tertiary hover:text-text-primary"
              >
                Clear
              </button>
            </div>
            <div className="overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle">
              {recentSearches.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="essential-focus flex w-full items-center justify-between px-space-lg py-3.5 text-left font-body-md text-body-md text-text-primary hover:bg-surface-subtle"
                >
                  <span className="flex items-center gap-3">
                    <span className="material-symbols-outlined text-[18px] text-text-tertiary">
                      history
                    </span>
                    {term}
                  </span>
                  <span className="material-symbols-outlined text-[16px] text-text-tertiary">
                    north_west
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
