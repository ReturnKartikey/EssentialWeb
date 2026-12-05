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
    'border border-white/[0.18] bg-transparent backdrop-blur-xl backdrop-saturate-150 shadow-[0_10px_28px_rgba(0,0,0,0.45),0_2px_8px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.22)]';

  return (
    <>
      <div
        aria-label="Primary workspace navigation"
        className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-3 sm:bottom-7 sm:px-4"
      >
        <div className="pointer-events-none flex max-w-full items-center justify-center gap-1.5 sm:gap-space-sm">
          {/* Left circular profile button */}
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Profile"
            className={`essential-focus pointer-events-auto relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-primary transition-[background-color,transform,border-color] duration-150 hover:border-white/[0.28] hover:bg-white/[0.06] active:scale-[0.98] sm:h-12 sm:w-12 ${dockPillSurface}`}
          >
            <span className="font-ndot text-sm leading-none tracking-widest">
              {initial}
            </span>
            {hasWarningDot && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent-red ring-2 ring-canvas"
              />
            )}
          </button>

          {/* Center navigation capsule with sliding GPU indicator */}
          <nav
            aria-label="Main workspaces"
            className={`pointer-events-auto relative grid h-12 shrink-0 grid-cols-2 items-center rounded-full p-1 sm:h-14 ${dockPillSurface}`}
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
              className={`pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full bg-white/[0.1] shadow-[0_2px_8px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] ring-1 ring-inset ring-white/[0.18] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                activeTab === 'other' ? 'opacity-0' : 'opacity-100'
              }`}
            />

            <button
              type="button"
              onClick={onSelectForYou}
              aria-current={activeTab === 'for_you' ? 'page' : undefined}
              className={`essential-focus relative z-10 flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 font-label-btn text-[13px] transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] sm:h-12 sm:gap-space-sm sm:px-space-md sm:text-label-btn ${
                activeTab === 'for_you'
                  ? 'text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] sm:text-[20px]">
                grid_view
              </span>
              <span>For you</span>
            </button>

            <button
              type="button"
              onClick={onSelectLibrary}
              aria-current={activeTab === 'library' ? 'page' : undefined}
              className={`essential-focus relative z-10 flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 font-label-btn text-[13px] transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] sm:h-12 sm:gap-space-sm sm:px-space-md sm:text-label-btn ${
                activeTab === 'library'
                  ? 'text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] sm:text-[20px]">
                more_horiz
              </span>
              <span>Library</span>
            </button>
          </nav>

          {/* Right circular search button */}
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search"
            className={`essential-focus pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-primary transition-[background-color,transform,border-color] duration-150 hover:border-white/[0.28] hover:bg-white/[0.06] active:scale-[0.98] sm:h-12 sm:w-12 ${dockPillSurface}`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] font-light sm:text-[20px]">
              search
            </span>
          </button>
        </div>
      </div>
    </>
  );
}
