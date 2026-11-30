'use client';

import React from 'react';
import type { SafeNothingUser } from '@/types';
import { resolveUserDisplayName } from '@/lib/formatters';

interface FloatingDockProps {
  activeTab: 'for_you' | 'library' | 'other';
  user: SafeNothingUser | null;
  hasWarningDot?: boolean;
  onSelectForYou: () => void;
  onSelectLibrary: () => void;
  onOpenProfile: () => void;
  onOpenSearch: () => void;
}

export function FloatingDock({
  activeTab,
  user,
  hasWarningDot = false,
  onSelectForYou,
  onSelectLibrary,
  onOpenProfile,
  onOpenSearch,
}: FloatingDockProps) {
  const displayName = resolveUserDisplayName(user, 'K');
  const initial = displayName.trim().charAt(0).toUpperCase() || 'K';

  const dockPillSurface =
    'border border-white/[0.08] bg-[#161618]/55 bg-gradient-to-b from-white/[0.07] to-transparent backdrop-blur-2xl backdrop-saturate-150 shadow-[0_16px_40px_rgba(0,0,0,0.85),0_4px_12px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)]';

  return (
    <>
      {/* Subtle bottom scrim to anchor the floating glass bar cleanly */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 h-24 bg-gradient-to-t from-canvas/55 via-canvas/15 to-transparent"
      />

      <div
        aria-label="Primary workspace navigation"
        className="pointer-events-none fixed bottom-7 left-1/2 z-50 flex -translate-x-1/2 items-center gap-space-sm px-4"
      >
        {/* Left 48x48 circular profile button */}
        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Profile"
          className={`essential-focus pointer-events-auto relative flex h-12 w-12 items-center justify-center rounded-full text-text-primary transition-[background-color,transform,border-color] duration-150 hover:border-white/[0.14] hover:bg-white/[0.12] active:scale-[0.98] ${dockPillSurface}`}
        >
          <span className="font-ndot text-sm leading-none tracking-widest">
            {initial}
          </span>
          {hasWarningDot && (
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent-red ring-2 ring-[#161618]"
            />
          )}
        </button>

        {/* Center 56px navigation capsule with sliding GPU indicator */}
        <nav
          aria-label="Main workspaces"
          className={`pointer-events-auto relative grid h-14 grid-cols-2 items-center rounded-full p-1 ${dockPillSurface}`}
        >
          <span
            aria-hidden="true"
            style={{
              transform:
                activeTab === 'library'
                  ? 'translate3d(100%, 0, 0) scale(1)'
                  : activeTab === 'for_you'
                    ? 'translate3d(0%, 0, 0) scale(1)'
                    : 'translate3d(50%, 0, 0) scale(0.95)',
            }}
            className={`pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full bg-white/[0.14] shadow-[0_2px_6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
              activeTab === 'other' ? 'opacity-0' : 'opacity-100'
            }`}
          />

          <button
            type="button"
            onClick={onSelectForYou}
            aria-current={activeTab === 'for_you' ? 'page' : undefined}
            className={`essential-focus relative z-10 flex h-12 items-center justify-center gap-space-sm whitespace-nowrap rounded-full px-3.5 font-label-btn text-label-btn transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] sm:px-space-md ${
              activeTab === 'for_you'
                ? 'text-text-primary'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">grid_view</span>
            <span>For you</span>
          </button>

          <button
            type="button"
            onClick={onSelectLibrary}
            aria-current={activeTab === 'library' ? 'page' : undefined}
            className={`essential-focus relative z-10 flex h-12 items-center justify-center gap-space-sm whitespace-nowrap rounded-full px-3.5 font-label-btn text-label-btn transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] sm:px-space-md ${
              activeTab === 'library'
                ? 'text-text-primary'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">more_horiz</span>
            <span>Library</span>
          </button>
        </nav>

        {/* Right 48x48 circular search button */}
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search"
          className={`essential-focus pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full text-text-primary transition-[background-color,transform,border-color] duration-150 hover:border-white/[0.14] hover:bg-white/[0.12] active:scale-[0.98] ${dockPillSurface}`}
        >
          <span className="material-symbols-outlined text-[20px] font-light">search</span>
        </button>
      </div>
    </>
  );
}
