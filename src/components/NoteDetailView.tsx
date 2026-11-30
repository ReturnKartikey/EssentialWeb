'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { MediaPreview } from '@/components/MediaPreview';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { cacheMediaBlob, getCachedMediaBlob, updateDbCard } from '@/lib/db';
import { refreshSignedMediaUrls } from '@/lib/sync-engine';
import {
  formatDetailedTimestamp,
  formatDurationMmSs,
  getCardSourceBadge,
} from '@/lib/formatters';
import {
  cardToMarkdown,
  exportCardAsPdf,
  exportCardAsPng,
  parseTimestampToSeconds,
  sanitizeFilename,
  triggerFileDownload,
} from '@/lib/export-utils';
import { analyzeAudioBlob, resampleWaveformPeaks } from '@/lib/audio-analysis';
import { getSafeExternalUrl, isSafeHttpUrl } from '@/lib/security';
import { generateUuid } from '@/lib/uuid';
import { useScrollLock } from '@/lib/useScrollLock';

interface NoteDetailViewProps {
  cardId: string;
  onBack: () => void;
  onOpenCollection: (collectionId: string) => void;
  onOpenAddToCollection: (cardId: string) => void;
}

export function NoteDetailView({
  cardId,
  onBack,
  onOpenCollection,
  onOpenAddToCollection,
}: NoteDetailViewProps) {
  const {
    user,
    cards,
    collections,
    updateCard,
    reanalyzeCardWithAi,
    toggleTodo,
    trashCards,
    restoreCards,
    hardDeleteCards,
    resolveCardConflict,
  } = useSync();

  const card = useMemo(
    () => cards.find((c) => c.cardId === cardId),
    [cardId, cards]
  );

  const [draftTitle, setDraftTitle] = useState(() => card?.title || '');
  const [draftSummary, setDraftSummary] = useState(() => card?.summary || '');
  const [draftContent, setDraftContent] = useState(() => card?.content || '');
  const [draftTags, setDraftTags] = useState(() => (card?.tags || []).join(', '));
  const [editingTags, setEditingTags] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement>(null);
  const shareOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const titleInputRef = useRef<HTMLTextAreaElement>(null);

  const [newTaskText, setNewTaskText] = useState('');
  const [copiedField, setCopiedField] = useState<'body' | 'transcript' | 'link' | null>(null);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0 });
  useScrollLock(lightboxOpen);

  const audioRef = useRef<HTMLAudioElement>(null);
  const waveformScrubRef = useRef<HTMLDivElement>(null);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioPeaks, setAudioPeaks] = useState<number[] | undefined>(undefined);
  const [audioLoadError, setAudioLoadError] = useState(false);
  const [scrubbingWave, setScrubbingWave] = useState(false);

  const cardSyncStamp = card ? `${card.cardId}:${card.updateTime}` : '';
  const [prevCardSyncStamp, setPrevCardSyncStamp] = useState<string>(cardSyncStamp);
  if (card && cardSyncStamp !== prevCardSyncStamp) {
    setPrevCardSyncStamp(cardSyncStamp);
    setDraftTitle(card.title || '');
    setDraftSummary(card.summary || '');
    setDraftContent(card.content || '');
    setDraftTags((card.tags || []).join(', '));
    setEditingTags(false);
    setSaveFeedback(null);
  }

  const audioKey = card?.audio
    ? `${card.cardId}:${card.audio.audioUri || ''}:${card.audio.duration || 0}`
    : '';
  const [prevAudioKey, setPrevAudioKey] = useState(audioKey);
  if (audioKey !== prevAudioKey) {
    setPrevAudioKey(audioKey);
    if (!card?.audio) {
      setAudioSrc(null);
      setAudioPeaks(undefined);
    } else {
      setAudioDuration(card.audio.duration || 0);
      setAudioPeaks(card.audio.peaks);
      setAudioCurrentTime(0);
      setAudioPlaying(false);
      setAudioLoadError(false);
    }
  }

  useEffect(() => {
    const targetCard = card;
    if (!targetCard?.audio) return;

    let cancelled = false;
    let objectUrl: string | null = null;

    async function loadAudio() {
      const activeCard = targetCard!;
      const cached = await getCachedMediaBlob(`${activeCard.cardId}:audio`);
      if (cached?.blob && !cancelled) {
        objectUrl = URL.createObjectURL(cached.blob);
        setAudioSrc(objectUrl);

        if (cached.peaks?.length && !activeCard.audio?.peaks?.length) {
          setAudioPeaks(cached.peaks);
          await updateDbCard(activeCard.cardId, {
            audio: {
              ...activeCard.audio,
              peaks: cached.peaks,
              duration: activeCard.audio?.duration || cached.duration,
            },
          });
        } else if (!cached.peaks?.length && !activeCard.audio?.peaks?.length) {
          const analyzed = await analyzeAudioBlob(cached.blob, 24);
          if (!cancelled && (analyzed.peaks?.length || analyzed.duration > 0)) {
            const nextPeaks = analyzed.peaks;
            const nextDur = activeCard.audio?.duration || analyzed.duration;
            if (nextPeaks?.length) setAudioPeaks(nextPeaks);
            if (nextDur) setAudioDuration(nextDur);
            await cacheMediaBlob({
              ...cached,
              peaks: nextPeaks,
              duration: nextDur,
              updatedAt: Date.now(),
            });
            await updateDbCard(activeCard.cardId, {
              audio: {
                ...activeCard.audio,
                peaks: nextPeaks,
                duration: nextDur,
              },
            });
          }
        }
        return;
      }

      if (activeCard.audio?.audioUri && isSafeHttpUrl(activeCard.audio.audioUri) && !cancelled) {
        setAudioSrc(activeCard.audio.audioUri);
      }
    }

    void loadAudio();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [card]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  useEffect(() => {
    if (!shareMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setShareMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShareMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [shareMenuOpen]);

  if (!card) {
    return (
      <section className="mx-auto w-full max-w-[1280px] px-6 py-20 text-center lg:px-margin">
        <p className="font-body-md text-body-md text-text-secondary">Capture not found or deleted.</p>
        <button
          type="button"
          onClick={onBack}
          className="essential-focus mt-4 h-10 rounded-full bg-surface-card px-5 font-label-btn text-label-btn text-text-primary"
        >
          Back
        </button>
      </section>
    );
  }

  const hasImage = Boolean(card.cachedImageUrl || card.imageUrl || card.link?.preview);
  const safeLinkUrl = getSafeExternalUrl(card.link?.url);
  const resolvedImageSrc =
    (card.cachedImageUrl && (card.cachedImageUrl.startsWith('data:image/') || isSafeHttpUrl(card.cachedImageUrl))
      ? card.cachedImageUrl
      : undefined) ||
    (card.imageUrl && (card.imageUrl.startsWith('data:image/') || isSafeHttpUrl(card.imageUrl))
      ? card.imageUrl
      : undefined);

  const cardCollectionIds =
    card.collectionIds && card.collectionIds.length > 0
      ? card.collectionIds
      : card.collectionId
        ? [card.collectionId]
        : [];
  const cardCollections = collections.filter((c) => cardCollectionIds.includes(c.collectionId));

  const normalizedCardTags = (card.tags || [])
    .map((t) => t.trim().replace(/^#/, ''))
    .filter(Boolean)
    .join(', ');
  const normalizedDraftTags = draftTags
    .split(',')
    .map((t) => t.trim().replace(/^#/, ''))
    .filter(Boolean)
    .join(', ');
  const hasTextChanges =
    (draftTitle.trim() || 'Untitled Capture') !== (card.title?.trim() || 'Untitled Capture') ||
    draftSummary !== (card.summary || '') ||
    draftContent !== (card.content || '') ||
    normalizedDraftTags !== normalizedCardTags;

  const autoResizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  const handleSaveEdit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveFeedback(null);

    const parsedTags = draftTags
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    const res = await updateCard(
      {
        ...card,
        title: draftTitle.trim() || 'Untitled Capture',
        summary: draftSummary.trim(),
        content: draftContent,
        tags: parsedTags,
      },
      { baseUpdateTime: card.updateTime }
    );

    setSaving(false);
    setEditingTags(false);
    if (res.conflict) {
      setSaveFeedback('Remote edits on your phone conflict with these changes.');
    } else if (!res.success) {
      setSaveFeedback('Saved locally in queue — will sync automatically.');
    } else {
      setSaveFeedback('Saved.');
      window.setTimeout(() => setSaveFeedback(null), 2000);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskText.trim();
    if (!title) return;

    const nextEvents = [
      ...(card.events || []),
      {
        eventId: generateUuid(),
        cardId: card.cardId,
        title,
        check: 0,
        time: Date.now(),
      },
    ];
    setNewTaskText('');
    await updateCard({ ...card, events: nextEvents }, { baseUpdateTime: card.updateTime });
  };

  const handleCopy = async (text: string, field: 'body' | 'transcript' | 'link') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleAudioError = async () => {
    if (!card.files?.length || user?.isDemo || typeof navigator === 'undefined' || !navigator.onLine) {
      setAudioLoadError(true);
      return;
    }

    const urlMap = await refreshSignedMediaUrls('SESSION_COOKIE', card.files);
    const matching = card.files.find((f) => f.gcsKey && urlMap.has(f.gcsKey));
    if (matching?.gcsKey) {
      const freshUrl = urlMap.get(matching.gcsKey)!;
      setAudioSrc(freshUrl);
      await updateDbCard(card.cardId, {
        audio: { ...card.audio, audioUri: freshUrl },
      });
      try {
        const res = await fetch(`/api/proxy?url=${encodeURIComponent(freshUrl)}`);
        if (res.ok) {
          const blob = await res.blob();
          const analyzed = await analyzeAudioBlob(blob, 24);
          if (analyzed.peaks?.length) setAudioPeaks(analyzed.peaks);
          if (analyzed.duration > 0) setAudioDuration(analyzed.duration);
          await cacheMediaBlob({
            key: `${card.cardId}:audio`,
            cardId: card.cardId,
            kind: 'audio',
            blob,
            mimeType: blob.type || 'audio/wav',
            remoteUrl: freshUrl,
            peaks: analyzed.peaks,
            duration: analyzed.duration || card.audio?.duration,
            updatedAt: Date.now(),
          });
          await updateDbCard(card.cardId, {
            audio: {
              ...card.audio,
              audioUri: freshUrl,
              peaks: analyzed.peaks || card.audio?.peaks,
              duration: card.audio?.duration || analyzed.duration,
            },
          });
        }
      } catch {}
    } else {
      setAudioLoadError(true);
    }
  };

  const seekAudio = (seconds: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(seconds, el.duration || seconds));
    setAudioCurrentTime(el.currentTime);
    if (el.paused) {
      void el.play();
      setAudioPlaying(true);
    }
  };

  const togglePlayPause = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setAudioPlaying(true);
    } else {
      el.pause();
      setAudioPlaying(false);
    }
  };

  const handleDownloadImage = () => {
    if (!resolvedImageSrc) return;
    const a = document.createElement('a');
    a.href = resolvedImageSrc;
    a.download = `${(card.title || 'capture').replace(/[^a-z0-9_-]+/gi, '_')}.webp`;
    a.click();
  };

  const handleReanalyze = async (customPrompt?: string) => {
    if (reanalyzing) return;
    setReanalyzing(true);
    setSaveFeedback(null);
    const res = await reanalyzeCardWithAi(card.cardId, customPrompt);
    setReanalyzing(false);
    if (res.success) {
      setSaveFeedback('AI analysis updated.');
      window.setTimeout(() => setSaveFeedback(null), 2600);
    } else {
      setSaveFeedback(res.error || 'Could not re-analyze capture.');
    }
  };

  const handleExportMarkdown = () => {
    setShareMenuOpen(false);
    triggerFileDownload(
      `${sanitizeFilename(card.title || 'capture')}.md`,
      cardToMarkdown(card),
      'text/markdown;charset=utf-8'
    );
  };

  const handleShareImage = async () => {
    if (sharingImage) return;
    setShareMenuOpen(false);
    setSharingImage(true);
    try {
      await exportCardAsPng(card, resolvedImageSrc);
      setSaveFeedback('Card image exported.');
      window.setTimeout(() => setSaveFeedback(null), 2200);
    } finally {
      setSharingImage(false);
    }
  };

  const handleSharePdf = () => {
    setShareMenuOpen(false);
    exportCardAsPdf(card, resolvedImageSrc);
  };

  const handleShareMenuKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      shareOptionRefs.current[(idx + 1) % 3]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      shareOptionRefs.current[(idx + 2) % 3]?.focus();
    }
  };

  return (
    <section className="mx-auto w-full max-w-[1280px] px-6 pb-32 pt-space-lg lg:px-margin">
      {/* Header Toolbar */}
      <div className="mb-space-lg flex flex-wrap items-center justify-between gap-space-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to list"
            className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {card.targetState === 1 && (
              <span className="rounded-full bg-accent-red/15 px-3 py-1 font-meta-mono text-badge-mono text-accent-red">
                IN TRASH
              </span>
            )}
            {card.pendingSync && !card.conflict && (
              <span className="rounded-full bg-surface-card px-3 py-1 font-meta-mono text-badge-mono text-text-secondary">
                SYNC QUEUED
              </span>
            )}
            {saveFeedback && (
              <span className="rounded-full bg-surface-subtle px-3 py-1 font-meta-mono text-meta-mono text-text-primary">
                {saveFeedback}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-space-sm">
          <button
            type="button"
            disabled={reanalyzing}
            onClick={() => void handleReanalyze()}
            className="essential-focus flex h-9 items-center gap-1.5 rounded-full bg-surface-card px-4 font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-[16px] ${
                reanalyzing ? 'animate-spin' : ''
              }`}
            >
              auto_awesome
            </span>
            <span>{reanalyzing ? 'Analyzing...' : 'Re-analyze AI'}</span>
          </button>

          <div ref={shareMenuRef} className="relative">
            <button
              type="button"
              disabled={sharingImage}
              aria-haspopup="menu"
              aria-expanded={shareMenuOpen}
              aria-label="Share capture"
              onMouseDown={(e) => {
                e.preventDefault();
                setShareMenuOpen((prev) => !prev);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShareMenuOpen((prev) => !prev);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setShareMenuOpen(true);
                  window.setTimeout(() => shareOptionRefs.current[0]?.focus(), 20);
                }
              }}
              className={`essential-focus flex h-9 items-center gap-1.5 rounded-full px-4 font-label-btn text-xs transition-colors active:scale-[0.98] disabled:opacity-50 ${
                shareMenuOpen
                  ? 'bg-text-primary text-on-primary'
                  : 'bg-surface-card text-text-primary hover:bg-surface-subtle'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">
                {sharingImage ? 'hourglass_top' : 'share'}
              </span>
              <span>{sharingImage ? 'Rendering...' : 'Share'}</span>
            </button>

            {shareMenuOpen && (
              <div
                role="menu"
                aria-label="Share formats"
                className="animate-essential-in absolute right-0 top-full z-40 mt-2 w-44 origin-top-right overflow-hidden rounded-[22px] bg-surface-card p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] ring-1 ring-surface-subtle"
              >
                <button
                  ref={(el) => {
                    shareOptionRefs.current[0] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={() => void handleShareImage()}
                  onKeyDown={(e) => handleShareMenuKeyDown(e, 0)}
                  className="essential-focus flex w-full items-center gap-2.5 rounded-[16px] px-3.5 py-2.5 text-left font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle"
                >
                  <span className="material-symbols-outlined text-[17px] text-text-secondary">
                    image
                  </span>
                  <span>Image</span>
                </button>

                <button
                  ref={(el) => {
                    shareOptionRefs.current[1] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={handleSharePdf}
                  onKeyDown={(e) => handleShareMenuKeyDown(e, 1)}
                  className="essential-focus flex w-full items-center gap-2.5 rounded-[16px] px-3.5 py-2.5 text-left font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle"
                >
                  <span className="material-symbols-outlined text-[17px] text-text-secondary">
                    picture_as_pdf
                  </span>
                  <span>PDF</span>
                </button>

                <button
                  ref={(el) => {
                    shareOptionRefs.current[2] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={handleExportMarkdown}
                  onKeyDown={(e) => handleShareMenuKeyDown(e, 2)}
                  className="essential-focus flex w-full items-center gap-2.5 rounded-[16px] px-3.5 py-2.5 text-left font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle"
                >
                  <span className="material-symbols-outlined text-[17px] text-text-secondary">
                    description
                  </span>
                  <span>Markdown</span>
                </button>
              </div>
            )}
          </div>

          {resolvedImageSrc && (
            <button
              type="button"
              onClick={handleDownloadImage}
              aria-label="Download capture image"
              className="essential-focus flex h-9 items-center gap-1.5 rounded-full bg-surface-card px-4 font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span className="hidden sm:inline">Download</span>
            </button>
          )}

          {card.targetState === 1 ? (
            <>
              <button
                type="button"
                onClick={() => void restoreCards([card.cardId])}
                className="essential-focus h-9 rounded-full bg-text-primary px-4 font-label-btn text-xs text-on-primary"
              >
                Restore
              </button>
              <button
                type="button"
                onClick={() => setConfirmPermanentDelete(true)}
                className="essential-focus h-9 rounded-full bg-accent-red px-4 font-label-btn text-xs text-text-primary"
              >
                Delete forever
              </button>
            </>
          ) : (
            <button
              type="button"
              aria-label="Move capture to trash"
              onClick={() => setConfirmTrash(true)}
              className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-card text-text-secondary transition-colors hover:bg-surface-subtle hover:text-accent-red"
            >
              <span className="material-symbols-outlined text-[17px]">delete</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Two-Way Conflict Resolution Panel */}
      {card.conflict && (
        <div role="alert" className="mb-space-lg rounded-[30px] bg-surface-card p-space-lg">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-red" />
            <h2 className="font-body-lg text-body-lg font-medium text-text-primary">
              Sync conflict detected — choose how to reconcile
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-space-md sm:grid-cols-2">
            <div className="rounded-[20px] bg-surface-subtle p-space-md">
              <p className="mb-1.5 font-section-label text-section-label uppercase text-text-secondary">
                YOUR WEB EDIT
              </p>
              <p className="font-body-md text-body-md font-medium text-text-primary">
                {card.conflict.localTitle || 'Untitled'}
              </p>
              <p className="mt-1 line-clamp-3 font-body-sm text-body-sm text-text-secondary">
                {card.conflict.localContent || card.conflict.localSummary}
              </p>
            </div>

            <div className="rounded-[20px] bg-surface-subtle p-space-md">
              <p className="mb-1.5 font-section-label text-section-label uppercase text-accent-red">
                NOTHING PHONE (NEWER CLOUD VERSION)
              </p>
              <p className="font-body-md text-body-md font-medium text-text-primary">
                {card.conflict.remoteTitle || 'Untitled'}
              </p>
              <p className="mt-1 line-clamp-3 font-body-sm text-body-sm text-text-secondary">
                {card.conflict.remoteContent || card.conflict.remoteSummary}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-space-sm">
            <button
              type="button"
              onClick={() => void resolveCardConflict(card.cardId, 'remote')}
              className="essential-focus rounded-full bg-text-primary px-4 py-2 font-label-btn text-xs text-on-primary"
            >
              Keep phone version
            </button>
            <button
              type="button"
              onClick={() => void resolveCardConflict(card.cardId, 'both')}
              className="essential-focus rounded-full bg-surface-subtle px-4 py-2 font-label-btn text-xs text-text-primary"
            >
              Keep both (save copy)
            </button>
            <button
              type="button"
              onClick={() => void resolveCardConflict(card.cardId, 'local')}
              className="essential-focus rounded-full bg-accent-red/20 px-4 py-2 font-label-btn text-xs text-accent-red"
            >
              Overwrite cloud with web edit
            </button>
          </div>
        </div>
      )}

      {/* Asymmetrical Split View (DESIGN.md max 1280px) */}
      <div className="grid grid-cols-1 gap-gutter lg:grid-cols-12">
        {/* Left Column (5 cols) */}
        <div className="space-y-space-md lg:sticky lg:top-8 lg:col-span-5 lg:self-start">
          {hasImage && (
            <div className="group relative overflow-hidden rounded-[30px] bg-surface-card">
              <MediaPreview card={card} className="max-h-[540px] w-full object-contain" />
              {resolvedImageSrc && (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    setLightboxOpen(true);
                  }}
                  aria-label="Inspect image fullscreen with zoom"
                  className="essential-focus absolute bottom-4 right-4 flex items-center gap-1.5 rounded-full bg-canvas/90 px-3.5 py-1.5 font-meta-mono text-meta-mono text-text-primary transition-transform active:scale-[0.96]"
                >
                  <span className="material-symbols-outlined text-[16px]">zoom_in</span>
                  <span>Inspect</span>
                </button>
              )}
            </div>
          )}

          {card.audio && (
            <div className="rounded-[30px] bg-surface-card p-space-lg">
              {audioSrc && (
                <audio
                  ref={audioRef}
                  src={audioSrc}
                  onTimeUpdate={() =>
                    setAudioCurrentTime(audioRef.current?.currentTime || 0)
                  }
                  onLoadedMetadata={() =>
                    setAudioDuration(
                      audioRef.current?.duration || card.audio?.duration || 0
                    )
                  }
                  onEnded={() => setAudioPlaying(false)}
                  onError={() => void handleAudioError()}
                />
              )}

              <div className="mb-4 flex items-center justify-between">
                <span className="font-section-label text-section-label uppercase text-text-secondary">
                  VOICE RECORDING
                </span>
                <span className="font-meta-mono text-meta-mono text-text-primary tabular-nums">
                  {formatDurationMmSs(audioCurrentTime)} / {formatDurationMmSs(audioDuration)}
                </span>
              </div>

              {/* Seekable 24-Bar Waveform Scrubber */}
              {(() => {
                const effectiveDuration = Math.max(audioDuration, 1);
                const progressRatio = Math.max(0, Math.min(1, audioCurrentTime / effectiveDuration));
                const bars = resampleWaveformPeaks(audioPeaks || card.audio?.peaks, 24);

                const seekFromClientX = (clientX: number) => {
                  const track = waveformScrubRef.current;
                  if (!track || !audioSrc || audioLoadError) return;
                  const rect = track.getBoundingClientRect();
                  if (rect.width <= 0) return;
                  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
                  seekAudio(ratio * effectiveDuration);
                };

                return (
                  <div
                    ref={waveformScrubRef}
                    role="slider"
                    tabIndex={0}
                    aria-label="Seek voice recording waveform"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(effectiveDuration)}
                    aria-valuenow={Math.round(audioCurrentTime)}
                    aria-valuetext={`${formatDurationMmSs(audioCurrentTime)} of ${formatDurationMmSs(audioDuration)}`}
                    onPointerDown={(e) => {
                      if (!audioSrc || audioLoadError) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setScrubbingWave(true);
                      seekFromClientX(e.clientX);
                    }}
                    onPointerMove={(e) => {
                      if (scrubbingWave) seekFromClientX(e.clientX);
                    }}
                    onPointerUp={() => setScrubbingWave(false)}
                    onPointerCancel={() => setScrubbingWave(false)}
                    onKeyDown={(e) => {
                      if (!audioSrc || audioLoadError) return;
                      if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        seekAudio(audioCurrentTime + 5);
                      } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        seekAudio(audioCurrentTime - 5);
                      } else if (e.key === 'Home') {
                        e.preventDefault();
                        seekAudio(0);
                      } else if (e.key === 'End') {
                        e.preventDefault();
                        seekAudio(effectiveDuration);
                      }
                    }}
                    className="essential-focus mb-5 flex h-12 w-full cursor-pointer select-none items-center justify-between gap-1 rounded-[18px] bg-canvas/55 px-3 py-2"
                  >
                    {bars.map((peak, idx) => {
                      const barPos = (idx + 0.5) / bars.length;
                      const isPlayed = barPos <= progressRatio;
                      return (
                        <span
                          key={idx}
                          className={`flex-1 rounded-full transition-colors duration-150 ${
                            isPlayed ? 'bg-text-primary' : 'bg-surface-subtle hover:bg-text-tertiary'
                          }`}
                          style={{ height: `${Math.max(5, Math.round(peak * 32))}px` }}
                        />
                      );
                    })}
                  </div>
                );
              })()}

              <div className="flex items-center justify-center gap-4">
                <button
                  type="button"
                  aria-label="Rewind 10 seconds"
                  onClick={() => seekAudio(audioCurrentTime - 10)}
                  disabled={!audioSrc || audioLoadError}
                  className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-subtle text-text-primary disabled:opacity-40"
                >
                  <span className="material-symbols-outlined text-[20px]">replay_10</span>
                </button>

                <button
                  type="button"
                  aria-label={audioPlaying ? 'Pause recording' : 'Play recording'}
                  onClick={togglePlayPause}
                  disabled={!audioSrc || audioLoadError}
                  className="essential-focus flex h-14 w-14 items-center justify-center rounded-full bg-text-primary text-canvas transition-transform active:scale-[0.95] disabled:opacity-40"
                >
                  <span className="material-symbols-outlined material-symbols-filled text-[28px]">
                    {audioPlaying ? 'pause' : 'play_arrow'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Forward 10 seconds"
                  onClick={() => seekAudio(audioCurrentTime + 10)}
                  disabled={!audioSrc || audioLoadError}
                  className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-subtle text-text-primary disabled:opacity-40"
                >
                  <span className="material-symbols-outlined text-[20px]">forward_10</span>
                </button>
              </div>

              {audioLoadError && (
                <p className="mt-3 text-center font-body-sm text-body-sm text-accent-red">
                  Audio stream unavailable offline or expired. Sync online to reload.
                </p>
              )}

              {card.audio.highlightTimestamps && card.audio.highlightTimestamps.length > 0 && (
                <div className="mt-5 border-t border-surface-subtle pt-4">
                  <p className="mb-2 font-section-label text-section-label uppercase text-text-secondary">
                    KEY MOMENTS
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {card.audio.highlightTimestamps.map((sec, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => seekAudio(sec)}
                        className="essential-focus inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-3 py-1 font-meta-mono text-meta-mono text-text-primary tabular-nums hover:bg-surface-container-highest"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-accent-red" />
                        {formatDurationMmSs(sec)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {safeLinkUrl && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <p className="font-section-label text-section-label uppercase text-text-secondary">
                CAPTURED LINK
              </p>
              <p className="mt-1.5 break-all font-body-sm text-body-sm text-text-primary">
                {safeLinkUrl}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={safeLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="essential-focus inline-flex h-10 items-center gap-1.5 rounded-full bg-text-primary px-4 font-label-btn text-xs text-on-primary"
                >
                  <span>Open link</span>
                  <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopy(safeLinkUrl, 'link')}
                  className="essential-focus inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-primary"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    {copiedField === 'link' ? 'check' : 'content_copy'}
                  </span>
                  <span>{copiedField === 'link' ? 'Copied' : 'Copy URL'}</span>
                </button>
              </div>
            </div>
          )}

          {!hasImage && !card.audio && !safeLinkUrl && (
            <button
              type="button"
              onClick={() => titleInputRef.current?.focus()}
              aria-label="Edit spatial note text"
              className="essential-focus flex min-h-[190px] w-full flex-col justify-between rounded-[30px] bg-surface-card p-space-lg text-left transition-colors hover:bg-surface-subtle/60"
            >
              <span className="font-meta-mono text-meta-mono tracking-widest text-text-tertiary">
                TEXT CAPTURE
              </span>
              <p className="font-display-serif text-display-serif italic text-text-secondary">
                &ldquo;{draftTitle || draftSummary || 'Spatial note'}&rdquo;
              </p>
            </button>
          )}

          {/* Metadata Footer Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] bg-surface-card px-5 py-3.5 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
            <span>CAPTURED · {formatDetailedTimestamp(card.createTime)}</span>
            <span>{getCardSourceBadge(card)}</span>
          </div>
        </div>

        {/* Right Editorial Column (7 cols) */}
        <div className="space-y-space-md lg:col-span-7">
          <div className="rounded-[30px] bg-surface-card p-space-lg sm:p-space-xl">
            <div>
              <div className="flex items-start justify-between gap-3">
                <textarea
                  ref={(el) => {
                    titleInputRef.current = el;
                    autoResizeTextarea(el);
                  }}
                  rows={1}
                  aria-label="Capture title"
                  placeholder="Untitled Capture"
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    autoResizeTextarea(e.target);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (hasTextChanges) {
                        void handleSaveEdit();
                      } else {
                        e.currentTarget.blur();
                      }
                    }
                  }}
                  className="-mx-2 w-full resize-none overflow-hidden rounded-[14px] bg-transparent px-2 py-0.5 font-display-serif text-[32px] leading-[40px] text-text-primary placeholder-text-tertiary/60 transition-colors hover:bg-surface-subtle/35 focus:bg-surface-subtle/50 focus:outline-none [field-sizing:content]"
                />

                {hasTextChanges && (
                  <div className="shrink-0 pt-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveEdit()}
                      aria-label="Save text changes"
                      title="Save changes"
                      className="essential-focus animate-essential-in flex h-8 w-8 items-center justify-center rounded-full bg-text-primary text-on-primary transition-transform hover:scale-[1.06] active:scale-[0.94] disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {saving ? 'hourglass_top' : 'check'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <textarea
                ref={(el) => autoResizeTextarea(el)}
                rows={1}
                aria-label="Capture summary"
                placeholder="Tap to add summary..."
                value={draftSummary}
                onChange={(e) => {
                  setDraftSummary(e.target.value);
                  autoResizeTextarea(e.target);
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && hasTextChanges) {
                    e.preventDefault();
                    void handleSaveEdit();
                  }
                }}
                className="-mx-2 mt-3 w-full resize-none overflow-hidden rounded-[14px] bg-transparent px-2 py-1 font-body-md text-base text-text-primary placeholder-text-tertiary/60 transition-colors hover:bg-surface-subtle/35 focus:bg-surface-subtle/50 focus:outline-none sm:text-body-md [field-sizing:content]"
              />

              <div className="mt-3 border-t border-surface-subtle pt-3">
                <textarea
                  ref={(el) => autoResizeTextarea(el)}
                  rows={2}
                  aria-label="Capture detailed notes"
                  placeholder="Tap to add notes..."
                  value={draftContent}
                  onChange={(e) => {
                    setDraftContent(e.target.value);
                    autoResizeTextarea(e.target);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && hasTextChanges) {
                      e.preventDefault();
                      void handleSaveEdit();
                    }
                  }}
                  className="-mx-2 w-full resize-none overflow-hidden whitespace-pre-wrap rounded-[14px] bg-transparent px-2 py-1 font-body-md text-base text-text-secondary placeholder-text-tertiary/60 transition-colors hover:bg-surface-subtle/35 focus:bg-surface-subtle/50 focus:outline-none sm:text-body-md [field-sizing:content]"
                />
              </div>

              {card.emotionalSummary && (
                <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-surface-subtle px-3.5 py-1.5 font-body-sm text-body-sm text-text-primary">
                  <span className="material-symbols-outlined text-[16px] text-text-secondary">
                    mood
                  </span>
                  <span>{card.emotionalSummary}</span>
                </div>
              )}

              {card.locations && card.locations.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-space-sm">
                  {card.locations.map((loc, idx) => {
                    const safeLocUrl = getSafeExternalUrl(loc.locationUrl);
                    return safeLocUrl ? (
                      <a
                        key={idx}
                        href={safeLocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="essential-focus inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-3.5 py-1.5 font-meta-mono text-meta-mono text-text-primary transition-colors hover:bg-text-primary hover:text-on-primary"
                      >
                        <span className="material-symbols-outlined text-[15px]">location_on</span>
                        <span>{loc.locationName}</span>
                        <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                      </a>
                    ) : (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-3.5 py-1.5 font-meta-mono text-meta-mono text-text-primary"
                      >
                        <span className="material-symbols-outlined text-[15px]">location_on</span>
                        <span>{loc.locationName}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="mt-5">
                {editingTags ? (
                  <input
                    type="text"
                    autoFocus
                    spellCheck={false}
                    aria-label="Edit tags"
                    placeholder="travel, design, coffee"
                    value={draftTags}
                    onChange={(e) => setDraftTags(e.target.value)}
                    onBlur={() => {
                      if (normalizedDraftTags === normalizedCardTags) {
                        setEditingTags(false);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (hasTextChanges) {
                          void handleSaveEdit();
                        } else {
                          setEditingTags(false);
                        }
                      } else if (e.key === 'Escape') {
                        setDraftTags((card.tags || []).join(', '));
                        setEditingTags(false);
                      }
                    }}
                    className="essential-focus h-9 w-full rounded-full bg-surface-subtle px-4 font-meta-mono text-meta-mono text-text-primary placeholder-text-tertiary"
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-space-sm">
                    {card.tags &&
                      card.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setEditingTags(true)}
                          className="essential-focus rounded-full bg-surface-subtle px-3 py-1 font-meta-mono text-meta-mono text-text-secondary transition-colors hover:text-text-primary"
                        >
                          #{tag}
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={() => setEditingTags(true)}
                      className="essential-focus rounded-full bg-surface-subtle/60 px-3 py-1 font-meta-mono text-meta-mono text-text-tertiary transition-colors hover:bg-surface-subtle hover:text-text-primary"
                    >
                      + Tag
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {card.keyTopics && card.keyTopics.length > 0 && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <h2 className="mb-3 font-section-label text-section-label uppercase text-text-secondary">
                CHAPTERS & KEY TOPICS
              </h2>
              <div className="space-y-3">
                {card.keyTopics.map((kt, idx) => {
                  const seekSec = parseTimestampToSeconds(kt.timestampReference);
                  return (
                    <div key={idx} className="rounded-[20px] bg-surface-subtle p-space-md">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-body-md text-body-md font-medium text-text-primary">
                          {kt.title}
                        </h3>
                        {kt.timestampReference &&
                          (seekSec !== null && audioSrc && !audioLoadError ? (
                            <button
                              type="button"
                              onClick={() => seekAudio(seekSec)}
                              className="essential-focus inline-flex items-center gap-1.5 rounded-full bg-canvas/70 px-3 py-1 font-meta-mono text-badge-mono text-text-primary tabular-nums transition-colors hover:bg-text-primary hover:text-on-primary"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-accent-red" />
                              <span>{kt.timestampReference}</span>
                            </button>
                          ) : (
                            <span className="rounded-full bg-canvas/70 px-3 py-1 font-meta-mono text-badge-mono text-text-secondary tabular-nums">
                              {kt.timestampReference}
                            </span>
                          ))}
                      </div>
                      {kt.detailedSummary && (
                        <p className="mt-2 font-body-sm text-body-sm text-text-secondary">
                          {kt.detailedSummary}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {card.mainTopics && card.mainTopics.length > 0 && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <h2 className="mb-3 font-section-label text-section-label uppercase text-text-secondary">
                MAIN THEMES
              </h2>
              <div className="grid grid-cols-1 gap-space-sm sm:grid-cols-2">
                {card.mainTopics.map((topic, idx) => (
                  <div key={idx} className="rounded-[20px] bg-surface-subtle p-space-md">
                    <p className="font-body-md text-body-md font-medium text-text-primary">
                      {topic.title}
                    </p>
                    <p className="mt-1 font-body-sm text-body-sm text-text-secondary">
                      {topic.content}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {card.bulletPoints && card.bulletPoints.length > 0 && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <h2 className="mb-3 font-section-label text-section-label uppercase text-text-secondary">
                {card.bulletPointsTitle || 'KEY TAKEAWAYS'}
              </h2>
              <ul className="space-y-2.5 font-body-md text-body-md text-text-primary">
                {card.bulletPoints.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-text-secondary" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {card.freeformInsights && card.freeformInsights.length > 0 && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <h2 className="mb-3 font-section-label text-section-label uppercase text-text-secondary">
                AI INSIGHTS & NEXT ACTIONS
              </h2>
              <div className="space-y-4">
                {card.freeformInsights.map((insight, idx) => (
                  <div key={idx} className="rounded-[20px] bg-surface-subtle p-space-md">
                    {insight.title && (
                      <h3 className="font-body-md text-body-md font-medium text-text-primary">
                        {insight.title}
                      </h3>
                    )}
                    {insight.content && (
                      <p className="mt-1 font-body-sm text-body-sm text-text-secondary">
                        {insight.content}
                      </p>
                    )}
                    {insight.nextActions && insight.nextActions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {insight.nextActions.map((act, aIdx) => (
                          <button
                            key={aIdx}
                            type="button"
                            disabled={reanalyzing}
                            onClick={() => void handleReanalyze(act.prompt)}
                            title={act.prompt}
                            className="essential-focus inline-flex items-center gap-1.5 rounded-full bg-canvas/80 px-3.5 py-1.5 font-label-btn text-xs text-text-primary transition-colors hover:bg-text-primary hover:text-on-primary disabled:opacity-45"
                          >
                            <span className="material-symbols-outlined text-[14px]">bolt</span>
                            <span>{act.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {card.infoExtract && card.infoExtract.length > 0 && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <h2 className="mb-4 font-section-label text-section-label uppercase text-text-secondary">
                EXTRACTED DETAILS
              </h2>
              <div className="grid grid-cols-1 gap-space-md sm:grid-cols-2">
                {card.infoExtract.map((item, idx) => (
                  <div key={idx} className="rounded-[18px] bg-surface-subtle p-space-md">
                    <p className="font-section-label text-section-label uppercase text-text-secondary">
                      {item.title}
                    </p>
                    <p className="mt-1 font-body-lg text-body-lg text-text-primary tabular-nums">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(card.audio?.transcript || (card.speakers && card.speakers.length > 0)) && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-section-label text-section-label uppercase text-text-secondary">
                  TRANSCRIPT
                </h2>
                {card.audio?.transcript && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(card.audio?.transcript || '', 'transcript')}
                    className="essential-focus inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-3 py-1 font-label-btn text-xs text-text-primary"
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      {copiedField === 'transcript' ? 'check' : 'content_copy'}
                    </span>
                    <span>{copiedField === 'transcript' ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>

              {card.speakers && card.speakers.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-2">
                  {card.speakers.map((sp, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-3 py-1 font-meta-mono text-meta-mono text-text-primary"
                    >
                      <span className="material-symbols-outlined text-[14px] text-text-secondary">
                        record_voice_over
                      </span>
                      <span>
                        {sp.speakerId}
                        {sp.description ? ` · ${sp.description}` : ''}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {card.audio?.transcript && (
                <p className="whitespace-pre-wrap font-body-md text-body-md text-text-primary">
                  {card.audio.transcript}
                </p>
              )}
            </div>
          )}

          {/* Tasks & Reminders */}
          <div className="rounded-[28px] bg-surface-card p-space-lg">
            <h2 className="mb-4 font-section-label text-section-label uppercase text-text-secondary">
              TASKS & REMINDERS
            </h2>

            {card.events && card.events.length > 0 && (
              <ul className="mb-4 space-y-3">
                {card.events.map((ev) => (
                  <li key={ev.eventId} className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => void toggleTodo(card.cardId, ev.eventId)}
                      aria-label={`${ev.check === 1 ? 'Reopen' : 'Complete'} ${ev.title}`}
                      className={`essential-focus mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] ${
                        ev.check === 1
                          ? 'border-text-primary bg-text-primary text-canvas'
                          : 'border-text-tertiary'
                      }`}
                    >
                      {ev.check === 1 && (
                        <span className="material-symbols-outlined text-[13px]">check</span>
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`font-body-md text-body-md ${
                          ev.check === 1 ? 'text-text-tertiary line-through' : 'text-text-primary'
                        }`}
                      >
                        {ev.title}
                      </p>
                      {ev.time && (
                        <p className="mt-0.5 font-meta-mono text-[11px] text-text-secondary tabular-nums">
                          {formatDetailedTimestamp(ev.time)}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddTask} className="flex items-center gap-space-sm">
              <label htmlFor="detail-new-task" className="sr-only">
                Add task to capture
              </label>
              <input
                id="detail-new-task"
                type="text"
                placeholder="Add action item or reminder..."
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                className="essential-focus h-11 flex-1 rounded-full bg-surface-subtle px-5 font-body-md text-body-md text-text-primary placeholder-text-tertiary"
              />
              <button
                type="submit"
                disabled={!newTaskText.trim()}
                aria-label="Add task"
                className="essential-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-text-primary text-canvas disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
              </button>
            </form>
          </div>

          {/* Collections Box */}
          <div className="rounded-[28px] bg-surface-card p-space-lg">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-section-label text-section-label uppercase text-text-secondary">
                COLLECTIONS
              </h2>
              <button
                type="button"
                onClick={() => onOpenAddToCollection(card.cardId)}
                className="essential-focus inline-flex items-center gap-1 rounded-full bg-surface-subtle px-3.5 py-1.5 font-label-btn text-xs text-text-primary hover:bg-text-primary hover:text-on-primary"
              >
                <span className="material-symbols-outlined text-[14px]">add</span>
                <span>Add to collection</span>
              </button>
            </div>

            {cardCollections.length === 0 ? (
              <p className="font-body-sm text-body-sm text-text-tertiary">
                Not organized into any collection yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-space-sm">
                {cardCollections.map((col) => (
                  <button
                    key={col.collectionId}
                    type="button"
                    onClick={() => onOpenCollection(col.collectionId)}
                    className="essential-focus rounded-full bg-surface-subtle px-4 py-1.5 font-label-btn text-xs text-text-primary hover:bg-text-primary hover:text-on-primary"
                  >
                    {col.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="px-2 text-center font-body-sm text-xs text-text-tertiary">
            AI-generated summaries and extracted facts from Essential Space may contain
            inaccuracies.
          </p>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxOpen && resolvedImageSrc && (
        <div
          className="fixed inset-0 z-[80] flex flex-col bg-canvas"
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen image viewer"
        >
          <div className="flex items-center justify-between px-6 py-4">
            <span className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
              ZOOM {Math.round(zoom * 100)}%
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.35))}
                className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-card text-text-primary"
              >
                <span className="material-symbols-outlined text-[18px]">zoom_out</span>
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(4, z + 0.35))}
                className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-card text-text-primary"
              >
                <span className="material-symbols-outlined text-[18px]">zoom_in</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="essential-focus h-9 rounded-full bg-surface-card px-3.5 font-label-btn text-xs text-text-primary"
              >
                Reset
              </button>
              <button
                type="button"
                aria-label="Close fullscreen image"
                onClick={() => setLightboxOpen(false)}
                className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-text-primary"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          </div>

          <div
            className="flex flex-1 cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing"
            onWheel={(e) => {
              e.preventDefault();
              setZoom((z) => Math.max(0.5, Math.min(4, z + (e.deltaY < 0 ? 0.2 : -0.2))));
            }}
            onMouseDown={(e) => {
              setDragging(true);
              dragOrigin.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
            }}
            onMouseMove={(e) => {
              if (!dragging) return;
              setPan({
                x: e.clientX - dragOrigin.current.x,
                y: e.clientY - dragOrigin.current.y,
              });
            }}
            onMouseUp={() => setDragging(false)}
            onMouseLeave={() => setDragging(false)}
          >
            <img
              src={resolvedImageSrc}
              alt={card.title || 'Capture zoom preview'}
              draggable={false}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transition: dragging ? 'none' : 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              className="max-h-[85vh] max-w-[92vw] select-none object-contain"
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmTrash}
        title="Move capture to Trash?"
        description="You can restore this capture from Trash before it expires."
        confirmLabel="Move to Trash"
        destructive
        onCancel={() => setConfirmTrash(false)}
        onConfirm={async () => {
          await trashCards([card.cardId]);
          setConfirmTrash(false);
          onBack();
        }}
      />

      <ConfirmDialog
        open={confirmPermanentDelete}
        title="Permanently delete capture?"
        description="This permanently erases the capture from Nothing Cloud and local cache. This cannot be undone."
        confirmLabel="Delete forever"
        destructive
        onCancel={() => setConfirmPermanentDelete(false)}
        onConfirm={async () => {
          await hardDeleteCards([card.cardId]);
          setConfirmPermanentDelete(false);
          onBack();
        }}
      />
    </section>
  );
}
