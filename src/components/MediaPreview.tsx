'use client';

import React, { useEffect, useState } from 'react';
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

export function MediaPreview({ card, alt, className = '', compact = false }: MediaPreviewProps) {
  const initialSrc = getDisplayableSrc(card);
  const sourceKey = `${card.cardId}:${card.cachedImageUrl || ''}:${card.imageUrl || ''}:${card.link?.preview || ''}`;
  const [prevSourceKey, setPrevSourceKey] = useState(sourceKey);
  const [src, setSrc] = useState<string | null>(initialSrc);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [attemptedRefresh, setAttemptedRefresh] = useState(false);
  const [failed, setFailed] = useState(false);

  if (sourceKey !== prevSourceKey) {
    setPrevSourceKey(sourceKey);
    setSrc(initialSrc);
    setAttemptedRefresh(false);
    setFailed(false);
  }

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function checkLocalCache() {
      const cached = await getCachedMediaBlob(`${card.cardId}:image`);
      if (cached?.blob && active) {
        createdUrl = URL.createObjectURL(cached.blob);
        setObjectUrl(createdUrl);
      }
    }

    // Prefer IndexedDB cached blob when offline or when no remote data URL exists
    if (typeof navigator !== 'undefined' && (!navigator.onLine || !initialSrc)) {
      void checkLocalCache();
    }

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [card.cardId, initialSrc]);

  const handleImageError = async () => {
    // 1. Fall back to cached offline blob first
    const cached = await getCachedMediaBlob(`${card.cardId}:image`);
    if (cached?.blob) {
      const url = URL.createObjectURL(cached.blob);
      setObjectUrl(url);
      return;
    }

    // 2. If signed URL expired while online, re-sign via Nothing Cloud once
    if (!attemptedRefresh && card.files?.length && typeof navigator !== 'undefined' && navigator.onLine) {
      setAttemptedRefresh(true);
      const urlMap = await refreshSignedMediaUrls('SESSION_COOKIE', card.files);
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

    setFailed(true);
  };

  const finalSrc = objectUrl || src;
  if (!finalSrc || failed) {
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
      onError={() => void handleImageError()}
      className={className}
    />
  );
}
