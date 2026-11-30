# Essential Space — Web Companion

A monochrome desktop web companion for Nothing Phone's **Essential Space**, mirroring captures across phone and desktop through Nothing Cloud while preserving offline access via IndexedDB (`Dexie`).

Built with **Next.js 15 App Router** (`output: 'standalone'`), **React 19**, **Tailwind CSS**, **Dexie**, and **Jose**, styled with the **Essential Monochrome** design system (`#000000` OLED canvas, `#1C1C1E` surface cards, `Space Grotesk`, `Newsreader`, `Inter`, `Space Mono`, and `NDot57`).

---

## Key Features

- **Nothing Account Authentication**:
  - Email + Password / Nothing OS 2FA OTP (`POST /api/auth/login`)
  - Direct Nothing JWT (`id_token` + optional `refreshToken`) handoff (`public/nothing-sync.user.js` or `/login?token=...`)
  - Isolated **Demo Mode** (`action: 'demo'`) running strictly locally with seeded captures and zero Nothing Cloud traffic
- **Synchronized Workspace Views**:
  - **Library**: Collections bento grid (`COLLECTIONS`), source/type filters (`All`, `Notes`, `Screenshots`, `Camera`, `Voice`, `Links`, `Tasks`) with counts, sorting, 4-column responsive masonry grid, and multi-select bulk actions
  - **For You**: Event horizon headline, horizontal Events carousel, interactive Tasks checklist with urgent timestamps, and local suggestion grouping
  - **Global Search (`⌘K` / `/`)**: Live indexing across titles, summaries, note bodies, voice transcripts, tags, links, tasks, and collections with keyboard navigation (`↑`, `↓`, `↵`, `ESC`) and recent search history
  - **Note & Capture Detail**: Split sticky media/metadata view, fullscreen zoom/pan image viewer (`Inspect`), interactive voice memo waveform scrubber (`-10s` / Play / `+10s` + highlight moments), transcripts, inline editing with tag/event management, and Add to Collection sheet
  - **Capture & Task Creation**: Text notes, image/screenshot drag-drop & paste (`Ctrl+V` -> client-side WebP conversion), microphone voice recording / audio upload, URL previews (`/api/link-preview`), and task/event composer (`T`)
  - **Trash & Recovery**: Soft-delete restore, permanent deletion confirmations, cleanup preferences, and local media cache sizing
  - **Settings & Profile**: AI analysis language selection, polling interval controls (`15s` / `30s` / `60s` / Manual), personal info session profile editor, and full cache-wiping sign-out

---

## Two-Way Synchronization Architecture

```
  Nothing Phone  <── Encrypted Room Payloads ──>  Nothing Cloud API
                                                        ▲
                                                        │ (/api/proxy w/ HttpOnly JWT)
                                                        ▼
  Web Companion UI  <── Live State / Broadcast ──>  SyncProvider + Dexie IndexedDB
                                                     ├── syncQueue (coalesced FIFO offline ops)
                                                     ├── mediaCache (offline image/audio blobs)
                                                     └── conflict snapshots (300007 / baseUpdateTime)
```

1. **Push-Before-Pull**: Every sync cycle flushes ready operations from IndexedDB `syncQueue` (coalescing duplicate updates, uploading staged offline image/audio blobs to GCS via Firebase custom token first, and applying exponential backoff up to `60s`) before pulling Nothing Cloud state.
2. **Conflict Safety**: Edits track `baseUpdateTime`. Both pull reconciliation (`reconcileCardsWithRemote`) and Nothing Cloud `300007` responses preserve conflicting edits side-by-side (`Keep phone version`, `Keep both`, or `Overwrite cloud with web edit`) rather than silently clobbering newer phone changes.
3. **Sync Triggers**: Immediate push on mutation, configurable background polling while the tab is visible (`15s`/`30s`/`60s`), automatic flush on browser `online`, tab focus (`visibilitychange`), manual `Sync now`, and cross-tab `BroadcastChannel` updates.

---

## Security Architecture

- **Server-Side Token Ownership**: Nothing access tokens and refresh tokens are sealed inside a signed `HS256` `HttpOnly` cookie (`nothing_session`). Raw JWTs are never persisted in `IndexedDB` or `localStorage`, nor returned in `/api/auth/login` or `/api/auth/session` JSON responses.
- **Same-Origin Proxy (`src/app/api/proxy/route.ts`)**: Strictly allowlists Nothing/Firebase/GCS HTTPS hosts, verifies same-origin headers on mutations (`verifySameOrigin`), injects `Authorization: Bearer` server-side, and handles transparent token refresh when `refreshToken` is present.
- **SSRF Protection (`src/app/api/link-preview/route.ts`)**: Blocks `localhost`, loopback, link-local metadata (`169.254.169.254`), private IPv4/CIDR, integer/hex IPs, IPv6 ULA/link-local/IPv4-mapped bypasses (`::ffff:127.0.0.1`), and cross-host unsafe redirects.
- **XSS Sanitization**: Card links validate strictly `http:` / `https:` before rendering clickable anchors.
- **Session Hygiene**: `Sign out` deletes the server cookie, wipes temporary server storage, clears all Dexie IndexedDB tables (`cards`, `collections`, `auth`, `meta`, `syncQueue`, `mediaCache`, `dismissedSuggestions`), and clears user preference keys in `localStorage`.

---

## Setup & Exact Commands

### Prerequisites
- **Node.js 22+** (tested on Node `v24.14.0`, uses `--experimental-strip-types` for native TypeScript unit tests)
- **npm 10+**

### 1. Install Dependencies & Configure Environment
```bash
npm install
cp .env.example .env.local
```
Set a strong `SESSION_SECRET` in `.env.local` (recommended for production so Edge middleware verifies sessions directly). If omitted locally, the Node runtime auto-generates an instance secret inside gitignored `data/.session_secret`.

### 2. Development Mode
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 3. Production Build & Standalone Start
```bash
npm run build
npm start
```
`postbuild` automatically copies `.next/static` and `public/` into `.next/standalone` so `node .next/standalone/server.js` serves every route, font, and icon cleanly.

### 4. Automated Unit Tests & Typecheck
```bash
npm test
npx tsc --noEmit
```

### 5. Docker Deployment
```bash
docker compose up -d --build
```
Provide `SESSION_SECRET` in your environment before deploying in production.

---

## Known Nothing Cloud API Limitations

Due to Nothing Technology not publishing an official third-party Essential Space SDK/API, the verified integration has these boundaries:
1. **No Webhooks or Push Subscriptions**: Phone-to-cloud updates appear on the web via polling (`15s`–`60s`), tab focus (`visibilitychange`), `online` events, or manual `Sync now`.
2. **No `since` / Cursor Incremental Feed**: `/storage/card/v1/list` and `/storage/restore/v1/list` return full paginated pages; delta reconciliation happens client-side via timestamps and payload diffing.
3. **Expiring Media Signed URLs**: Media URLs from `/storage/card/v1/files` carry temporary GCS signatures. Images and voice recordings are cached locally in IndexedDB and automatically re-signed on error when online.
4. **Device/OS-Only Settings**: Features such as on-device Essential Memory indexing, Whisper monthly transcription quotas, and Android OS Google Calendar binding are managed locally inside Nothing OS and are not exposed to web APIs.
5. **Account/Device Verification**: Actual live cloud synchronization and physical Nothing Phone propagation depend on authenticating with real Nothing account credentials against Nothing Cloud endpoints.
