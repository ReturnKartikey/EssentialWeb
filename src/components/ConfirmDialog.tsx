'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useScrollLock } from '@/lib/useScrollLock';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel, open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-canvas/90 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="animate-essential-in w-full max-w-[420px] rounded-[28px] bg-surface-card p-space-lg">
        <div className="mb-3 flex items-center gap-3">
          {destructive && (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-red/15 text-accent-red">
              <span className="material-symbols-outlined text-[20px]">warning</span>
            </span>
          )}
          <h2
            id="confirm-dialog-title"
            className="font-body-lg text-body-lg font-medium text-text-primary"
          >
            {title}
          </h2>
        </div>

        <p className="mb-7 font-body-sm text-body-sm text-text-secondary">{description}</p>

        <div className="flex flex-col-reverse gap-space-sm sm:flex-row sm:justify-end">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="essential-focus h-11 rounded-full bg-surface-subtle px-5 font-label-btn text-label-btn text-text-primary transition-transform duration-150 ease-out active:scale-[0.98] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={`essential-focus h-11 rounded-full px-6 font-label-btn text-label-btn transition-transform duration-150 ease-out active:scale-[0.98] disabled:opacity-50 ${
              destructive
                ? 'bg-accent-red text-text-primary'
                : 'bg-text-primary text-on-primary'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
