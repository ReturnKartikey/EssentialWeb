'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { MediaPreview } from '@/components/MediaPreview';
import {
  extractAllEventsAndTasks,
  formatDetailedTimestamp,
  isUrgentTimestamp,
} from '@/lib/formatters';
import { eventToIcs, sanitizeFilename, triggerFileDownload } from '@/lib/export-utils';
import { getSafeExternalUrl } from '@/lib/security';

interface EventsViewProps {
  onBack: () => void;
  onOpenNote: (cardId: string) => void;
  onCreateEvent: () => void;
}

type EventScope = 'upcoming' | 'all' | 'past';

export function EventsView({ onBack, onOpenNote, onCreateEvent }: EventsViewProps) {
  const { cards, toggleTodo } = useSync();
  const [scope, setScope] = useState<EventScope>('upcoming');

  const activeCards = useMemo(
    () => cards.filter((c) => c.targetState === 0),
    [cards]
  );

  const { events } = useMemo(
    () => extractAllEventsAndTasks(activeCards),
    [activeCards]
  );

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const upcoming = useMemo(
    () =>
      events.filter(
        ({ event }) => event.check !== 1 && (!event.time || event.time >= now - 12 * 3600 * 1000)
      ),
    [events, now]
  );
  const past = useMemo(
    () =>
      events.filter(
        ({ event }) => event.check === 1 || (event.time && event.time < now - 12 * 3600 * 1000)
      ),
    [events, now]
  );

  const displayed = scope === 'upcoming' ? upcoming : scope === 'past' ? past : events;
  const featured = displayed[0];
  const rest = displayed.slice(1);

  return (
    <section className="mx-auto w-full max-w-[840px] px-6 pb-32 pt-space-lg">
      <div className="mb-space-lg flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to For you"
            className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary hover:bg-surface-subtle active:scale-[0.96]"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <h1 className="font-headline-lg text-headline-lg text-text-primary">Events</h1>
        </div>

        <button
          type="button"
          onClick={onCreateEvent}
          className="essential-focus inline-flex h-10 items-center gap-1.5 rounded-full bg-text-primary px-4 font-label-btn text-label-btn text-on-primary active:scale-[0.98]"
        >
          <span className="material-symbols-outlined text-[16px]">add</span>
          <span>Add event</span>
        </button>
      </div>

      {/* Filter Pills */}
      <div className="mb-space-lg flex items-center gap-space-sm">
        {(
          [
            { key: 'upcoming', label: 'Upcoming', count: upcoming.length },
            { key: 'all', label: 'All', count: events.length },
            { key: 'past', label: 'Past', count: past.length },
          ] as const
        ).map((tab) => {
          const active = scope === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setScope(tab.key)}
              className={`essential-focus flex h-10 items-center justify-center gap-1.5 rounded-full px-space-md font-label-btn text-label-btn transition-colors ${
                active
                  ? 'bg-text-primary text-on-primary'
                  : 'bg-surface-card text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
              }`}
            >
              <span className="leading-none">{tab.label}</span>
              <sup
                className={`relative -top-1 font-meta-mono text-badge-mono leading-none tabular-nums ${
                  active ? 'text-on-primary' : 'text-text-tertiary'
                }`}
              >
                {tab.count}
              </sup>
            </button>
          );
        })}
      </div>

      {!featured ? (
        <div className="rounded-[30px] bg-surface-card p-10 text-center">
          <p className="font-headline-lg text-2xl text-text-primary">No {scope} events</p>
          <p className="mt-2 font-body-md text-body-md text-text-secondary">
            Events extracted from flyers, reservations, or created manually appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-space-lg">
          {(() => {
            const loc = featured.card.locations?.[0];
            const safeMapUrl = getSafeExternalUrl(loc?.locationUrl);
            const urgent = isUrgentTimestamp(featured.event.time);

            return (
              <div className="rounded-[30px] bg-surface-card p-space-lg">
                <div className="flex flex-col justify-between gap-space-lg sm:flex-row">
                  <div className="flex flex-1 flex-col justify-between">
                    <div>
                      <div className="mb-3 flex items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-1 font-meta-mono text-badge-mono uppercase ${
                            urgent
                              ? 'bg-accent-red/15 text-accent-red'
                              : 'bg-surface-subtle text-text-secondary'
                          }`}
                        >
                          {urgent ? 'SOON' : 'SCHEDULED'}
                        </span>
                      </div>
                      <h2 className="font-display-serif text-display-serif text-text-primary">
                        {featured.event.title}
                      </h2>
                      {(featured.event.content || featured.card.summary) && (
                        <p className="mt-2.5 font-body-md text-body-md text-text-secondary">
                          {featured.event.content || featured.card.summary}
                        </p>
                      )}
                    </div>

                    <div className="mt-6 space-y-3">
                      <div className="flex flex-wrap gap-space-sm">
                        {featured.event.time && (
                          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface-subtle px-3 font-meta-mono text-meta-mono text-text-primary tabular-nums">
                            <span className="material-symbols-outlined text-[15px]">schedule</span>
                            {formatDetailedTimestamp(featured.event.time)}
                          </span>
                        )}
                        {loc?.locationName && (
                          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface-subtle px-3 font-meta-mono text-meta-mono text-text-secondary">
                            <span className="material-symbols-outlined text-[15px]">
                              location_on
                            </span>
                            {loc.locationName}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-space-sm pt-1">
                        <button
                          type="button"
                          onClick={() => onOpenNote(featured.card.cardId)}
                          className="essential-focus h-9 rounded-full bg-text-primary px-4 font-label-btn text-xs text-on-primary active:scale-[0.98]"
                        >
                          View capture details
                        </button>
                        {safeMapUrl && (
                          <a
                            href={safeMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="essential-focus inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-primary"
                          >
                            <span>Open in Maps</span>
                            <span className="material-symbols-outlined text-[14px]">
                              open_in_new
                            </span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            triggerFileDownload(
                              `${sanitizeFilename(featured.event.title)}.ics`,
                              eventToIcs(featured.event, featured.card),
                              'text/calendar;charset=utf-8'
                            )
                          }
                          className="essential-focus inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-primary transition-colors hover:bg-text-primary hover:text-on-primary"
                        >
                          <span className="material-symbols-outlined text-[15px]">event</span>
                          <span>Add to Calendar (.ics)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void toggleTodo(featured.card.cardId, featured.event.eventId)
                          }
                          className="essential-focus h-9 rounded-full bg-surface-subtle px-4 font-label-btn text-xs text-text-secondary hover:text-text-primary"
                        >
                          {featured.event.check === 1 ? 'Mark upcoming' : 'Mark attended'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="h-48 w-full shrink-0 overflow-hidden rounded-[16px] bg-surface-subtle sm:h-[240px] sm:w-[260px]">
                    <MediaPreview
                      card={featured.card}
                      compact
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {rest.length > 0 && (
            <div className="space-y-3">
              <p className="font-section-label text-section-label uppercase text-text-secondary">
                MORE EVENTS
              </p>
              {rest.map(({ event, card }) => (
                <div
                  key={`${card.cardId}-${event.eventId}`}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-surface-card p-space-lg"
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpenNote(card.cardId)}
                      className="essential-focus text-left font-body-lg text-body-lg text-text-primary hover:underline"
                    >
                      {event.title}
                    </button>
                    <p className="mt-1 font-meta-mono text-meta-mono text-text-secondary tabular-nums">
                      {formatDetailedTimestamp(event.time)}
                      {card.locations?.[0]?.locationName
                        ? ` · ${card.locations[0].locationName}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Export ${event.title} to calendar`}
                      onClick={() =>
                        triggerFileDownload(
                          `${sanitizeFilename(event.title)}.ics`,
                          eventToIcs(event, card),
                          'text/calendar;charset=utf-8'
                        )
                      }
                      className="essential-focus inline-flex items-center gap-1 rounded-full bg-surface-subtle px-3 py-1.5 font-label-btn text-xs text-text-secondary hover:text-text-primary"
                    >
                      <span className="material-symbols-outlined text-[15px]">event</span>
                      <span>.ics</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleTodo(card.cardId, event.eventId)}
                      className="essential-focus rounded-full bg-surface-subtle px-4 py-1.5 font-label-btn text-xs text-text-primary"
                    >
                      {event.check === 1 ? 'Attended' : 'Done'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
