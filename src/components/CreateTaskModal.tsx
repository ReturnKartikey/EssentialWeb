'use client';

import React, { useEffect, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { generateUuid } from '@/lib/uuid';
import { useScrollLock } from '@/lib/useScrollLock';

interface CreateTaskModalProps {
  open: boolean;
  defaultIsEvent?: boolean;
  onClose: () => void;
}

type DateChip = 'today' | 'tomorrow' | 'next_week' | 'custom';

function computeTimestampForChip(chip: DateChip, customIso: string): number {
  const base = new Date();
  if (chip === 'today') {
    base.setHours(18, 0, 0, 0);
    if (base.getTime() < Date.now()) {
      return Date.now() + 2 * 3600 * 1000;
    }
    return base.getTime();
  }
  if (chip === 'tomorrow') {
    base.setDate(base.getDate() + 1);
    base.setHours(10, 0, 0, 0);
    return base.getTime();
  }
  if (chip === 'next_week') {
    base.setDate(base.getDate() + 7);
    base.setHours(10, 0, 0, 0);
    return base.getTime();
  }
  const parsed = Date.parse(customIso);
  return Number.isFinite(parsed) ? parsed : Date.now() + 3600 * 1000;
}

export function CreateTaskModal({
  open,
  defaultIsEvent = false,
  onClose,
}: CreateTaskModalProps) {
  const { collections, createCard, isOnline } = useSync();

  const [objective, setObjective] = useState('');
  const [contextNotes, setContextNotes] = useState('');
  const [locationName, setLocationName] = useState('');
  const [dateChip, setDateChip] = useState<DateChip>('today');
  const [customDateTime, setCustomDateTime] = useState('');
  const [cadence, setCadence] = useState<'Once' | 'Daily' | 'Weekly'>('Once');
  const [selectedColId, setSelectedColId] = useState<string>('');
  const [isEvent, setIsEvent] = useState(defaultIsEvent);
  const [saving, setSaving] = useState(false);

  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setObjective('');
    setContextNotes('');
    setLocationName('');
    setDateChip('today');
    setIsEvent(defaultIsEvent);
    setSelectedColId('');
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    setCustomDateTime(tomorrow.toISOString().slice(0, 16));
  }, [defaultIsEvent, open]);

  const handleSave = async () => {
    const title = objective.trim();
    if (!title || saving) return;

    setSaving(true);
    try {
      const dueTime = computeTimestampForChip(dateChip, customDateTime);
      const cardId = generateUuid();
      const eventId = generateUuid();
      const noteBody = contextNotes.trim();
      const fullContext = [noteBody, cadence !== 'Once' ? `Cadence: ${cadence}` : '']
        .filter(Boolean)
        .join('\n');

      await createCard({
        type: 'TODO',
        title,
        content: fullContext || title,
        summary: noteBody || (isEvent ? 'Scheduled Event' : 'Task created in Essential Space Web'),
        collectionIds: selectedColId ? [selectedColId] : undefined,
        captureFrom: isEvent ? 'event' : 'web.essential.space',
        tags: locationName.trim() ? [locationName.trim().toLowerCase().replace(/\s+/g, '-')] : [],
        events: [
          {
            eventId,
            cardId,
            title,
            content: noteBody,
            check: 0,
            time: dueTime,
            isPotentialReminder: true,
          },
        ],
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-canvas/90 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-task-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="animate-essential-in w-full max-w-[640px] rounded-[28px] bg-surface-card p-space-lg sm:p-space-xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="font-ndot text-badge-mono tracking-[0.22em] text-text-secondary">
              ESSENTIAL {isEvent ? 'EVENT' : 'TASK'}
            </p>
            <h2
              id="create-task-title"
              className="mt-1 font-headline-lg text-2xl text-text-primary"
            >
              {isEvent ? 'Schedule event' : 'Create task'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEvent((prev) => !prev)}
              className="essential-focus rounded-full bg-surface-subtle px-3.5 py-1.5 font-label-btn text-xs text-text-primary"
            >
              {isEvent ? 'Switch to Task' : 'Mark as Event'}
            </button>
            <button
              type="button"
              aria-label="Close create task modal"
              onClick={onClose}
              className="essential-focus flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:text-text-primary"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          className="space-y-space-md"
        >
          <div>
            <label
              htmlFor="task-objective-input"
              className="mb-2 block font-section-label text-section-label uppercase text-text-secondary"
            >
              Objective
            </label>
            <input
              id="task-objective-input"
              type="text"
              required
              autoFocus
              placeholder={
                isEvent
                  ? 'Home Festival sound check at Vagator...'
                  : 'Submit expenses or call hardware lead...'
              }
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="essential-focus h-[52px] w-full rounded-full bg-surface-subtle px-6 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
            />
          </div>

          <div>
            <label
              htmlFor="task-context-input"
              className="mb-2 block font-section-label text-section-label uppercase text-text-secondary"
            >
              Context & Notes
            </label>
            <textarea
              id="task-context-input"
              rows={3}
              placeholder="Optional checklist context, booking reference, or location notes..."
              value={contextNotes}
              onChange={(e) => setContextNotes(e.target.value)}
              className="essential-focus w-full rounded-[24px] bg-surface-subtle p-space-md font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
            />
          </div>

          {isEvent && (
            <div>
              <label
                htmlFor="event-location-input"
                className="mb-2 block font-section-label text-section-label uppercase text-text-secondary"
              >
                Location (optional)
              </label>
              <input
                id="event-location-input"
                type="text"
                placeholder="Vagator, Goa"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="essential-focus h-[52px] w-full rounded-full bg-surface-subtle px-6 font-body-md text-base text-text-primary placeholder-text-tertiary sm:text-body-md"
              />
            </div>
          )}

          <div>
            <span className="mb-2 block font-section-label text-section-label uppercase text-text-secondary">
              Due Date & Time
            </span>
            <div className="flex flex-wrap gap-space-sm">
              {(
                [
                  ['today', 'Today'],
                  ['tomorrow', 'Tomorrow'],
                  ['next_week', 'Next week'],
                  ['custom', 'Pick date'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDateChip(key)}
                  className={`essential-focus h-9 rounded-full px-4 font-label-btn text-xs ${
                    dateChip === key
                      ? 'bg-text-primary text-on-primary'
                      : 'bg-surface-subtle text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {dateChip === 'custom' && (
              <div className="mt-3">
                <label htmlFor="custom-due-datetime" className="sr-only">
                  Custom due date and time
                </label>
                <input
                  id="custom-due-datetime"
                  type="datetime-local"
                  value={customDateTime}
                  onChange={(e) => setCustomDateTime(e.target.value)}
                  className="essential-focus h-11 rounded-full bg-surface-subtle px-5 font-meta-mono text-base text-text-primary sm:text-meta-mono"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="mb-2 block font-section-label text-section-label uppercase text-text-secondary">
                Reminder Cadence
              </span>
              <div className="flex gap-1.5">
                {(['Once', 'Daily', 'Weekly'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCadence(item)}
                    className={`essential-focus h-9 flex-1 rounded-full font-label-btn text-xs ${
                      cadence === item
                        ? 'bg-text-primary text-on-primary'
                        : 'bg-surface-subtle text-text-secondary'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="task-collection-select"
                className="mb-2 block font-section-label text-section-label uppercase text-text-secondary"
              >
                Collection Space
              </label>
              <select
                id="task-collection-select"
                value={selectedColId}
                onChange={(e) => setSelectedColId(e.target.value)}
                className="essential-focus h-9 w-full rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-primary"
              >
                <option value="">No collection</option>
                {collections.map((c) => (
                  <option key={c.collectionId} value={c.collectionId}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-subtle pt-5">
            <div className="flex items-center gap-3 font-meta-mono text-badge-mono text-text-tertiary">
              <span>ESC DISCARD</span>
              <span>·</span>
              <span>⌘ + ↵ SAVE</span>
              <span className="inline-flex items-center gap-1.5 text-text-secondary">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isOnline ? 'bg-text-primary' : 'bg-accent-red'
                  }`}
                />
                SPACE DAEMON: {isOnline ? 'LIVE' : 'QUEUED'}
              </span>
            </div>

            <button
              type="submit"
              disabled={saving || !objective.trim()}
              className="essential-focus h-12 rounded-full bg-text-primary px-6 font-label-btn text-label-btn text-on-primary active:scale-[0.98] disabled:opacity-45"
            >
              {saving ? 'Saving...' : isEvent ? 'Schedule event' : 'Create task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
