'use client';

import React, { useEffect, useState } from 'react';
import type { ActiveView } from '@/lib/workspace-url';

interface PrimaryTabSliderProps {
  viewType: ActiveView['type'];
  forYou: React.ReactNode;
  library: React.ReactNode;
}

function resolveTabDirection(
  fromType: ActiveView['type'],
  toType: ActiveView['type']
): 'up' | 'left' | 'right' {
  if (fromType === 'for_you' && toType === 'library') return 'right';
  if (fromType === 'library' && toType === 'for_you') return 'left';
  return 'up';
}

export function PrimaryTabSlider({ viewType, forYou, library }: PrimaryTabSliderProps) {
  const [prevViewType, setPrevViewType] = useState<ActiveView['type']>(viewType);
  const [transitionMode, setTransitionMode] = useState<'none' | 'up' | 'left' | 'right'>('none');
  const [isSliding, setIsSliding] = useState(false);

  if (viewType !== prevViewType) {
    const dir = resolveTabDirection(prevViewType, viewType);
    setPrevViewType(viewType);
    setTransitionMode(dir);

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setIsSliding((dir === 'left' || dir === 'right') && !reduced);
  }

  // Fallback cleanup if CSS animation doesn't fire animationend cleanly
  useEffect(() => {
    if (!isSliding) return;
    const timer = window.setTimeout(() => {
      setIsSliding(false);
    }, 820);
    return () => window.clearTimeout(timer);
  }, [isSliding, viewType]);

  const showPrimary = viewType === 'for_you' || viewType === 'library';
  const slideClass =
    isSliding && transitionMode === 'right'
      ? 'flex w-[200%] items-start will-change-transform animate-slide-to-library'
      : isSliding && transitionMode === 'left'
        ? 'flex w-[200%] items-start will-change-transform animate-slide-to-for-you'
        : 'block w-full';

  return (
    <div className={showPrimary ? 'w-full overflow-x-hidden' : 'hidden'}>
      <div
        className={slideClass}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && isSliding) {
            setIsSliding(false);
          }
        }}
      >
        {/* Left Pill Pane: For You */}
        <div
          className={
            isSliding
              ? viewType === 'for_you'
                ? 'w-1/2 shrink-0'
                : 'max-h-[100dvh] w-1/2 shrink-0 overflow-hidden'
              : viewType === 'for_you'
                ? transitionMode === 'up'
                  ? 'animate-view-enter block w-full'
                  : 'block w-full'
                : 'invisible h-0 w-full overflow-hidden pointer-events-none'
          }
          aria-hidden={viewType !== 'for_you'}
        >
          {forYou}
        </div>

        {/* Right Pill Pane: Library */}
        <div
          className={
            isSliding
              ? viewType === 'library'
                ? 'w-1/2 shrink-0'
                : 'max-h-[100dvh] w-1/2 shrink-0 overflow-hidden'
              : viewType === 'library'
                ? transitionMode === 'up'
                  ? 'animate-view-enter block w-full'
                  : 'block w-full'
                : 'invisible h-0 w-full overflow-hidden pointer-events-none'
          }
          aria-hidden={viewType !== 'library'}
        >
          {library}
        </div>
      </div>
    </div>
  );
}
