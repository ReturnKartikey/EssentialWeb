import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Card, CardEvent, Collection } from '../types/index.ts';
import {
  cardToMarkdown,
  eventToIcs,
  parseTimestampToSeconds,
  sanitizeFilename,
  workspaceToJson,
  workspaceToMarkdown,
} from './export-utils.ts';

describe('Export, Timestamp Parsing & Calendar ICS Utilities', () => {
  it('parses hh:mm:ss, mm:ss, seconds, and ms timestamps accurately', () => {
    assert.equal(parseTimestampToSeconds('00:14'), 14);
    assert.equal(parseTimestampToSeconds('[02:05]'), 125);
    assert.equal(parseTimestampToSeconds('1:01:02'), 3662);
    assert.equal(parseTimestampToSeconds('42s'), 42);
    assert.equal(parseTimestampToSeconds(18000), 18);
    assert.equal(parseTimestampToSeconds('invalid'), null);
  });

  it('generates RFC 5545 .ics calendar payload with escaped characters and location', () => {
    const card: Card = {
      cardId: 'card_1',
      userId: 'u1',
      type: 'TEXT',
      title: 'Home Festival',
      locations: [{ locationName: 'Vagator, Goa', locationUrl: 'https://maps.google.com/?q=Goa' }],
      targetState: 0,
      createTime: 1732920000000,
      updateTime: 1732920000000,
    };
    const ev: CardEvent = {
      eventId: 'ev_1',
      cardId: 'card_1',
      title: 'Sunset; Set, Stage',
      content: 'Line 1\nLine 2',
      check: 0,
      time: 1732950000000,
    };

    const ics = eventToIcs(ev, card);
    assert.ok(ics.includes('BEGIN:VCALENDAR'));
    assert.ok(ics.includes('BEGIN:VEVENT'));
    assert.ok(ics.includes('SUMMARY:Sunset\\; Set\\, Stage'));
    assert.ok(ics.includes('LOCATION:Vagator\\, Goa'));
    assert.ok(ics.includes('Line 1\\nLine 2'));
    assert.ok(ics.includes('END:VCALENDAR'));
  });

  it('exports card & workspace to Markdown and sanitized JSON without rawClientRequestResponse', () => {
    const col: Collection = {
      collectionId: 'c1',
      userId: 'u1',
      name: 'Travel',
      color: '#E5252A',
    };
    const card: Card = {
      cardId: 'card_2',
      userId: 'u1',
      type: 'AUDIO',
      title: 'Standup Notes',
      summary: 'Weekly alignment',
      tags: ['design'],
      emotionalSummary: 'Focused & optimistic',
      keyTopics: [{ title: 'Grid Spec', detailedSummary: 'Masonry spacing', timestampReference: '00:14' }],
      rawClientRequestResponse: '{"huge":"blob"}',
      targetState: 0,
      createTime: 1732920000000,
      updateTime: 1732920000000,
    };

    const md = cardToMarkdown(card);
    assert.ok(md.includes('# Standup Notes'));
    assert.ok(md.includes('Focused & optimistic'));
    assert.ok(md.includes('**Grid Spec** (00:14)'));

    const fullMd = workspaceToMarkdown([card], [col]);
    assert.ok(fullMd.includes('# Essential Space Export'));
    assert.ok(fullMd.includes('- **Collections**: Travel'));

    const json = JSON.parse(workspaceToJson([card], [col]));
    assert.equal(json.cardsCount, 1);
    assert.equal(json.cards[0].rawClientRequestResponse, undefined);
    assert.equal(sanitizeFilename('My Note / Draft #1!'), 'my-note-draft-1');
  });
});
