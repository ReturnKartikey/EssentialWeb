import type { Card, Collection } from '@/types';

const now = Date.now();
const min = 60 * 1000;
const hour = 60 * min;
const day = 24 * hour;

export const DEMO_USER_ID = 'demo-local-user';

export const DEMO_COLLECTIONS: Collection[] = [
  {
    collectionId: 'demo-col-goa',
    userId: DEMO_USER_ID,
    name: 'Trips & Goa',
    color: '#F4F4F4',
    updateTime: now - 2 * hour,
    cardCount: 2,
  },
  {
    collectionId: 'demo-col-design',
    userId: DEMO_USER_ID,
    name: 'Nothing Design',
    color: '#8E8E93',
    updateTime: now - 1 * day,
    cardCount: 3,
  },
  {
    collectionId: 'demo-col-daily',
    userId: DEMO_USER_ID,
    name: 'Daily Journal',
    color: '#636366',
    updateTime: now - 3 * day,
    cardCount: 2,
  },
];

function createDemoSvgDataUrl(
  title: string,
  subtitle: string,
  accent: string,
  pattern: 'poster' | 'espresso' | 'receipt' | 'architecture'
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const decor =
    pattern === 'poster'
      ? `<circle cx="380" cy="210" r="145" fill="${accent}" opacity="0.22"/><circle cx="380" cy="210" r="95" fill="none" stroke="#F4F4F4" stroke-dasharray="4 8" stroke-width="2"/><text x="48" y="340" fill="#F4F4F4" font-family="monospace" font-size="22" letter-spacing="4">VAGATOR // GOA</text>`
      : pattern === 'espresso'
        ? `<circle cx="240" cy="210" r="110" fill="#2C2C2E" stroke="#48484A" stroke-width="3"/><circle cx="240" cy="210" r="76" fill="#121214"/><circle cx="240" cy="210" r="52" fill="#8E6C48" opacity="0.45"/><path d="M180 420 h220" stroke="#48484A" stroke-dasharray="3 6" stroke-width="2"/>`
        : pattern === 'receipt'
          ? `<rect x="70" y="90" width="340" height="320" rx="16" fill="#242426" stroke="#3A3A3C"/><line x1="100" y1="160" x2="380" y2="160" stroke="#3A3A3C" stroke-dasharray="4 4"/><text x="100" y="235" fill="#F4F4F4" font-family="monospace" font-size="28">+ ₹44 CASHBACK</text><text x="100" y="275" fill="#8E8E93" font-family="monospace" font-size="14">UPI REF #ES-492019</text>`
          : `<rect x="64" y="88" width="160" height="220" rx="14" fill="#2C2C2E"/><rect x="244" y="88" width="172" height="102" rx="14" fill="#242426" stroke="#48484A"/><rect x="244" y="206" width="172" height="102" rx="14" fill="#1F1F21" stroke="${accent}" stroke-opacity="0.5"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480"><rect width="480" height="480" fill="#161618"/><g opacity="0.25">${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="${i * 40}" x2="480" y2="${i * 40}" stroke="#2C2C2E"/>`).join('')}</g>${decor}<text x="48" y="64" fill="#8E8E93" font-family="monospace" font-size="13" letter-spacing="2">ESSENTIAL CAPTURE</text><text x="48" y="405" fill="#F4F4F4" font-family="sans-serif" font-size="24" font-weight="600">${esc(title)}</text><text x="48" y="438" fill="#8E8E93" font-family="monospace" font-size="14">${esc(subtitle)}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Generates an interactive playable silent/ambient Web Audio WAV Blob for the Demo Voice Memo
 * so browser audio playback, scrubbing, and waveform inspection work genuinely offline.
 */
export function createDemoVoiceWavBlob(durationSec = 14): Blob {
  const sampleRate = 8000;
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const pulse = Math.sin(t * Math.PI * 0.5) * 0.5 + 0.5;
    const tone =
      (Math.sin(2 * Math.PI * 220 * t) * 0.45 +
        Math.sin(2 * Math.PI * 330 * t) * 0.3 +
        Math.sin(2 * Math.PI * 440 * t) * 0.15) *
      pulse *
      0.16;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, tone)) * 32767, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export const DEMO_CARDS: Card[] = [
  {
    cardId: 'demo-card-home-festival',
    userId: DEMO_USER_ID,
    type: 'IMAGE',
    title: 'Home Festival in Vagator, Goa',
    summary:
      'Independent music, spatial sound installations, and architectural showcases on the coastal ridge.',
    content:
      'Captured poster from Essential Key double-press. VIP pass barcode stored locally; check ferry schedule from Panaji before 15:00.',
    imageUrl: createDemoSvgDataUrl('Home Festival', 'Dec 12 • Vagator Ridge, Goa', '#E5252A', 'poster'),
    captureFrom: 'screenshot',
    tags: ['goa', 'music', 'tickets'],
    collectionId: 'demo-col-goa',
    collectionIds: ['demo-col-goa'],
    collectionName: 'Trips & Goa',
    targetState: 0,
    createTime: now - 3 * hour,
    updateTime: now - 2 * hour,
    locations: [
      {
        locationName: 'Vagator, Goa, India',
        locationUrl: 'https://maps.google.com/?q=Vagator+Goa+India',
      },
    ],
    infoExtract: [
      { title: 'Venue', value: 'Vagator Hilltop Ridge, Goa' },
      { title: 'Pass Tier', value: 'All-Access Wristband #A-409' },
      { title: 'Gate Opens', value: '4:00 PM IST' },
    ],
    events: [
      {
        eventId: 'demo-evt-home-fest',
        cardId: 'demo-card-home-festival',
        title: 'Home Festival in Vagator, Goa',
        content: 'Coastal sound art & live sets',
        check: 0,
        time: now + 2 * day + 6 * hour,
        isPotentialReminder: true,
      },
      {
        eventId: 'demo-todo-tickets',
        cardId: 'demo-card-home-festival',
        title: 'Confirm wristband & hotel shuttle pickup before flight',
        check: 0,
        time: now + 18 * hour,
        isPotentialReminder: true,
      },
    ],
  },
  {
    cardId: 'demo-card-roastery',
    userId: DEMO_USER_ID,
    type: 'IMAGE',
    title: 'Roastery — Rs. 44 Instant Cashback',
    summary:
      'WhatsApp confirmation from Third Wave Roastery: Rs. 44 cashback credited toward your next bean order.',
    content:
      'Redeemable at Indiranagar or online checkout using registered mobile number before next Friday.',
    imageUrl: createDemoSvgDataUrl('Third Wave Cashback', 'UPI Ref #ES-492019', '#E5252A', 'receipt'),
    captureFrom: 'whatsapp',
    tags: ['coffee', 'cashback', 'receipt'],
    collectionId: 'demo-col-daily',
    collectionIds: ['demo-col-daily'],
    collectionName: 'Daily Journal',
    targetState: 0,
    createTime: now - 8 * hour,
    updateTime: now - 5 * hour,
    bulletPointsTitle: 'Key details',
    bulletPoints: [
      'Rs. 44 cashback verified on UPI Ref #ES-492019',
      'Applies automatically on orders above Rs. 299',
      'Expires on Sunday midnight',
    ],
    events: [
      {
        eventId: 'demo-todo-cashback',
        cardId: 'demo-card-roastery',
        title: 'Redeem Rs. 44 cashback at Roastery checkout',
        check: 0,
        time: now + 3 * hour,
        isPotentialReminder: true,
      },
    ],
  },
  {
    cardId: 'demo-card-voice-standup',
    userId: DEMO_USER_ID,
    type: 'AUDIO',
    title: 'Design Critique — Monochrome Hardware Rhythm',
    summary:
      'Quick voice memo after reviewing Nothing OS 3.5 spacing, 1px hairline separation, and Newsreader editorial titles.',
    captureFrom: 'recording',
    tags: ['design', 'voice-memo', 'monochrome'],
    collectionId: 'demo-col-design',
    collectionIds: ['demo-col-design'],
    collectionName: 'Nothing Design',
    targetState: 0,
    createTime: now - 16 * hour,
    updateTime: now - 12 * hour,
    audio: {
      duration: 14,
      highlightTimestamps: [3, 9],
      transcript:
        '00:00 — Keep the canvas pure OLED black with 1c1c1e bento modules.\n00:03 — Highlighted: Red dot accent is reserved strictly for urgent due dates and live sync states.\n00:09 — Highlighted: Pair Space Grotesk headlines with Newsreader only inside long-form note detail summaries.\n00:13 — Ship full two-way conflict alerts so phone captures never get silently overwritten.',
    },
    bulletPointsTitle: 'Action items',
    bulletPoints: [
      'Verify contrast ratios for #8E8E93 secondary metadata on #1C1C1E',
      'Keep hover transforms hardware-accelerated with scale(0.98) press feel',
      'Audit offline queue replay after Airplane Mode reconnect',
    ],
    events: [
      {
        eventId: 'demo-todo-monochrome-spec',
        cardId: 'demo-card-voice-standup',
        title: 'Finalize Essential Monochrome typography audit',
        check: 1,
        time: now - 2 * hour,
      },
      {
        eventId: 'demo-todo-offline-test',
        cardId: 'demo-card-voice-standup',
        title: 'Verify two-way Phone <-> Web sync reconciliation',
        check: 0,
        time: now + 1 * day,
      },
    ],
  },
  {
    cardId: 'demo-card-safar',
    userId: DEMO_USER_ID,
    type: 'LINK',
    title: 'Safar Time — Quiet Transit & Ferry Routes',
    summary:
      'Minimalist coastal ferry and Konkan rail route planner bookmarked for the Goa trip.',
    content: 'Check morning departure timings between Panaji jetty and Aguada.',
    captureFrom: 'share_sheet',
    tags: ['travel', 'ferry', 'goa'],
    collectionId: 'demo-col-goa',
    collectionIds: ['demo-col-goa'],
    collectionName: 'Trips & Goa',
    targetState: 0,
    createTime: now - 1 * day - 4 * hour,
    updateTime: now - 1 * day,
    link: {
      url: 'https://nothing.tech',
      title: 'Safar Time — Coastal Transit Timetables',
      domain: 'nothing.tech',
      siteName: 'Safar Transit',
      description: 'Live ferry docks, baggage rules, and quiet hours timetable.',
    },
  },
  {
    cardId: 'demo-card-ethiopian-coffee',
    userId: DEMO_USER_ID,
    type: 'IMAGE',
    title: 'Ethiopian Single Origin — Washed Yirgacheffe',
    summary:
      'Bergamot, jasmine, and white peach notes. Dialed at 93°C, 1:16 ratio, 2:45 total brew time.',
    content: '15g coffee : 240g water. Bloom 45g for 35 seconds with gentle swirl.',
    imageUrl: createDemoSvgDataUrl('Yirgacheffe', '93°C • 1:16 • 2:45 Brew', '#8E8E93', 'espresso'),
    captureFrom: 'camera',
    tags: ['espresso', 'recipe', 'coffee'],
    collectionId: 'demo-col-daily',
    collectionIds: ['demo-col-daily'],
    collectionName: 'Daily Journal',
    targetState: 0,
    createTime: now - 2 * day,
    updateTime: now - 2 * day + 2 * hour,
    infoExtract: [
      { title: 'Dose / Yield', value: '15g in -> 240g water' },
      { title: 'Grind', value: 'Comandante 24 clicks' },
      { title: 'Water Temp', value: '93°C (soft mineral)' },
    ],
  },
  {
    cardId: 'demo-card-discord-system',
    userId: DEMO_USER_ID,
    type: 'TEXT',
    title: 'Spatial Grid & Dot-Matrix Semantics',
    summary:
      'Notes from Nothing Community architecture thread on tactile glyph restraint and 4-column bento masonry.',
    content:
      'Avoid multi-stop gradients on OLED surfaces. Let 1px #2C2C2E borders and subtle elevation differentiate layered panels. Floating dock stays anchored center-bottom with spring ease-out.',
    imageUrl: createDemoSvgDataUrl('Spatial Grid Spec', '4-Col Masonry • 28px Radius', '#F4F4F4', 'architecture'),
    captureFrom: 'note',
    tags: ['architecture', 'ui-spec', 'tokens'],
    collectionId: 'demo-col-design',
    collectionIds: ['demo-col-design'],
    collectionName: 'Nothing Design',
    targetState: 0,
    createTime: now - 3 * day,
    updateTime: now - 2 * day,
    mainTopics: [
      {
        title: 'Motion Curves',
        content: 'Default cubic-bezier(0.16, 1, 0.3, 1) capped under 250ms; never animate width or height.',
      },
      {
        title: 'Tabular Alignment',
        content: 'Timestamps, sync counters, and keycap pills use Space Mono + tabular-nums.',
      },
    ],
  },
  {
    cardId: 'demo-card-trashed-draft',
    userId: DEMO_USER_ID,
    type: 'TEXT',
    title: 'Old Airport Taxi Quote (Archived)',
    summary: 'Outdated cab fare estimate from previous flight — kept in Trash for 28 days.',
    content: 'Terminal 2 prepaid booth estimate: Rs. 1,150. Already booked airport express instead.',
    captureFrom: 'clipboard',
    tags: ['archived'],
    targetState: 1, // In Trash
    createTime: now - 5 * day,
    updateTime: now - 2 * day,
  },
];
