'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { MediaPreview } from '@/components/MediaPreview';
import {
  extractAllEventsAndTasks,
  formatDetailedTimestamp,
  isUrgentTimestamp,
} from '@/lib/formatters';
import { computeForYouData, type ForYouRecommendation } from '@/lib/foryou';

interface ForYouViewProps {
  onOpenNote: (cardId: string) => void;
  onOpenEvents: () => void;
  onOpenCreateTask: () => void;
  onOpenCollection: (collectionId: string) => void;
}

export const ForYouView = React.memo(function ForYouView({
  onOpenNote,
  onOpenEvents,
  onOpenCreateTask,
  onOpenCollection,
}: ForYouViewProps) {
  const {
    cards,
    collections,
    dismissedSuggestions,
    toggleTodo,
    assignCollections,
    createCollection,
    dismissSuggestion,
  } = useSync();

  const activeCards = useMemo(
    () => cards.filter((c) => c.targetState === 0),
    [cards]
  );

  const { events, tasks } = useMemo(
    () => extractAllEventsAndTasks(activeCards),
    [activeCards]
  );

  const upcomingEvents = useMemo(
    () => events.filter((item) => item.event.check !== 1),
    [events]
  );

  const openTasks = useMemo(
    () => tasks.filter((item) => item.event.check !== 1),
    [tasks]
  );

  const completedTasks = useMemo(
    () => tasks.filter((item) => item.event.check === 1),
    [tasks]
  );

  const [showCompleted, setShowCompleted] = useState(false);
  const [recommendations, setRecommendations] = useState<ForYouRecommendation[]>([]);
  const [completingTaskKeys, setCompletingTaskKeys] = useState<Set<string>>(() => new Set());
  const completeTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = completeTimersRef.current;
    return () => {
      for (const id of timers.values()) {
        window.clearTimeout(id);
      }
      timers.clear();
    };
  }, []);

  const handleTaskToggleWithDelay = (cardId: string, eventId: string) => {
    const key = `${cardId}:${eventId}`;
    const existingTimer = completeTimersRef.current.get(key);

    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      completeTimersRef.current.delete(key);
      setCompletingTaskKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      return;
    }

    setCompletingTaskKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

    const timerId = window.setTimeout(() => {
      completeTimersRef.current.delete(key);
      setCompletingTaskKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      void toggleTodo(cardId, eventId);
    }, 2500);

    completeTimersRef.current.set(key, timerId);
  };

  useEffect(() => {
    let active = true;
    const dismissedSet = new Set(dismissedSuggestions);
    void computeForYouData(activeCards, collections, dismissedSet).then((data) => {
      if (active) setRecommendations(data.recommendations);
    });
    return () => {
      active = false;
    };
  }, [activeCards, collections, dismissedSuggestions]);

  const handleApplyRecommendation = async (rec: ForYouRecommendation) => {
    if (rec.type === 'CREATE_COLLECTION') {
      const col = await createCollection(rec.suggestedName);
      if (col) {
        await assignCollections(rec.cardIds, [col.collectionId]);
        await dismissSuggestion(rec.id);
        onOpenCollection(col.collectionId);
      }
    } else if (rec.type === 'ADD_TO_COLLECTION' && rec.collectionId) {
      await assignCollections(rec.cardIds, [rec.collectionId]);
      await dismissSuggestion(rec.id);
    }
  };

  const eventCount = upcomingEvents.length;
  const eventHeadlineCount =
    eventCount === 0
      ? 'no events.'
      : eventCount === 1
        ? '1 event.'
        : `${eventCount} events.`;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1120px] px-4 pb-32 pt-6 sm:px-6 sm:pt-margin lg:px-margin">
      <div className="flex w-full min-w-0 flex-col">
        {/* Greeting Headline */}
        <section className="mx-auto w-full max-w-[840px]">
          <h1 className="font-headline-xl-mobile text-[38px] font-normal leading-[44px] tracking-[-0.01em] [word-spacing:0.08em] text-text-primary sm:font-headline-xl sm:text-headline-xl sm:tracking-[-0.01em]">
            You have {eventHeadlineCount}
          </h1>
        </section>

        {/* EVENTS Section (Stitch for_you/code.html lines 10-51) */}
        <section className="mx-auto mt-space-xl w-full max-w-[840px]">
          <div className="mb-space-md flex items-center justify-between">
            <span className="font-section-label text-section-label uppercase text-text-secondary">
              EVENTS
            </span>
            <button
              type="button"
              onClick={onOpenEvents}
              aria-label="View all events"
              className="essential-focus flex items-center justify-center text-text-primary transition-colors hover:text-text-secondary"
            >
              <span className="material-symbols-outlined text-[20px] font-light">
                chevron_right
              </span>
            </button>
          </div>

          {upcomingEvents.length === 0 ? (
            <div className="rounded-lg bg-surface-card p-space-lg">
              <p className="font-body-lg text-body-lg text-text-primary">
                Your calendar horizon is clear.
              </p>
              <p className="mt-1 font-body-sm text-body-sm text-text-secondary">
                Tickets, reservations, and invitations captured on your Nothing Phone appear here.
              </p>
            </div>
          ) : (
            <div className="no-scrollbar -mx-4 flex items-stretch gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:gap-gutter sm:px-0">
              {upcomingEvents.map(({ event, card }, idx) => {
                const urgent = isUrgentTimestamp(event.time);
                const location = card.locations?.[0]?.locationName;

                return (
                  <article
                    key={`${card.cardId}-${event.eventId}`}
                    onClick={() => onOpenNote(card.cardId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenNote(card.cardId);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    className={`essential-focus flex w-[calc(100vw-2rem)] shrink-0 cursor-pointer flex-col justify-between gap-4 rounded-[24px] bg-surface-card p-4 transition-colors duration-200 hover:bg-surface-subtle sm:w-[680px] sm:flex-row sm:gap-space-lg sm:rounded-lg sm:p-space-lg ${
                      idx > 0 ? 'opacity-65 hover:opacity-100' : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 flex-col justify-between py-space-xs">
                      <h2 className="break-words font-headline-lg text-[28px] leading-[34px] text-text-primary sm:text-headline-lg">
                        {event.title}
                      </h2>

                      <div className="mt-4 flex flex-wrap items-center gap-space-sm sm:mt-space-lg">
                        {event.time && (
                          <span
                            className={`inline-flex max-w-full min-w-0 h-9 items-center gap-space-sm rounded-full bg-surface-subtle px-3.5 font-meta-mono text-meta-mono tracking-wider tabular-nums sm:px-space-md ${
                              urgent ? 'text-accent-red' : 'text-text-primary'
                            }`}
                          >
                            <span className="material-symbols-outlined shrink-0 text-[16px] font-light">
                              calendar_today
                            </span>
                            <span className="truncate">{formatDetailedTimestamp(event.time)}</span>
                          </span>
                        )}

                        {location && (
                          <span className="inline-flex h-9 max-w-full min-w-0 items-center gap-space-sm rounded-full bg-surface-subtle px-3.5 font-meta-mono text-meta-mono tracking-wider text-text-primary sm:px-space-md">
                            <span className="material-symbols-outlined shrink-0 text-[16px] font-light">
                              location_on
                            </span>
                            <span className="min-w-0 truncate sm:max-w-[200px]">{location}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="h-[190px] w-full shrink-0 overflow-hidden rounded-[16px] bg-surface-container-lowest sm:h-[220px] sm:w-[260px]">
                      <MediaPreview
                        card={card}
                        compact
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* TASKS Section (Stitch for_you/code.html lines 52-90) */}
        <section className="mx-auto mt-margin w-full max-w-[840px]">
          <div className="mb-space-md flex items-center justify-between">
            <span className="font-section-label text-section-label uppercase text-text-secondary">
              TASKS
            </span>
            <div className="flex items-center gap-space-sm">
              <button
                type="button"
                onClick={onOpenCreateTask}
                aria-label="Create task"
                className="essential-focus inline-flex h-8 items-center gap-1 rounded-full bg-surface-card px-3 font-label-btn text-xs text-text-primary transition-colors hover:bg-surface-subtle"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
                <span>New task</span>
              </button>
            </div>
          </div>

          <div className="flex w-full min-w-0 flex-col gap-space-lg rounded-[24px] bg-surface-card p-4 sm:rounded-lg sm:p-space-lg">
            {openTasks.length === 0 ? (
              <div className="py-4 text-center">
                <p className="font-body-md text-body-md text-text-secondary">No pending tasks.</p>
                <button
                  type="button"
                  onClick={onOpenCreateTask}
                  className="essential-focus mt-3 inline-flex h-10 items-center rounded-full bg-surface-subtle px-5 font-label-btn text-label-btn text-text-primary"
                >
                  Create task
                </button>
              </div>
            ) : (
              openTasks.map(({ event, card }) => {
                const urgent = isUrgentTimestamp(event.time);
                const key = `${card.cardId}:${event.eventId}`;
                const isCompleting = completingTaskKeys.has(key);
                return (
                  <div
                    key={`${card.cardId}-${event.eventId}`}
                    className={`group flex items-start justify-between gap-space-sm transition-opacity duration-200 ${
                      isCompleting ? 'opacity-65' : 'opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleTaskToggleWithDelay(card.cardId, event.eventId)}
                      aria-pressed={isCompleting}
                      aria-label={
                        isCompleting
                          ? `Undo completing task: ${event.title}`
                          : `Complete task: ${event.title}`
                      }
                      className="essential-focus flex min-w-0 flex-1 items-start gap-space-md rounded-[12px] text-left transition-transform active:scale-[0.99]"
                    >
                      <span
                        aria-hidden="true"
                        style={isCompleting ? undefined : { boxShadow: 'inset 0 0 0 1.5px #636366' }}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] transition-colors duration-150 ${
                          isCompleting
                            ? 'bg-text-primary text-surface-container-lowest'
                            : 'bg-transparent group-hover:bg-surface-subtle'
                        }`}
                      >
                        {isCompleting && (
                          <span className="material-symbols-outlined text-[14px] font-bold">
                            check
                          </span>
                        )}
                      </span>

                      <span className="flex min-w-0 flex-col">
                        <span
                          className={`break-words font-body-lg text-body-lg transition-colors ${
                            isCompleting
                              ? 'text-text-secondary line-through'
                              : 'text-text-primary group-hover:text-primary'
                          }`}
                        >
                          {event.title}
                        </span>

                        {event.time && (
                          <span
                            className={`mt-0.5 font-meta-mono text-meta-mono tabular-nums ${
                              isCompleting
                                ? 'text-text-tertiary'
                                : urgent
                                  ? 'text-accent-red'
                                  : 'text-text-secondary'
                            }`}
                          >
                            {formatDetailedTimestamp(event.time)}
                          </span>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenNote(card.cardId)}
                      aria-label={`Open source note for ${event.title}`}
                      className="essential-focus mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-text-tertiary opacity-60 transition-colors hover:bg-surface-subtle hover:text-text-primary hover:opacity-100"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        chevron_right
                      </span>
                    </button>
                  </div>
                );
              })
            )}

            {completedTasks.length > 0 && (
              <div className="border-t border-surface-subtle pt-4">
                <button
                  type="button"
                  aria-expanded={showCompleted}
                  onClick={() => setShowCompleted((prev) => !prev)}
                  className="essential-focus flex w-full items-center justify-between font-body-sm text-body-sm text-text-secondary transition-colors hover:text-text-primary"
                >
                  <span className="tabular-nums">
                    {showCompleted ? 'Hide' : 'Show'} {completedTasks.length} completed
                  </span>
                  <span
                    aria-hidden="true"
                    className={`material-symbols-outlined text-[18px] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                      showCompleted ? 'rotate-180' : 'rotate-0'
                    }`}
                  >
                    expand_more
                  </span>
                </button>

                <div
                  aria-hidden={!showCompleted}
                  className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                    showCompleted ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div
                      className={`flex flex-col gap-space-md pt-4 transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                        showCompleted ? 'translate-y-0' : '-translate-y-2'
                      }`}
                    >
                      {completedTasks.map(({ event, card }) => (
                        <div
                          key={`${card.cardId}-${event.eventId}`}
                          className="flex items-start gap-space-md text-text-tertiary"
                        >
                          <button
                            type="button"
                            tabIndex={showCompleted ? 0 : -1}
                            onClick={() => void toggleTodo(card.cardId, event.eventId)}
                            aria-label={`Reopen task: ${event.title}`}
                            className="essential-focus mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] bg-text-primary text-surface-container-lowest transition-transform active:scale-[0.94]"
                          >
                            <span className="material-symbols-outlined text-[14px] font-bold">
                              check
                            </span>
                          </button>
                          <span className="font-body-md text-body-md line-through">
                            {event.title}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Suggested Collections */}
        {recommendations.length > 0 && (
          <section className="mx-auto mt-margin w-full max-w-[840px]">
            <div className="mb-space-md flex items-center justify-between">
              <span className="font-section-label text-section-label uppercase text-text-secondary">
                SUGGESTED COLLECTIONS
              </span>
              <span className="font-meta-mono text-meta-mono text-text-tertiary tabular-nums">
                {recommendations.length}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-gutter sm:grid-cols-2">
              {recommendations.slice(0, 4).map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-col justify-between rounded-[28px] bg-surface-card p-space-lg"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-body-lg text-body-lg text-text-primary">
                        {rec.title}
                      </h3>
                      <button
                        type="button"
                        aria-label="Dismiss suggestion"
                        onClick={() => void dismissSuggestion(rec.id)}
                        className="essential-focus rounded-full p-1 text-text-tertiary hover:text-text-primary"
                      >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    </div>
                    <p className="mt-1 font-body-sm text-body-sm text-text-secondary">
                      {rec.reason || `${rec.cardIds.length} related captures`}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-meta-mono text-meta-mono text-text-tertiary tabular-nums">
                      {rec.cardIds.length} CAPTURES
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleApplyRecommendation(rec)}
                      className="essential-focus max-w-full truncate rounded-full bg-surface-subtle px-4 py-1.5 font-label-btn text-xs text-text-primary transition-colors hover:bg-text-primary hover:text-on-primary"
                    >
                      {rec.type === 'CREATE_COLLECTION'
                        ? `Create "${rec.suggestedName}"`
                        : `Add to "${rec.suggestedName}"`}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
});
