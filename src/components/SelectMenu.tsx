'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface SelectMenuOption<T extends string = string> {
  value: T;
  label: string;
}

interface SelectMenuProps<T extends string = string> {
  id?: string;
  value: T;
  options: Array<SelectMenuOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'card' | 'subtle';
  fullWidth?: boolean;
  align?: 'left' | 'right';
}

const SIZE_CLASSES: Record<NonNullable<SelectMenuProps['size']>, string> = {
  sm: 'h-8',
  md: 'h-9',
  lg: 'h-11',
};

/**
 * Shared Essential Space dropdown selector replacing native OS <select> controls.
 */
export function SelectMenu<T extends string = string>({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  variant = 'card',
  fullWidth = false,
  align = 'right',
}: SelectMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const activeLabel = options.find((opt) => opt.value === value)?.label ?? options[0]?.label ?? '';
  const heightClass = SIZE_CLASSES[size];

  const handleOptionKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (options.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      optionRefs.current[(idx + 1) % options.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      optionRefs.current[(idx + options.length - 1) % options.length]?.focus();
    }
  };

  const triggerColors = open
    ? 'bg-text-primary text-on-primary'
    : variant === 'subtle'
      ? 'bg-surface-subtle text-text-primary hover:bg-surface-container-highest'
      : 'bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary';

  const horizontalPadding = fullWidth ? 'pl-4 pr-3.5 justify-between' : 'pl-3.5 pr-2.5 gap-1.5';
  const menuAlignClass = fullWidth
    ? 'left-0 right-0 origin-top'
    : align === 'left'
      ? 'left-0 w-44 origin-top-left'
      : 'right-0 w-44 origin-top-right';

  return (
    <div
      ref={containerRef}
      className={`relative ${open ? 'z-30' : ''} ${fullWidth ? 'block w-full' : 'inline-block'}`}
    >
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onMouseDown={(e) => {
          e.preventDefault();
          setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          } else if (e.key === 'ArrowDown' && options.length > 0) {
            e.preventDefault();
            setOpen(true);
            window.setTimeout(() => optionRefs.current[0]?.focus(), 20);
          }
        }}
        className={`essential-focus inline-flex ${heightClass} ${fullWidth ? 'w-full' : ''} ${horizontalPadding} items-center rounded-full font-label-btn text-xs transition-colors active:scale-[0.98] ${triggerColors}`}
      >
        <span className="truncate">{activeLabel}</span>
        <span
          aria-hidden="true"
          className={`material-symbols-outlined shrink-0 text-[16px] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            open ? 'rotate-180 text-on-primary' : 'text-text-tertiary'
          }`}
        >
          expand_more
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`animate-essential-in absolute top-full z-50 mt-2 ${menuAlignClass} max-h-60 overflow-y-auto rounded-[20px] border border-outline-variant bg-surface-container-highest p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.8)]`}
        >
          {options.map((opt, idx) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                onKeyDown={(e) => handleOptionKeyDown(e, idx)}
                className={`essential-focus flex w-full items-center justify-between gap-2 rounded-[14px] px-3 py-2 text-left font-label-btn text-xs transition-colors ${
                  selected
                    ? 'bg-surface-subtle text-text-primary'
                    : 'text-text-secondary hover:bg-surface-subtle/60 hover:text-text-primary'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined shrink-0 text-[15px] text-text-primary"
                  >
                    check
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
