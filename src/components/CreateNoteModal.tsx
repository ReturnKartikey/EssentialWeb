'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { SelectMenu } from '@/components/SelectMenu';
import { convertToWebP } from '@/lib/image-optimizer';
import { analyzeAudioBlob } from '@/lib/audio-analysis';
import { formatDurationMmSs } from '@/lib/formatters';
import { extractImageFromDataTransfer } from '@/lib/clipboard';
import { useScrollLock } from '@/lib/useScrollLock';
import type { CardType } from '@/types';

interface CreateNoteModalProps {
  open: boolean;
  defaultCollectionId?: string;
  onClose: () => void;
}

type CaptureTab = 'TEXT' | 'IMAGE' | 'AUDIO' | 'LINK';

export function CreateNoteModal({
  open,
  defaultCollectionId = '',
  onClose,
}: CreateNoteModalProps) {
  const { collections, createCard } = useSync();

  const [tab, setTab] = useState<CaptureTab>('TEXT');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkPreview, setLinkPreview] = useState<{
    title?: string;
    description?: string;
    domain?: string;
    siteName?: string;
    favicon?: string;
    preview?: string;
  } | null>(null);
  const [fetchingPreview, setFetchingPreview] = useState(false);

  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);

  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioPeaks, setAudioPeaks] = useState<number[] | undefined>(undefined);
  const [recording, setRecording] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewCurrentTime, setPreviewCurrentTime] = useState(0);
  const [previewMuted, setPreviewMuted] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);

  const [selectedColId, setSelectedColId] = useState(defaultCollectionId);
  const [tagsInput, setTagsInput] = useState('');
  const [runAi, setRunAi] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(false);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setTab('TEXT');
    setTitle('');
    setContent('');
    setLinkUrl('');
    setLinkPreview(null);
    setImageBlob(null);
    setImageDataUrl(null);
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setAudioDuration(0);
    setAudioPeaks(undefined);
    setRecording(false);
    setPreviewPlaying(false);
    setPreviewCurrentTime(0);
    setPreviewMuted(false);
    setSelectedColId(defaultCollectionId);
    setTagsInput('');
    setRunAi(true);
    setError(null);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useScrollLock(open);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  const processSelectedImage = async (file: Blob) => {
    try {
      const { blob } = await convertToWebP(file, 1920, 0.85);
      setImageBlob(blob);
      const reader = new FileReader();
      reader.onload = () => setImageDataUrl(String(reader.result));
      reader.readAsDataURL(blob);
    } catch {
      setError('Could not process selected image file.');
    }
  };

  useEffect(() => {
    if (!open) return;
    const handlePaste = async (e: ClipboardEvent) => {
      const file = extractImageFromDataTransfer(e.clipboardData);
      if (file) {
        e.preventDefault();
        setTab('IMAGE');
        await processSelectedImage(file);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, open, submitting]);

  const handleFetchLinkPreview = async () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) return;
    setFetchingPreview(true);
    setError(null);
    try {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      setLinkUrl(normalized);
      const res = await fetch(`/api/link-preview?url=${encodeURIComponent(normalized)}`, {
        credentials: 'same-origin',
      });
      if (res.ok) {
        const meta = await res.json();
        setLinkPreview({
          title: meta.title,
          description: meta.description,
          domain: meta.siteName,
          siteName: meta.siteName,
          preview: meta.image,
        });
        if (!title && meta.title) setTitle(meta.title);
      }
    } catch {
      // ignore preview error
    } finally {
      setFetchingPreview(false);
    }
  };

  const prepareAudioBlob = async (blob: Blob, fallbackSeconds = 0) => {
    const nextUrl = URL.createObjectURL(blob);
    setPreviewPlaying(false);
    setPreviewCurrentTime(0);
    setAudioBlob(blob);
    setAudioPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    if (fallbackSeconds > 0) {
      setAudioDuration(fallbackSeconds);
    }

    const analyzed = await analyzeAudioBlob(blob, 24);
    if (analyzed.duration > 0) {
      setAudioDuration(analyzed.duration);
    } else if (fallbackSeconds > 0) {
      setAudioDuration(fallbackSeconds);
    }
    setAudioPeaks(analyzed.peaks);
  };

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/ogg' });
        const dur = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        void prepareAudioBlob(blob, dur);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone permission denied or unavailable on this browser.');
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  };

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    if (tab === 'TEXT' && !title.trim() && !content.trim()) {
      setError('Enter a note title or body.');
      return;
    }
    if (tab === 'IMAGE' && !imageBlob) {
      setError('Attach or paste an image first.');
      return;
    }
    if (tab === 'AUDIO' && !audioBlob) {
      setError('Record or upload a voice clip first.');
      return;
    }
    if (tab === 'LINK' && !linkUrl.trim()) {
      setError('Enter a valid http:// or https:// link.');
      return;
    }

    setSubmitting(true);
    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      const initialTitle = title.trim();
      const initialSummary = content.trim() || linkPreview?.description || '';
      const cardType: CardType = tab;

      // Persist immediately to Dexie & close composer without awaiting GCS/AI network latency
      await createCard({
        type: cardType,
        title:
          initialTitle ||
          (tab === 'AUDIO'
            ? 'Voice Recording'
            : tab === 'IMAGE'
              ? 'Image Capture'
              : tab === 'LINK'
                ? linkPreview?.title || linkUrl.trim()
                : 'Quick Note'),
        content: content.trim() || linkPreview?.description || initialTitle,
        summary: initialSummary || linkPreview?.description,
        imageUrl: linkPreview?.preview,
        cachedImageUrl: imageDataUrl || undefined,
        imageBlob: imageBlob || undefined,
        imageMimeType: 'image/webp',
        audioBlob: audioBlob || undefined,
        audioMimeType: audioBlob?.type.includes('mp4')
          ? 'audio/mp4'
          : audioBlob?.type.includes('wav')
            ? 'audio/wav'
            : 'audio/ogg',
        audioDuration,
        audioPeaks,
        collectionIds: selectedColId ? [selectedColId] : undefined,
        tags: parsedTags,
        linkUrl: tab === 'LINK' ? linkUrl.trim() : undefined,
        linkMeta: linkPreview || undefined,
        captureFrom:
          tab === 'AUDIO'
            ? 'recording'
            : tab === 'IMAGE'
              ? 'screenshot'
              : tab === 'LINK'
                ? 'share_sheet'
                : 'web.essential.space',
        runAiOnSync: runAi,
      });

      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save capture.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-canvas/90 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-capture-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="animate-essential-in w-full max-w-[620px] rounded-[28px] bg-surface-card p-4 sm:p-space-xl">
        <div className="mb-5 flex items-center justify-between gap-2">
          <h2
            id="create-capture-title"
            className="font-headline-lg text-xl text-text-primary sm:text-2xl"
          >
            Add to Essential Space
          </h2>

          <button
            type="button"
            aria-label="Close capture modal"
            onClick={onClose}
            className="essential-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:text-text-primary"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Capture type"
          className="relative mb-5 grid grid-cols-4 rounded-full bg-canvas p-1"
        >
          <span
            aria-hidden="true"
            style={{
              transform: `translate3d(${(['TEXT', 'IMAGE', 'AUDIO', 'LINK'].indexOf(tab)) * 100}%, 0, 0)`,
            }}
            className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(25%-2px)] rounded-full bg-surface-subtle transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          />
          {(
            [
              ['TEXT', 'Note', 'notes'],
              ['IMAGE', 'Image', 'image'],
              ['AUDIO', 'Voice', 'mic'],
              ['LINK', 'Link', 'link'],
            ] as const
          ).map(([key, label, icon]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`essential-focus relative z-10 flex h-9 items-center justify-center gap-1 rounded-full font-label-btn text-[11px] transition-colors duration-200 active:scale-[0.97] sm:gap-1.5 sm:text-xs ${
                tab === key
                  ? 'text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-[16px] bg-error-container px-4 py-2.5 font-body-sm text-body-sm text-on-error-container"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-space-md">
          {tab === 'LINK' && (
            <div>
              <label
                htmlFor="capture-link-input"
                className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
              >
                URL
              </label>
              <div className="flex gap-2">
                <input
                  id="capture-link-input"
                  type="url"
                  spellCheck={false}
                  placeholder="https://nothing.tech"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  className="essential-focus h-[48px] min-w-0 flex-1 rounded-full bg-surface-subtle px-4 font-body-md text-base text-text-primary placeholder-text-tertiary sm:px-5 sm:text-body-md"
                />
                <button
                  type="button"
                  disabled={fetchingPreview || !linkUrl.trim()}
                  onClick={() => void handleFetchLinkPreview()}
                  className="essential-focus h-[48px] shrink-0 rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-primary disabled:opacity-45 sm:px-5"
                >
                  {fetchingPreview ? 'Loading...' : 'Preview'}
                </button>
              </div>
              {linkPreview?.title && (
                <div className="mt-2.5 rounded-[18px] bg-surface-container-low p-3 font-body-sm text-body-sm">
                  <p className="font-medium text-text-primary">{linkPreview.title}</p>
                  {linkPreview.description && (
                    <p className="mt-1 line-clamp-2 text-text-secondary">
                      {linkPreview.description}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'IMAGE' && (
            <div>
              <label
                htmlFor="capture-image-file"
                className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
              >
                Screenshot or Photo (browse or Ctrl+V to paste)
              </label>
              {imageDataUrl ? (
                <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-[20px]">
                  <img
                    src={imageDataUrl}
                    alt="Selected capture"
                    className="block max-h-64 w-auto max-w-full object-contain"
                  />
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => {
                      setImageBlob(null);
                      setImageDataUrl(null);
                    }}
                    className="essential-focus absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-surface-card/85 text-text-primary transition-colors hover:bg-surface-subtle"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="capture-image-file"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = extractImageFromDataTransfer(e.dataTransfer);
                    if (file) void processSelectedImage(file);
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-[20px] bg-surface-subtle px-4 py-8 text-center transition-colors hover:bg-surface-container-highest"
                >
                  <span className="material-symbols-outlined mb-2 text-[28px] text-text-secondary">
                    add_photo_alternate
                  </span>
                  <span className="font-body-sm text-body-sm text-text-primary">
                    Drop image, choose file, or press Ctrl+V
                  </span>
                  <input
                    id="capture-image-file"
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void processSelectedImage(f);
                    }}
                  />
                </label>
              )}
            </div>
          )}

          {tab === 'AUDIO' && (
            <div className="rounded-[20px] bg-surface-subtle p-space-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={recording ? stopRecording : () => void startRecording()}
                  className={`essential-focus inline-flex h-10 items-center gap-2 rounded-full px-5 font-label-btn text-xs ${
                    recording ? 'bg-accent-red text-text-primary' : 'bg-text-primary text-canvas'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {recording ? 'stop' : 'mic'}
                  </span>
                  <span>{recording ? 'Stop recording' : 'Record voice memo'}</span>
                </button>

                <label className="essential-focus cursor-pointer rounded-full bg-surface-card px-4 py-2 font-label-btn text-xs text-text-primary">
                  Upload audio
                  <input
                    type="file"
                    accept="audio/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        void prepareAudioBlob(f, 0);
                      }
                    }}
                  />
                </label>
              </div>

              {audioPreviewUrl && (
                <div className="mt-4 space-y-3">
                  {audioPeaks && audioPeaks.length > 0 && (
                    <div className="flex items-center justify-between gap-3 rounded-[16px] bg-canvas/55 px-3.5 py-2.5">
                      <div className="flex h-6 flex-1 items-center gap-[3px]" aria-hidden="true">
                        {audioPeaks.map((peak, i) => (
                          <span
                            key={i}
                            className="flex-1 rounded-full bg-text-primary/80"
                            style={{ height: `${Math.max(4, Math.round(peak * 22))}px` }}
                          />
                        ))}
                      </div>
                      <span className="font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                        {formatDurationMmSs(audioDuration)}
                      </span>
                    </div>
                  )}

                  <audio
                    ref={previewAudioRef}
                    src={audioPreviewUrl}
                    muted={previewMuted}
                    onTimeUpdate={(e) => setPreviewCurrentTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      const dur = e.currentTarget.duration;
                      if (Number.isFinite(dur) && dur > 0 && !audioDuration) {
                        setAudioDuration(Number(dur.toFixed(1)));
                      }
                    }}
                    onEnded={() => {
                      setPreviewPlaying(false);
                      setPreviewCurrentTime(0);
                    }}
                    className="hidden"
                  />

                  <div className="flex h-14 items-center gap-3 rounded-full bg-surface-card px-2.5">
                    <button
                      type="button"
                      aria-label={previewPlaying ? 'Pause voice preview' : 'Play voice preview'}
                      onClick={() => {
                        const el = previewAudioRef.current;
                        if (!el) return;
                        if (el.paused) {
                          void el.play();
                          setPreviewPlaying(true);
                        } else {
                          el.pause();
                          setPreviewPlaying(false);
                        }
                      }}
                      className="essential-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-text-primary text-canvas transition-transform duration-150 active:scale-[0.95]"
                    >
                      <span className="material-symbols-outlined material-symbols-filled text-[20px]">
                        {previewPlaying ? 'pause' : 'play_arrow'}
                      </span>
                    </button>

                    <span className="shrink-0 font-meta-mono text-xs text-text-secondary tabular-nums">
                      {formatDurationMmSs(previewCurrentTime)} / {formatDurationMmSs(audioDuration)}
                    </span>

                    <div className="relative flex flex-1 items-center">
                      <div className="h-1 w-full overflow-hidden rounded-full bg-surface-subtle">
                        <div
                          className="h-full w-full origin-left rounded-full bg-text-primary transition-transform duration-100"
                          style={{
                            transform: `scaleX(${Math.min(
                              1,
                              audioDuration > 0 ? previewCurrentTime / audioDuration : 0
                            )})`,
                          }}
                        />
                      </div>
                      <input
                        type="range"
                        aria-label="Seek voice memo preview"
                        min={0}
                        max={Math.max(audioDuration, 0.1)}
                        step={0.1}
                        value={previewCurrentTime}
                        onChange={(e) => {
                          const t = Number(e.target.value);
                          setPreviewCurrentTime(t);
                          if (previewAudioRef.current) {
                            previewAudioRef.current.currentTime = t;
                          }
                        }}
                        className="absolute inset-0 h-6 w-full cursor-pointer opacity-0"
                      />
                    </div>

                    <button
                      type="button"
                      aria-label={previewMuted ? 'Unmute voice preview' : 'Mute voice preview'}
                      onClick={() => setPreviewMuted((m) => !m)}
                      className="essential-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text-primary"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {previewMuted ? 'volume_off' : 'volume_up'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Optional Context Photo combined with Voice Memo (Essential Key pattern) */}
              <div className="mt-4 border-t border-surface-card pt-3">
                {imageDataUrl ? (
                  <div className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-card p-2">
                    <div className="flex items-center gap-3">
                      <img
                        src={imageDataUrl}
                        alt="Voice context photo"
                        className="h-12 w-12 rounded-[10px] object-cover"
                      />
                      <span className="font-body-sm text-body-sm text-text-primary">
                        Context photo attached
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setImageBlob(null);
                        setImageDataUrl(null);
                      }}
                      className="essential-focus rounded-full bg-surface-subtle px-3 py-1 font-label-btn text-xs text-text-secondary hover:text-text-primary"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="essential-focus inline-flex cursor-pointer items-center gap-2 rounded-full bg-surface-card px-3.5 py-1.5 font-label-btn text-xs text-text-secondary transition-colors hover:text-text-primary">
                    <span className="material-symbols-outlined text-[16px]">
                      add_photo_alternate
                    </span>
                    <span>Attach context photo (optional)</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void processSelectedImage(f);
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="capture-title-input"
              className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
            >
              Title
            </label>
            <input
              id="capture-title-input"
              type="text"
              placeholder="Headline or short title..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="essential-focus h-[48px] w-full rounded-full bg-surface-subtle px-5 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
            />
          </div>

          <div>
            <label
              htmlFor="capture-content-input"
              className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
            >
              Notes / Details
            </label>
            <textarea
              id="capture-content-input"
              rows={4}
              placeholder="Write ideas, quotes, or extra context..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="essential-focus w-full rounded-[24px] bg-surface-subtle p-space-md font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="capture-col-select"
                className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
              >
                Collection
              </label>
              <SelectMenu
                id="capture-col-select"
                ariaLabel="Collection"
                value={selectedColId}
                onChange={setSelectedColId}
                variant="subtle"
                size="lg"
                fullWidth
                options={[
                  { value: '', label: 'No collection' },
                  ...collections.map((c) => ({
                    value: c.collectionId,
                    label: c.name,
                  })),
                ]}
              />
            </div>

            <div>
              <label
                htmlFor="capture-tags-input"
                className="mb-1.5 block font-section-label text-section-label uppercase text-text-secondary"
              >
                Tags
              </label>
              <input
                id="capture-tags-input"
                type="text"
                spellCheck={false}
                placeholder="design, goa, idea"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                className="essential-focus h-11 w-full rounded-full bg-surface-subtle px-5 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-subtle pt-4">
            <label className="flex cursor-pointer items-center gap-2.5 font-body-sm text-body-sm text-text-secondary">
              <input
                type="checkbox"
                checked={runAi}
                onChange={(e) => setRunAi(e.target.checked)}
                className="h-4 w-4 accent-text-primary"
              />
              <span>Analyze &amp; summarize with AI</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="essential-focus h-12 rounded-full bg-text-primary px-6 font-label-btn text-label-btn text-on-primary active:scale-[0.98] disabled:opacity-45"
            >
              {submitting ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
