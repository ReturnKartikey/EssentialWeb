import type { Card, CardEvent, Collection } from '@/types';

function safeHttpHref(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? candidate : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Parses timestamp references like "00:14", "1:02:03", "14s", or millisecond numbers into seconds.
 */
export function parseTimestampToSeconds(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return raw > 500 ? Math.round(raw / 1000) : Math.round(raw);
  }

  const trimmed = raw.trim().replace(/^\[|\]$/g, '');
  if (!trimmed) return null;

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    return null;
  }

  const secMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*s?$/i);
  if (!secMatch) return null;
  const num = Number(secMatch[1]);
  if (!Number.isFinite(num) || num < 0) return null;
  return num > 500 && !trimmed.toLowerCase().endsWith('s')
    ? Math.round(num / 1000)
    : Math.round(num);
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsUtc(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
    d.getUTCHours()
  )}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/**
 * Generates an RFC 5545 .ics calendar invite for a scheduled card event or task.
 */
export function eventToIcs(event: CardEvent, card: Card): string {
  const startMs = event.time && Number.isFinite(event.time) ? event.time : card.createTime || Date.now();
  const endMs = startMs + 30 * 60 * 1000;
  const location = card.locations?.[0]?.locationName || '';
  const safeMapUrl = safeHttpHref(card.locations?.[0]?.locationUrl);
  const safeLink = safeHttpHref(card.link?.url);

  const descParts = [
    event.content || card.summary || card.content || '',
    safeMapUrl ? `Map: ${safeMapUrl}` : '',
    safeLink ? `Link: ${safeLink}` : '',
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Essential Space Web//Calendar Export//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.eventId || card.cardId)}@essential-space.web`,
    `DTSTAMP:${formatIcsUtc(Date.now())}`,
    `DTSTART:${formatIcsUtc(startMs)}`,
    `DTEND:${formatIcsUtc(endMs)}`,
    `SUMMARY:${escapeIcsText(event.title || card.title || 'Essential Space Event')}`,
  ];

  if (descParts.length > 0) {
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n\n'))}`);
  }
  if (location) {
    lines.push(`LOCATION:${escapeIcsText(location)}`);
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Formats a single capture card into clean Obsidian/Notion-compatible Markdown.
 */
export function cardToMarkdown(card: Card): string {
  const lines: string[] = [];
  lines.push(`# ${card.title || 'Untitled Capture'}`);
  lines.push('');

  const meta: string[] = [
    `- **Type**: ${card.type}`,
    `- **Created**: ${new Date(card.createTime).toISOString()}`,
  ];
  if (card.collectionNames?.length) {
    meta.push(`- **Collections**: ${card.collectionNames.join(', ')}`);
  } else if (card.collectionName) {
    meta.push(`- **Collections**: ${card.collectionName}`);
  }
  if (card.tags?.length) {
    meta.push(`- **Tags**: ${card.tags.map((t) => `#${t.replace(/^#/, '')}`).join(' ')}`);
  }
  if (card.emotionalSummary) {
    meta.push(`- **Mood**: ${card.emotionalSummary}`);
  }
  if (card.link?.url) {
    meta.push(`- **URL**: ${card.link.url}`);
  }
  if (card.locations?.length) {
    meta.push(
      `- **Location**: ${card.locations
        .map((l) => (l.locationUrl ? `[${l.locationName}](${l.locationUrl})` : l.locationName))
        .join(', ')}`
    );
  }
  lines.push(...meta, '');

  if (card.summary) {
    lines.push('## Summary', '', card.summary, '');
  }
  if (card.content && card.content !== card.summary) {
    lines.push('## Notes', '', card.content, '');
  }
  if (card.bulletPoints?.length) {
    lines.push(`## ${card.bulletPointsTitle || 'Key Takeaways'}`, '');
    for (const pt of card.bulletPoints) lines.push(`- ${pt}`);
    lines.push('');
  }
  if (card.keyTopics?.length) {
    lines.push('## Chapters & Key Topics', '');
    for (const kt of card.keyTopics) {
      const ts = kt.timestampReference ? ` (${kt.timestampReference})` : '';
      lines.push(`- **${kt.title}**${ts}: ${kt.detailedSummary}`);
    }
    lines.push('');
  }
  if (card.mainTopics?.length) {
    lines.push('## Main Topics', '');
    for (const mt of card.mainTopics) {
      lines.push(`- **${mt.title}**: ${mt.content}`);
    }
    lines.push('');
  }
  if (card.freeformInsights?.length) {
    lines.push('## AI Insights', '');
    for (const ins of card.freeformInsights) {
      if (ins.title) lines.push(`### ${ins.title}`);
      if (ins.content) lines.push(ins.content);
      if (ins.nextActions?.length) {
        for (const na of ins.nextActions) {
          lines.push(`- Next action: **${na.title}** — ${na.prompt}`);
        }
      }
      lines.push('');
    }
  }
  if (card.infoExtract?.length) {
    lines.push('## Extracted Details', '');
    for (const item of card.infoExtract) {
      lines.push(`- **${item.title}**: ${item.value}`);
    }
    lines.push('');
  }
  if (card.audio?.transcript) {
    lines.push('## Transcript', '', card.audio.transcript, '');
  }
  if (card.events?.length) {
    lines.push('## Tasks & Events', '');
    for (const ev of card.events) {
      const box = ev.check === 1 ? 'x' : ' ';
      const when = ev.time ? ` (${new Date(ev.time).toLocaleString('en-US')})` : '';
      lines.push(`- [${box}] ${ev.title}${when}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

export function workspaceToMarkdown(cards: Card[], collections: Collection[]): string {
  const active = cards.filter((c) => c.targetState === 0);
  const header = [
    '# Essential Space Export',
    '',
    `- **Exported**: ${new Date().toISOString()}`,
    `- **Captures**: ${active.length}`,
    `- **Collections**: ${collections.map((c) => c.name).join(', ') || 'None'}`,
    '',
    '---',
    '',
  ].join('\n');

  return header + active.map((c) => cardToMarkdown(c)).join('\n---\n\n');
}

export function workspaceToJson(cards: Card[], collections: Collection[]): string {
  const sanitizedCards = cards.map((card) => {
    const rest = { ...card };
    delete rest.rawClientRequestResponse;
    return rest;
  });

  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      collectionsCount: collections.length,
      cardsCount: sanitizedCards.length,
      collections,
      cards: sanitizedCards,
    },
    null,
    2
  );
}

export function sanitizeFilename(name: string): string {
  return (name || 'essential-capture')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'essential-capture';
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(filename, blob);
}

function triggerBlobDownload(filename: string, blob: Blob): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 12
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
        if (lines.length >= maxLines) break;
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  if (lines.length === maxLines && text.length > lines.join(' ').length + 8) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+$/, '')}...`;
  }
  return lines;
}

async function loadImageForCanvas(src: string): Promise<HTMLImageElement | null> {
  try {
    const target = src.startsWith('data:image/') || src.startsWith('blob:')
      ? src
      : `/api/proxy?url=${encodeURIComponent(src)}`;
    const res = await fetch(target);
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    });
  } catch {
    return null;
  }
}

/**
 * Renders an Essential Space styled PNG card image and downloads it.
 */
export async function exportCardAsPng(card: Card, imageSrc?: string): Promise<void> {
  if (typeof document === 'undefined') return;

  const scale = 2;
  const width = 1080;
  const outerPad = 48;
  const cardPad = 56;
  const contentWidth = width - outerPad * 2 - cardPad * 2;

  const probeCanvas = document.createElement('canvas');
  const probeCtx = probeCanvas.getContext('2d');
  if (!probeCtx) return;

  const titleText = card.title?.trim() || 'Untitled Capture';
  const summaryText = card.summary?.trim() || '';
  const bodyText =
    card.content && card.content.trim() !== summaryText
      ? card.content.trim()
      : card.audio?.transcript?.trim() || '';

  const img = imageSrc ? await loadImageForCanvas(imageSrc) : null;
  let imgDrawHeight = 0;
  if (img && img.width > 0 && img.height > 0) {
    imgDrawHeight = Math.min(540, Math.round((img.height / img.width) * contentWidth));
  }

  probeCtx.font = '400 44px NType82Headline, "Space Grotesk", sans-serif';
  const titleLines = wrapCanvasText(probeCtx, titleText, contentWidth, 4);

  probeCtx.font = '400 24px Inter, sans-serif';
  const summaryLines = summaryText ? wrapCanvasText(probeCtx, summaryText, contentWidth, 8) : [];

  probeCtx.font = '400 21px Inter, sans-serif';
  const bodyLines = bodyText ? wrapCanvasText(probeCtx, bodyText, contentWidth, 12) : [];

  const headerH = 38;
  const imgBlockH = imgDrawHeight > 0 ? imgDrawHeight + 36 : 0;
  const titleH = titleLines.length * 54 + 22;
  const summaryH = summaryLines.length > 0 ? summaryLines.length * 34 + 22 : 0;
  const bodyH = bodyLines.length > 0 ? bodyLines.length * 30 + 24 : 0;
  const tagsText = (card.tags || []).slice(0, 6).map((t) => `#${t.replace(/^#/, '')}`).join('   ');
  const tagsH = tagsText ? 48 : 0;
  const footerH = 44;

  const cardHeight = Math.max(
    420,
    cardPad * 2 + headerH + imgBlockH + titleH + summaryH + bodyH + tagsH + footerH
  );
  const height = cardHeight + outerPad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Outer canvas background
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  // Inner card surface
  const r = 36;
  const cx = outerPad;
  const cy = outerPad;
  const cw = width - outerPad * 2;
  const ch = cardHeight;
  ctx.beginPath();
  ctx.roundRect(cx, cy, cw, ch, r);
  ctx.fillStyle = '#18181b';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#27272a';
  ctx.stroke();

  let y = cy + cardPad;
  const x = cx + cardPad;

  // Type & date meta row
  ctx.fillStyle = '#8e8e93';
  ctx.font = '500 16px "Space Mono", monospace';
  const dateLabel = new Date(card.createTime || Date.now()).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  ctx.fillText(`${card.type} · ${dateLabel.toUpperCase()}`, x, y + 16);
  y += headerH;

  // Optional embedded capture image
  if (img && imgDrawHeight > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, contentWidth, imgDrawHeight, 22);
    ctx.clip();
    const scaleRatio = Math.min(contentWidth / img.width, imgDrawHeight / img.height);
    const drawW = img.width * scaleRatio;
    const drawH = img.height * scaleRatio;
    ctx.fillStyle = '#0e0e0e';
    ctx.fillRect(x, y, contentWidth, imgDrawHeight);
    ctx.drawImage(
      img,
      x + (contentWidth - drawW) / 2,
      y + (imgDrawHeight - drawH) / 2,
      drawW,
      drawH
    );
    ctx.restore();
    y += imgBlockH;
  }

  // Title
  ctx.fillStyle = '#f4f4f4';
  ctx.font = '400 44px NType82Headline, "Space Grotesk", sans-serif';
  for (const line of titleLines) {
    ctx.fillText(line, x, y + 36);
    y += 54;
  }
  y += 22;

  // Summary
  if (summaryLines.length > 0) {
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '400 24px Inter, sans-serif';
    for (const line of summaryLines) {
      if (line) ctx.fillText(line, x, y + 20);
      y += 34;
    }
    y += 22;
  }

  // Notes / Transcript excerpt
  if (bodyLines.length > 0) {
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '400 21px Inter, sans-serif';
    for (const line of bodyLines) {
      if (line) ctx.fillText(line, x, y + 18);
      y += 30;
    }
    y += 24;
  }

  // Tags
  if (tagsText) {
    ctx.fillStyle = '#8e8e93';
    ctx.font = '400 17px "Space Mono", monospace';
    ctx.fillText(tagsText, x, y + 16);
  }

  // Brand footer
  const footerY = cy + ch - cardPad;
  ctx.fillStyle = '#636366';
  ctx.font = '500 14px "Space Mono", monospace';
  ctx.fillText('ESSENTIAL SPACE', x, footerY);

  await new Promise<void>((resolve) => {
    canvas.toBlob((blob) => {
      if (blob) {
        triggerBlobDownload(`${sanitizeFilename(titleText)}.png`, blob);
      }
      resolve();
    }, 'image/png');
  });
}

/**
 * Opens a clean print/Save-as-PDF document for a single capture card without app chrome.
 */
export function exportCardAsPdf(card: Card, imageSrc?: string): void {
  if (typeof document === 'undefined') return;

  const title = escapeHtml(card.title?.trim() || 'Untitled Capture');
  const created = escapeHtml(
    new Date(card.createTime || Date.now()).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  );

  const safeImg =
    imageSrc && (imageSrc.startsWith('data:image/') || safeHttpHref(imageSrc)) ? imageSrc : '';
  const safeLink = safeHttpHref(card.link?.url);

  const sections: string[] = [];
  if (safeImg) {
    sections.push(`<div class="media"><img src="${escapeHtml(safeImg)}" alt="${title}" /></div>`);
  }
  if (card.summary) {
    sections.push(`<section><h2>Summary</h2><p>${escapeHtml(card.summary)}</p></section>`);
  }
  if (card.content && card.content !== card.summary) {
    sections.push(`<section><h2>Notes</h2><p class="pre">${escapeHtml(card.content)}</p></section>`);
  }
  if (card.bulletPoints?.length) {
    sections.push(
      `<section><h2>${escapeHtml(card.bulletPointsTitle || 'Key Takeaways')}</h2><ul>${card.bulletPoints
        .map((pt) => `<li>${escapeHtml(pt)}</li>`)
        .join('')}</ul></section>`
    );
  }
  if (card.keyTopics?.length) {
    sections.push(
      `<section><h2>Chapters & Key Topics</h2><ul>${card.keyTopics
        .map(
          (kt) =>
            `<li><strong>${escapeHtml(kt.title)}</strong>${
              kt.timestampReference ? ` (${escapeHtml(kt.timestampReference)})` : ''
            }: ${escapeHtml(kt.detailedSummary)}</li>`
        )
        .join('')}</ul></section>`
    );
  }
  if (card.audio?.transcript) {
    sections.push(
      `<section><h2>Transcript</h2><p class="pre">${escapeHtml(card.audio.transcript)}</p></section>`
    );
  }
  if (card.events?.length) {
    sections.push(
      `<section><h2>Tasks & Events</h2><ul>${card.events
        .map(
          (ev) =>
            `<li>[${ev.check === 1 ? 'x' : ' '}] ${escapeHtml(ev.title)}${
              ev.time ? ` — ${escapeHtml(new Date(ev.time).toLocaleString('en-US'))}` : ''
            }</li>`
        )
        .join('')}</ul></section>`
    );
  }
  if (safeLink) {
    sections.push(`<section><h2>Link</h2><p>${escapeHtml(safeLink)}</p></section>`);
  }
  if (card.locations?.length) {
    sections.push(
      `<section><h2>Locations</h2><p>${card.locations
        .map((l) => escapeHtml(l.locationName))
        .join(', ')}</p></section>`
    );
  }
  if (card.tags?.length) {
    sections.push(
      `<p class="tags">${card.tags.map((t) => `#${escapeHtml(t.replace(/^#/, ''))}`).join(' ')}</p>`
    );
  }

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; line-height: 1.55; margin: 0; padding: 0; }
  .meta { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 10px; }
  h1 { font-size: 28px; line-height: 1.2; margin: 0 0 18px; font-weight: 600; color: #09090b; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.1em; color: #52525b; margin: 22px 0 8px; }
  p, li { font-size: 14px; color: #1f2937; margin: 0 0 8px; }
  .pre { white-space: pre-wrap; }
  ul { margin: 0; padding-left: 18px; }
  .media { margin: 16px 0; }
  .media img { max-width: 100%; max-height: 360px; border-radius: 12px; object-fit: contain; }
  .tags { margin-top: 22px; font-family: ui-monospace, monospace; font-size: 12px; color: #52525b; }
</style>
</head>
<body>
  <div class="meta">${escapeHtml(card.type)} &middot; ${created} &middot; Essential Space</div>
  <h1>${title}</h1>
  ${sections.join('\n')}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  let printed = false;
  const runPrint = () => {
    if (printed) return;
    printed = true;
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };

  iframe.onload = runPrint;
  window.setTimeout(runPrint, 350);
}
