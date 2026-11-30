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

  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftTags, setDraftTags] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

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
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioLoadError, setAudioLoadError] = useState(false);

  useEffect(() => {
    if (!card) return;
    setDraftTitle(card.title || '');
    setDraftSummary(card.summary || '');
    setDraftContent(card.content || '');
    setDraftTags((card.tags || []).join(', '));
    setEditing(false);
    setSaveFeedback(null);
  }, [card?.cardId]);

  useEffect(() => {
    if (!card?.audio) {
      setAudioSrc(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setAudioDuration(card.audio.duration || 0);
    setAudioCurrentTime(0);
    setAudioPlaying(false);
    setAudioLoadError(false);

    async function loadAudio() {
      const cached = await getCachedMediaBlob(`${card!.cardId}:audio`);
      if (cached?.blob && !cancelled) {
        objectUrl = URL.createObjectURL(cached.blob);
        setAudioSrc(objectUrl);
        return;
      }

      if (card!.audio?.audioUri && isSafeHttpUrl(card!.audio.audioUri) && !cancelled) {
        setAudioSrc(card!.audio.audioUri);
      }
    }

    void loadAudio();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [card?.cardId, card?.audio?.audioUri, card?.audio?.duration]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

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

  const handleSaveEdit = async (e?: React.FormEvent) => {
    e?.preventDefault();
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
    if (res.conflict) {
      setSaveFeedback('Remote edits on your phone conflict with these changes.');
    } else if (!res.success) {
      setSaveFeedback('Saved locally in queue — will sync automatically.');
      setEditing(false);
    } else {
      setSaveFeedback('Synced cleanly.');
      setEditing(false);
      window.setTimeout(() => setSaveFeedback(null), 2400);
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
          await cacheMediaBlob({
            key: `${card.cardId}:audio`,
            cardId: card.cardId,
            kind: 'audio',
            blob,
            mimeType: blob.type || 'audio/wav',
            remoteUrl: freshUrl,
            updatedAt: Date.now(),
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

          <button
            type="button"
            onClick={() => onOpenAddToCollection(card.cardId)}
            className="essential-focus flex h-9 items-center gap-1.5 rounded-full bg-surface-card px-4 font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle"
          >
            <span className="material-symbols-outlined text-[16px]">folder</span>
            <span>Collections</span>
          </button>

          <button
            type="button"
            onClick={() => setEditing((prev) => !prev)}
            className={`essential-focus flex h-9 items-center gap-1.5 rounded-full px-4 font-label-btn text-xs transition-colors ${
              editing
                ? 'bg-text-primary text-on-primary'
                : 'bg-surface-card text-text-primary hover:bg-surface-subtle'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">
              {editing ? 'close' : 'edit'}
            </span>
            <span>{editing ? 'Cancel edit' : 'Edit'}</span>
          </button>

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

              <input
                type="range"
                aria-label="Seek voice recording position"
                min={0}
                max={Math.max(audioDuration, 1)}
                step={0.1}
                value={audioCurrentTime}
                onChange={(e) => seekAudio(Number(e.target.value))}
                className="mb-5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-surface-subtle accent-text-primary"
              />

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
            <div className="flex min-h-[190px] flex-col justify-between rounded-[30px] bg-surface-card p-space-lg">
              <span className="font-meta-mono text-meta-mono tracking-widest text-text-tertiary">
                TEXT CAPTURE
              </span>
              <p className="font-display-serif text-display-serif italic text-text-secondary">
                &ldquo;{card.title || card.summary || 'Spatial note'}&rdquo;
              </p>
            </div>
          )}

          {/* Metadata Footer Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] bg-surface-card px-5 py-3.5 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
            <span>CAPTURED · {formatDetailedTimestamp(card.createTime)}</span>
            <span>SOURCE · {getCardSourceBadge(card)}</span>
          </div>
        </div>

        {/* Right Editorial Column (7 cols) */}
        <div className="space-y-space-md lg:col-span-7">
          <div className="rounded-[30px] bg-surface-card p-space-lg sm:p-space-xl">
            {editing ? (
              <form onSubmit={handleSaveEdit} className="space-y-space-md">
                <div>
                  <label
                    htmlFor="detail-title-edit"
                    className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
                  >
                    Title
                  </label>
                  <input
                    id="detail-title-edit"
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="essential-focus h-[52px] w-full rounded-full bg-surface-subtle px-6 font-display-serif text-display-serif text-text-primary"
                  />
                </div>

                <div>
                  <label
                    htmlFor="detail-summary-edit"
                    className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
                  >
                    Summary
                  </label>
                  <textarea
                    id="detail-summary-edit"
                    rows={3}
                    value={draftSummary}
                    onChange={(e) => setDraftSummary(e.target.value)}
                    className="essential-focus w-full rounded-[24px] bg-surface-subtle p-space-md font-body-md text-body-md text-text-primary"
                  />
                </div>

                <div>
                  <label
                    htmlFor="detail-content-edit"
                    className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
                  >
                    Detailed Notes
                  </label>
                  <textarea
                    id="detail-content-edit"
                    rows={5}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    className="essential-focus w-full rounded-[24px] bg-surface-subtle p-space-md font-body-md text-body-md text-text-primary"
                  />
                </div>

                <div>
                  <label
                    htmlFor="detail-tags-edit"
                    className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
                  >
                    Tags (comma-separated)
                  </label>
                  <input
                    id="detail-tags-edit"
                    type="text"
                    spellCheck={false}
                    placeholder="travel, design, coffee"
                    value={draftTags}
                    onChange={(e) => setDraftTags(e.target.value)}
                    className="essential-focus h-[52px] w-full rounded-full bg-surface-subtle px-6 font-body-md text-body-md text-text-primary"
                  />
                </div>

                <div className="flex justify-end gap-space-sm pt-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="essential-focus h-11 rounded-full bg-surface-subtle px-5 font-label-btn text-label-btn text-text-secondary"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="essential-focus h-11 rounded-full bg-text-primary px-6 font-label-btn text-label-btn text-on-primary active:scale-[0.98]"
                  >
                    {saving ? 'Syncing...' : 'Save & Sync'}
                  </button>
                </div>
              </form>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-4">
                  <h1 className="font-display-serif text-[32px] leading-[40px] text-text-primary">
                    {card.title || 'Untitled Capture'}
                  </h1>
                  <button
                    type="button"
                    aria-label="Copy capture text"
                    onClick={() =>
                      void handleCopy(
                        [card.title, card.summary, card.content].filter(Boolean).join('\n\n'),
                        'body'
                      )
                    }
                    className="essential-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:text-text-primary"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      {copiedField === 'body' ? 'check' : 'content_copy'}
                    </span>
                  </button>
                </div>

                {card.summary && (
                  <p className="mt-4 font-body-md text-body-md text-text-primary">
                    {card.summary}
                  </p>
                )}

                {card.content && card.content !== card.summary && (
                  <div className="mt-4 whitespace-pre-wrap border-t border-surface-subtle pt-4 font-body-md text-body-md text-text-secondary">
                    {card.content}
                  </div>
                )}

                {card.tags && card.tags.length > 0 && (
                  <div className="mt-5 flex flex-wrap gap-space-sm">
                    {card.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-surface-subtle px-3 py-1 font-meta-mono text-meta-mono text-text-secondary"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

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

          {card.audio?.transcript && (
            <div className="rounded-[28px] bg-surface-card p-space-lg">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-section-label text-section-label uppercase text-text-secondary">
                  TRANSCRIPT
                </h2>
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
              </div>
              <p className="whitespace-pre-wrap font-body-md text-body-md text-text-primary">
                {card.audio.transcript}
              </p>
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
