'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { Card } from '@/types';
import { cacheMediaBlob, getCachedMediaBlob, updateDbCard } from '@/lib/db';
import { refreshSignedMediaUrls } from '@/lib/sync-engine';
import { isSafeHttpUrl } from '@/lib/security';

interface MediaPreviewProps {
  card: Card;
  alt?: string;
  className?: string;
  compact?: boolean;
}

function getDisplayableSrc(card: Card): string | null {
  const candidate = card.cachedImageUrl || card.imageUrl || card.link?.preview;
  if (!candidate) return null;
  if (candidate.startsWith('data:image/')) return candidate;
  if (isSafeHttpUrl(candidate)) return candidate;
  return null;
}

function getStableMediaKey(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('data:image/')) {
    return `data:${url.length}:${url.slice(0, 48)}:${url.slice(-24)}`;
  }
  try {
    const parsed = new URL(url);
    const volatileParams = [
      'X-Goog-Algorithm',
      'X-Goog-Credential',
      'X-Goog-Date',
      'X-Goog-Expires',
      'X-Goog-SignedHeaders',
      'X-Goog-Signature',
      'GoogleAccessId',
      'Expires',
      'Signature',
      'token',
    ];
    for (const p of volatileParams) {
      parsed.searchParams.delete(p);
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

export function MediaPreview({ card, alt, className = '', compact = false }: MediaPreviewProps) {
  const initialSrc = getDisplayableSrc(card);
  const isInlineDataUrl = Boolean(initialSrc?.startsWith('data:image/'));
  const sourceKey = `${card.cardId}:${getStableMediaKey(card.cachedImageUrl)}:${getStableMediaKey(card.imageUrl)}:${getStableMediaKey(card.link?.preview)}`;
  const [prevSourceKey, setPrevSourceKey] = useState(sourceKey);
  const [src, setSrc] = useState<string | null>(initialSrc);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [cacheChecked, setCacheChecked] = useState<boolean>(isInlineDataUrl);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [attemptedRefresh, setAttemptedRefresh] = useState(false);
  const [failed, setFailed] = useState(false);
  const blobUrlRef = useRef<string | null>(null);
  const activeCardIdRef = useRef<string | null>(null);

  if (sourceKey !== prevSourceKey) {
    setPrevSourceKey(sourceKey);
    setSrc(initialSrc);
    setObjectUrl(null);
    setCacheChecked(isInlineDataUrl);
    setLoaded(false);
    setAttemptedRefresh(false);
    setFailed(false);
  }

  useEffect(() => {
    let active = true;
    activeCardIdRef.current = card.cardId;

    async function checkLocalCache() {
      try {
        const cached = await getCachedMediaBlob(`${card.cardId}:image`);
        if (!active) return;
        if (cached?.blob) {
          if (blobUrlRef.current) {
            URL.revokeObjectURL(blobUrlRef.current);
          }
          const createdUrl = URL.createObjectURL(cached.blob);
          blobUrlRef.current = createdUrl;
          setObjectUrl(createdUrl);
        }
      } finally {
        if (active) {
          setCacheChecked(true);
        }
      }
    }

    // Serve cached IndexedDB blob first even when online to avoid redundant GCS fetches
    if (!isInlineDataUrl) {
      void checkLocalCache();
    }

    return () => {
      active = false;
      if (activeCardIdRef.current === card.cardId) {
        activeCardIdRef.current = null;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [card.cardId, sourceKey, isInlineDataUrl]);

  const handleImageError = async () => {
    const errorCardId = card.cardId;

    // 1. Fall back to cached offline blob first
    const cached = await getCachedMediaBlob(`${errorCardId}:image`);
    if (cached?.blob) {
      if (activeCardIdRef.current !== errorCardId) {
        return;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const url = URL.createObjectURL(cached.blob);
      blobUrlRef.current = url;
      setObjectUrl(url);
      return;
    }

    // 2. If signed URL expired while online, re-sign via Nothing Cloud once
    if (!attemptedRefresh && card.files?.length && typeof navigator !== 'undefined' && navigator.onLine) {
      setAttemptedRefresh(true);
      const urlMap = await refreshSignedMediaUrls('SESSION_COOKIE', card.files);
      if (activeCardIdRef.current !== errorCardId) {
        return;
      }
      const matching = card.files.find((f) => f.gcsKey && urlMap.has(f.gcsKey));
      if (matching?.gcsKey) {
        const freshUrl = urlMap.get(matching.gcsKey)!;
        setSrc(freshUrl);
        await updateDbCard(card.cardId, { imageUrl: freshUrl });
        try {
          const r = await fetch(`/api/proxy?url=${encodeURIComponent(freshUrl)}`);
          if (r.ok) {
            const b = await r.blob();
            await cacheMediaBlob({
              key: `${card.cardId}:image`,
              cardId: card.cardId,
              kind: 'image',
              blob: b,
              mimeType: b.type || 'image/webp',
              remoteUrl: freshUrl,
              updatedAt: Date.now(),
            });
          }
        } catch {
          // ignore cache error
        }
        return;
      }
    }

    if (activeCardIdRef.current === errorCardId) {
      setFailed(true);
    }
  };

  const finalSrc = objectUrl || (cacheChecked ? src : null);
  if (!finalSrc || failed) {
    if (!failed && src && !cacheChecked && !compact) {
      return <div className={`bg-surface-subtle ${className}`} aria-hidden="true" />;
    }
    if (compact) {
      return (
        <div className={`flex items-center justify-center bg-[#2C2C2E] text-[#636366] ${className}`}>
          <span className="material-symbols-outlined text-[24px]">
            {card.type === 'AUDIO' ? 'graphic_eq' : card.type === 'LINK' ? 'link' : 'notes'}
          </span>
        </div>
      );
    }
    return null;
  }

  return (
    <img
      src={finalSrc}
      alt={alt || card.title || 'Essential Space capture preview'}
      loading="lazy"
      decoding="async"
      onLoad={() => setLoaded(true)}
      onError={() => void handleImageError()}
      className={`transition-opacity duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
        loaded ? 'opacity-100' : 'opacity-0'
      } ${className}`}
    />
  );
}
