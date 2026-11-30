'use client';

import React from 'react';
import type { SafeNothingUser } from '@/types';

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
  const displayName = user?.nickName || user?.userName || user?.email || 'K';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'K';

  return (
    <div
      aria-label="Primary workspace navigation"
      className="pointer-events-none fixed bottom-7 left-1/2 z-50 flex -translate-x-1/2 items-center gap-space-sm px-4"
    >
      {/* Left 48x48 circular profile button */}
      <button
        type="button"
        onClick={onOpenProfile}
        aria-label="Profile"
        className="essential-focus pointer-events-auto relative flex h-12 w-12 items-center justify-center rounded-full bg-surface-card text-text-primary ring-[3px] ring-canvas transition-colors duration-150 hover:bg-surface-subtle active:scale-[0.98]"
      >
        <span className="font-meta-mono text-meta-mono leading-none tracking-widest">
          {initial}
        </span>
        {hasWarningDot && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent-red"
          />
        )}
      </button>

      {/* Center 56px navigation capsule */}
      <nav
        aria-label="Main workspaces"
        className="pointer-events-auto flex h-14 items-center gap-space-xs rounded-full bg-surface-card p-1 ring-[3px] ring-canvas"
      >
        <button
          type="button"
          onClick={onSelectForYou}
          aria-current={activeTab === 'for_you' ? 'page' : undefined}
          className={`essential-focus flex h-12 items-center gap-space-sm whitespace-nowrap rounded-full px-3 font-label-btn text-label-btn transition-colors duration-150 active:scale-[0.98] sm:px-space-md ${
            activeTab === 'for_you'
              ? 'bg-surface-subtle text-text-primary'
              : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
          }`}
        >
          <span className="material-symbols-outlined text-[20px]">grid_view</span>
          <span>For you</span>
        </button>

        <button
          type="button"
          onClick={onSelectLibrary}
          aria-current={activeTab === 'library' ? 'page' : undefined}
          className={`essential-focus flex h-12 items-center gap-space-sm whitespace-nowrap rounded-full px-3 font-label-btn text-label-btn transition-colors duration-150 active:scale-[0.98] sm:px-space-md ${
            activeTab === 'library'
              ? 'bg-surface-subtle text-text-primary'
              : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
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
        className="essential-focus pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-card text-text-primary ring-[3px] ring-canvas transition-colors duration-150 hover:bg-surface-subtle active:scale-[0.98]"
      >
        <span className="material-symbols-outlined text-[20px] font-light">search</span>
      </button>
    </div>
  );
}
