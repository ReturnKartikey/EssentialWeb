import { getCaptureSourceLabel, type Card, type CardEvent } from '@/types';

export type LibraryFilterKey =
  | 'ALL'
  | 'TEXT'
  | 'SCREENSHOT'
  | 'CAMERA'
  | 'AUDIO'
  | 'LINK'
  | 'TODO';

export type SortOrder = 'newest' | 'oldest' | 'updated';

export function formatShortDate(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();

  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function formatDetailedTimestamp(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const d = new Date(ts);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(ts?: number | null): string {
  if (!ts) return 'Never';
  const diff = Date.now() - ts;
  if (diff < 45_000) return 'Just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatShortDate(ts);
}

export function formatDurationMmSs(seconds?: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const m = Math.floor(safe / 60)
    .toString()
    .padStart(2, '0');
  const s = (safe % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function isUrgentTimestamp(ts?: number): boolean {
  if (!ts || !Number.isFinite(ts)) return false;
  const now = Date.now();
  // Urgent if due within the next 36 hours or already overdue (but not years in the past)
  return ts - now <= 36 * 60 * 60 * 1000 && now - ts < 30 * 24 * 60 * 60 * 1000;
}

export function getCardSourceBadge(card: Card): string {
  if (card.captureFrom) return getCaptureSourceLabel(card.captureFrom).toUpperCase();
  if (card.type === 'AUDIO') return 'VOICE';
  if (card.type === 'LINK') return card.link?.siteName?.toUpperCase() || 'LINK';
  if (card.type === 'IMAGE') return 'IMAGE';
  if (card.type === 'TODO') return 'TASKS';
  return 'NOTE';
}

export function matchesLibraryFilter(card: Card, filter: LibraryFilterKey): boolean {
  if (filter === 'ALL') return true;
  const src = (card.captureFrom || '').toLowerCase();
  switch (filter) {
    case 'TEXT':
      return card.type === 'TEXT' || card.type === 'CLIPPED_TEXT' || card.type === 'FREEFORM';
    case 'SCREENSHOT':
      return card.type === 'IMAGE' && (src.includes('screenshot') || !src.includes('camera'));
    case 'CAMERA':
      return card.type === 'IMAGE' && src.includes('camera');
    case 'AUDIO':
      return card.type === 'AUDIO' || Boolean(card.audio?.transcript || card.audio?.audioUri);
    case 'LINK':
      return card.type === 'LINK' || Boolean(card.link?.url);
    case 'TODO':
      return card.type === 'TODO' || Boolean(card.events && card.events.length > 0);
    default:
      return true;
  }
}

export function sortCards(cards: Card[], order: SortOrder): Card[] {
  const copy = [...cards];
  if (order === 'oldest') {
    copy.sort((a, b) => (a.createTime || 0) - (b.createTime || 0));
  } else if (order === 'updated') {
    copy.sort((a, b) => (b.updateTime || b.createTime || 0) - (a.updateTime || a.createTime || 0));
  } else {
    copy.sort((a, b) => (b.createTime || 0) - (a.createTime || 0));
  }
  return copy;
}

export function formatBytesCompact(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const GENERIC_USER_NAMES = new Set(['nothing user', 'user']);

/**
 * Resolves a human-friendly display name from a user profile, ignoring
 * generic fallback strings like "Nothing User" when an email local-part is available.
 */
export function resolveUserDisplayName(
  user?: { nickName?: string; userName?: string; email?: string } | null,
  fallback = 'User'
): string {
  const candidates = [user?.nickName, user?.userName];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed && !GENERIC_USER_NAMES.has(trimmed.toLowerCase())) {
      return trimmed;
    }
  }
  const email = user?.email?.trim();
  if (email && email !== 'user@nothing.tech') {
    const localPart = email.split('@')[0]?.trim();
    if (localPart) return localPart;
  }
  return fallback;
}

export interface FlattenedEventItem {
  event: CardEvent;
  card: Card;
}

/**
 * Distinguishes scheduled calendar Events (locations or event type or future dated) from plain To-dos.
 */
export function extractAllEventsAndTasks(activeCards: Card[]): {
  events: FlattenedEventItem[];
  tasks: FlattenedEventItem[];
} {
  const events: FlattenedEventItem[] = [];
  const tasks: FlattenedEventItem[] = [];

  for (const card of activeCards) {
    if (!card.events || card.events.length === 0) continue;
    const hasLocation = Boolean(card.locations && card.locations.length > 0);

    card.events.forEach((ev, idx) => {
      const titleLower = (ev.title || '').toLowerCase();
      const isChecklistAction = /^(confirm|pack|buy|bring|call|redeem|finalize|verify|send)\b/.test(
        titleLower
      );
      const looksLikeEvent =
        !isChecklistAction &&
        ((hasLocation && idx === 0) ||
          card.captureFrom === 'event' ||
          /\b(festival|concert|flight|meeting|dinner|trip|conference)\b/i.test(titleLower));
      if (looksLikeEvent) {
        events.push({ event: ev, card });
      } else {
        tasks.push({ event: ev, card });
      }
    });
  }

  events.sort((a, b) => (a.event.time || a.card.createTime) - (b.event.time || b.card.createTime));
  tasks.sort((a, b) => {
    if (a.event.check !== b.event.check) return a.event.check - b.event.check;
    return (a.event.time || b.card.createTime) - (b.event.time || a.card.createTime);
  });

  return { events, tasks };
}
