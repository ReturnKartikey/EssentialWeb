'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { convertToWebP } from '@/lib/image-optimizer';
import { uploadMediaToGcs } from '@/lib/firebase-upload';
import { requestAudioAiAnalysis, requestNothingAiAnalysis } from '@/lib/nothing-cards';
import { getSavedAiLanguage } from '@/lib/languages';
import { extractImageFromDataTransfer } from '@/lib/clipboard';
import { generateUuid } from '@/lib/uuid';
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
  const { user, collections, isOnline, createCard } = useSync();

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
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);

  const [selectedColId, setSelectedColId] = useState(defaultCollectionId);
  const [tagsInput, setTagsInput] = useState('');
  const [runAi, setRunAi] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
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
    setRecording(false);
    setSelectedColId(defaultCollectionId);
    setTagsInput('');
    setRunAi(true);
    setError(null);
  }, [defaultCollectionId, open]);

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
        setAudioBlob(blob);
        setAudioDuration(dur);
        setAudioPreviewUrl(URL.createObjectURL(blob));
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

      let finalTitle = title.trim();
      let finalSummary = content.trim() || linkPreview?.description || '';
      let bulletPoints: string[] | undefined;
      let bulletPointsTitle: string | undefined;
      let infoExtract: Array<{ title: string; value: string }> | undefined;
      let aiTags = parsedTags;
      let transcript: string | undefined;
      let generatedEvents: any[] | undefined;
      let imageGcsKey: string | undefined;
      let audioGcsKey: string | undefined;
      let uploadedImageUrl: string | undefined;

      const cardId = generateUuid();
      const canCallCloud = Boolean(user && !user.isDemo && isOnline);

      if (canCallCloud && user) {
        if (imageBlob) {
          const upImg = await uploadMediaToGcs({
            nothingToken: 'SESSION_COOKIE',
            userId: user.uuid,
            fileBlob: imageBlob,
            contentType: 'image/webp',
            type: 'image',
            cardId,
          });
          imageGcsKey = upImg.gcsKey;
          uploadedImageUrl = upImg.downloadUrl;
        }
        if (audioBlob) {
          const audioMime = audioBlob.type.includes('mp4')
            ? 'audio/mp4'
            : audioBlob.type.includes('wav')
              ? 'audio/wav'
              : 'audio/ogg';
          const upAud = await uploadMediaToGcs({
            nothingToken: 'SESSION_COOKIE',
            userId: user.uuid,
            fileBlob: audioBlob,
            contentType: audioMime,
            type: 'audio',
            cardId,
          });
          audioGcsKey = upAud.gcsKey;
        }

        if (runAi) {
          const lang = getSavedAiLanguage();
          if (tab === 'AUDIO' && audioGcsKey) {
            const ai = await requestAudioAiAnalysis({
              token: 'SESSION_COOKIE',
              s3FileKey: audioGcsKey,
              imageS3FileKey: imageGcsKey,
              audioDurationMs: Math.max(1000, audioDuration * 1000),
              userText: content.trim() || finalTitle,
              language: lang,
            });
            if (ai) {
              finalTitle = finalTitle || ai.title || 'Voice Memo';
              finalSummary = ai.summary || finalSummary;
              bulletPoints = ai.bulletPoints;
              bulletPointsTitle = ai.bulletPointsTitle;
              transcript = ai.transcript;
              if (ai.tags?.length) aiTags = Array.from(new Set([...aiTags, ...ai.tags]));
              if (ai.events?.length) generatedEvents = ai.events;
            }
          } else {
            const ai = await requestNothingAiAnalysis({
              token: 'SESSION_COOKIE',
              promptType: tab === 'LINK' ? 'SHARE_SHEET' : imageGcsKey ? 'IMG' : 'TEXT',
              userText: content.trim() || finalTitle,
              url: linkUrl.trim() || undefined,
              linkPreviewMeta: linkPreview || undefined,
              s3FileKey: imageGcsKey,
              language: lang,
            });
            if (ai) {
              finalTitle = finalTitle || ai.title || 'Essential Capture';
              finalSummary = ai.summary || finalSummary;
              bulletPoints = ai.bulletPoints;
              bulletPointsTitle = ai.bulletPointsTitle;
              infoExtract = ai.infoExtract;
              if (ai.tags?.length) aiTags = Array.from(new Set([...aiTags, ...ai.tags]));
              if (ai.events?.length) generatedEvents = ai.events;
            }
          }
        }
      }

      const cardType: CardType = tab;
      await createCard({
        type: cardType,
        title:
          finalTitle ||
          (tab === 'AUDIO'
            ? 'Voice Recording'
            : tab === 'IMAGE'
              ? 'Image Capture'
              : tab === 'LINK'
                ? linkPreview?.title || linkUrl.trim()
                : 'Quick Note'),
        content: content.trim() || linkPreview?.description || finalTitle,
        summary: finalSummary || linkPreview?.description,
        imageUrl: uploadedImageUrl || linkPreview?.preview,
        cachedImageUrl: imageDataUrl || undefined,
        imageBlob: imageGcsKey ? undefined : imageBlob || undefined,
        imageMimeType: 'image/webp',
        imageGcsKey,
        audioBlob: audioGcsKey ? undefined : audioBlob || undefined,
        audioMimeType: audioBlob?.type.includes('mp4')
          ? 'audio/mp4'
          : audioBlob?.type.includes('wav')
            ? 'audio/wav'
            : 'audio/ogg',
        audioDuration,
        audioGcsKey,
        audioTranscript: transcript,
        collectionIds: selectedColId ? [selectedColId] : undefined,
        tags: aiTags,
        bulletPoints,
        bulletPointsTitle,
        infoExtract,
        events: generatedEvents,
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
        runAiOnSync: runAi && !canCallCloud,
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
      <div className="animate-essential-in w-full max-w-[620px] rounded-[28px] bg-surface-card p-space-lg sm:p-space-xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="font-ndot text-badge-mono tracking-[0.22em] text-text-secondary">
              NEW CAPTURE
            </p>
            <h2
              id="create-capture-title"
              className="mt-1 font-headline-lg text-2xl text-text-primary"
            >
              Add to Essential Space
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close capture modal"
            onClick={onClose}
            className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:text-text-primary"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Capture type"
          className="mb-5 grid grid-cols-4 gap-1.5 rounded-full bg-canvas p-1"
        >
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
              className={`essential-focus flex h-9 items-center justify-center gap-1.5 rounded-full font-label-btn text-xs transition-colors ${
                tab === key
                  ? 'bg-surface-subtle text-text-primary'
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
                  className="essential-focus h-[48px] flex-1 rounded-full bg-surface-subtle px-5 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
                />
                <button
                  type="button"
                  disabled={fetchingPreview || !linkUrl.trim()}
                  onClick={() => void handleFetchLinkPreview()}
                  className="essential-focus h-[48px] rounded-full bg-surface-subtle px-5 font-label-btn text-xs text-text-primary disabled:opacity-45"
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
                <div className="relative overflow-hidden rounded-[20px] bg-canvas">
                  <img
                    src={imageDataUrl}
                    alt="Selected capture"
                    className="max-h-56 w-full object-contain"
                  />
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => {
                      setImageBlob(null);
                      setImageDataUrl(null);
                    }}
                    className="essential-focus absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-canvas/85 text-text-primary"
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
                        setAudioBlob(f);
                        setAudioPreviewUrl(URL.createObjectURL(f));
                        setAudioDuration(10);
                      }
                    }}
                  />
                </label>
              </div>

              {audioPreviewUrl && (
                <audio controls src={audioPreviewUrl} className="mt-4 w-full" />
              )}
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
              <select
                id="capture-col-select"
                value={selectedColId}
                onChange={(e) => setSelectedColId(e.target.value)}
                className="essential-focus h-11 w-full rounded-full bg-surface-subtle px-5 font-label-btn text-xs text-text-primary"
              >
                <option value="">No collection</option>
                {collections.map((c) => (
                  <option key={c.collectionId} value={c.collectionId}>
                    {c.name}
                  </option>
                ))}
              </select>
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
              <span>Analyze & summarize with Nothing AI</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="essential-focus h-12 rounded-full bg-text-primary px-6 font-label-btn text-label-btn text-on-primary active:scale-[0.98] disabled:opacity-45"
            >
              {submitting ? 'Saving...' : isOnline ? 'Save & Sync' : 'Queue offline'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
