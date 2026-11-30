export type CardType = 'AUDIO' | 'TEXT' | 'CLIPPED_TEXT' | 'LINK' | 'FREEFORM' | 'TODO' | 'IMAGE';

export interface CardAudio {
  audioUri?: string;
  transcript?: string;
  duration?: number;
  startTime?: number;
  endTime?: number;
  speakerName?: string;
  timestamps?: string;
  highlightTimestamps?: number[]; // in seconds
  peaks?: number[]; // normalized waveform bar amplitudes in [0.16, 1.0]
}

export interface CardEvent {
  eventId: string;
  cardId: string;
  title: string;
  content?: string;
  check: number; // 0: unchecked, 1: checked
  time?: number;
  isPotentialReminder?: boolean;
}

export interface CardLink {
  url: string;
  title?: string;
  description?: string;
  domain?: string;
  siteName?: string;
  favicon?: string;
  preview?: string;
  text?: string;
}

export interface CardAttachment {
  attachmentId: string;
  type: number;
  source: string;
  timestamp?: number;
}

export interface CardConflictSnapshot {
  detectedAt: number;
  remoteUpdateTime: number;
  localTitle?: string;
  localSummary?: string;
  localContent?: string;
  remoteTitle?: string;
  remoteSummary?: string;
  remoteContent?: string;
  remoteCard: Card;
}

export interface Card {
  cardId: string;
  userId: string;
  type: CardType;
  title?: string;
  content?: string;
  summary?: string;
  imageUrl?: string;
  cachedImageUrl?: string;
  captureFrom?: string;
  tags?: string[];
  bulletPointsTitle?: string;
  bulletPoints?: string[];
  infoExtract?: Array<{ title: string; value: string }>;
  keyTopics?: Array<{
    title: string;
    detailedSummary: string;
    timestampReference?: string;
  }>;
  mainTopics?: Array<{
    title: string;
    content: string;
  }>;
  emotionalSummary?: string;
  locations?: Array<{
    locationName: string;
    locationUrl: string;
  }>;
  freeformInsights?: Array<{
    title?: string;
    content?: string;
    nextActions?: Array<{ title: string; prompt: string }>;
  }>;
  speakers?: Array<{ speakerId: string; description?: string }>;
  collectionId?: string;
  collectionIds?: string[];
  collectionName?: string;
  collectionNames?: string[];
  targetState: number; // 0 = active, 1 = bin/trash
  createTime: number;
  updateTime: number;
  audio?: CardAudio;
  events?: CardEvent[];
  link?: CardLink;
  attachments?: CardAttachment[];
  clientVersion?: number;
  rawClientRequestResponse?: string;
  files?: Array<{ region?: string; gcsKey?: string }>;
  pendingSync?: boolean;
  aiPending?: boolean;
  syncError?: string;
  conflict?: CardConflictSnapshot;
}

export interface Collection {
  collectionId: string;
  userId: string;
  name: string;
  color?: string;
  coverCardId?: string;
  updateTime?: number;
  cardCount?: number;
  pendingSync?: boolean;
}

export interface NothingUser {
  uuid: string;
  email: string;
  userName?: string;
  nickName?: string;
  avatarLink?: string;
  country?: string;
  token: string; // 'SESSION_COOKIE' when stored behind HttpOnly server cookie, 'DEMO_MODE' for demo
  refreshToken?: string;
  isDemo?: boolean;
  hasRefreshToken?: boolean;
  handle?: string;
  bio?: string;
  deviceLabel?: string;
  joinedAt?: string;
}

export interface SafeNothingUser {
  uuid: string;
  email: string;
  userName?: string;
  nickName?: string;
  avatarLink?: string;
  country?: string;
  isDemo?: boolean;
  hasRefreshToken?: boolean;
  handle?: string;
  bio?: string;
  deviceLabel?: string;
  joinedAt?: string;
}

export interface SyncResult {
  success: boolean;
  cardsCount: number;
  collectionsCount: number;
  lastSyncTime: number;
  pushedCount?: number;
  conflictCount?: number;
  error?: string;
}

export const CAPTURE_SOURCE_LABELS: Record<string, { uk: string; en: string }> = {
  clipboard: { uk: 'Буфер обміну', en: 'Clipboard' },
  note: { uk: 'Примітка', en: 'Note' },
  share_sheet: { uk: 'Поділитися', en: 'Share Sheet' },
  recording: { uk: 'Запис', en: 'Voice' },
  call_recording: { uk: 'Запис виклику', en: 'Call Recording' },
  screenshot: { uk: 'Знімок екрана', en: 'Screenshot' },
  camera: { uk: 'Камера', en: 'Camera' },
  'web.essential.space': { uk: 'Веб', en: 'Web' },
  whatsapp: { uk: 'WhatsApp', en: 'WhatsApp' },
  chrome: { uk: 'Chrome', en: 'Chrome' },
  instagram: { uk: 'Instagram', en: 'Instagram' },
  instaprime: { uk: 'InstaPrime', en: 'InstaPrime' },
};

export function getCaptureSourceLabel(source?: string): string {
  if (!source) return 'Note';
  const normalized = source.trim().toLowerCase();
  if (CAPTURE_SOURCE_LABELS[normalized]?.en) {
    return CAPTURE_SOURCE_LABELS[normalized].en;
  }
  if (normalized.includes('whatsapp')) return 'WhatsApp';
  if (normalized.includes('chrome')) return 'Chrome';
  if (normalized.includes('instaprime')) return 'InstaPrime';
  if (normalized.includes('instagram')) return 'Instagram';
  if (normalized.includes('screenshot')) return 'Screenshot';
  if (normalized.includes('camera')) return 'Camera';
  return source
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase());
}
