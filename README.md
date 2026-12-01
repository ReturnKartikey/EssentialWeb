# Essential Space — Web Companion

A monochrome desktop web companion for Nothing Phone's **Essential Space**, mirroring captures across phone and desktop through Nothing Cloud while preserving offline access via IndexedDB (`Dexie`).

Built with **Next.js 16 App Router**, **React 19**, **Tailwind CSS v4**, **Dexie**, and **Jose**, styled with the **Essential Monochrome** design system (`#000000` OLED canvas, `#1C1C1E` surface cards, `Space Grotesk`, `Newsreader`, `Inter`, `NDot57`, `NType82`, and `NType82Headline`).

---

## Key Features

- **Nothing Account Authentication**:
  - Email + Password / Nothing OS 2FA OTP (`POST /api/auth/login`) with stateless encrypted OTP session fallback for serverless deployments
  - Direct Nothing JWT (`id_token` + optional `refreshToken`) handoff (`public/nothing-sync.user.js` or `/login?token=...`)
  - Isolated **Demo Mode** (`action: 'demo'`) running strictly locally with seeded captures and zero Nothing Cloud traffic
- **Synchronized Workspace Views**:
  - **Library**: Collections grid (`COLLECTIONS`), source/type filters (`All`, `Notes`, `Screenshots`, `Camera`, `Voice`, `Links`, `Tasks`) plus **synced phone `#tag` filter pills** with live counts, sorting, 4-column responsive masonry grid, and multi-select bulk actions
  - **For You**: Event horizon headline, horizontal Events carousel, interactive Tasks checklist with urgent timestamps, and local suggestion grouping
  - **Global Search (`⌘K` / `/`)**: Live indexing across titles, summaries, note bodies, voice transcripts, `#tags`, links, tasks, locations, and collections with keyboard navigation (`↑`, `↓`, `↵`, `ESC`) and recent search history
  - **Note & Capture Detail**: Split sticky media/metadata view, fullscreen zoom/pan image viewer (`Inspect`), interactive voice memo waveform scrubber (`-10s` / Play / `+10s` + highlight moments), transcripts, inline editing with tag/event management, share/download, and Add to Collection sheet
  - **Capture & Task Creation**: Text notes, image/screenshot drag-drop & paste (`Ctrl+V` → client-side WebP conversion), microphone voice recording / audio upload, URL previews (`/api/link-preview`), and task/event composer (`T`)
  - **Trash & Recovery**: Soft-delete restore, permanent deletion confirmations, cleanup preferences, and local media cache sizing
  - **Account, Settings & Privacy**: AI analysis language selection, polling interval controls (`5s` / `10s` / `15s` / `30s` / `60s` / Manual), personal info session profile editor, **Essential Web Privacy** (`Privacy Policy`, `Cookie Policy`, `Terms`, `GitHub`), and full cache-wiping sign-out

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
2. **Progressive Page-1 Render**: Fetches Page 1 of active cards and Collections in parallel, signs Page 1 media right away, and commits immediately to IndexedDB (`onProgress`) while remaining active pages and Trash (checked on a 2-minute cadence or forced manual sync) complete in the background. Recent image/voice assets pre-cache in parallel batches of 4.
3. **Conflict Safety**: Edits track `baseUpdateTime`. Both pull reconciliation (`reconcileCardsWithRemote`) and Nothing Cloud `300007` responses preserve conflicting edits side-by-side (`Keep phone version`, `Keep both`, or `Overwrite cloud with web edit`) rather than silently clobbering newer phone changes.
4. **Sync Triggers**: Immediate push on mutation, configurable background polling while the tab is visible (`5s` / `10s` / `15s` / `30s` / `60s`), window `focus` and `visibilitychange`, browser `online`, manual `Sync`, and cross-tab `BroadcastChannel` updates.

---

## Security Architecture

- **Server-Side Token Ownership**: Nothing access tokens and refresh tokens are sealed inside a signed `HS256` `HttpOnly` cookie (`nothing_session`). Raw JWTs are never persisted in `IndexedDB` or `localStorage`, nor returned in `/api/auth/login` or `/api/auth/session` JSON responses. Pending 2FA/OTP authflow state uses an `AES-256-GCM` encrypted `HttpOnly` cookie (`nothing_otp_flow`).
- **Enforced Middleware Verification (`src/proxy.ts`)**: Requires `SESSION_SECRET` (at least 16 characters) in the environment and rejects unverified cookies cleanly.
- **HTTP Security Headers (`next.config.ts`)**: Sends `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- **Login & OTP Rate Limiting (`src/app/api/auth/login/route.ts`)**: Per-IP / per-session sliding-window throttling (`429` + `Retry-After`) protects Nothing Cloud auth endpoints from brute-force bursts.
- **Same-Origin Proxy (`src/app/api/proxy/route.ts`) & Hardened Worker (`worker/`)**: Strictly allowlists Nothing/Firebase/GCS HTTPS hosts, verifies same-origin headers (`verifySameOrigin` / `verifyWorkerOrigin`), injects `Authorization` server-side, disables upstream redirects (`redirect: 'manual'`), and handles transparent token refresh when `refreshToken` is present.
- **SSRF Protection (`src/app/api/link-preview/route.ts`)**: Blocks `localhost`, loopback, link-local metadata (`169.254.169.254`), private IPv4/CIDR, integer/hex IPs, IPv6 ULA/link-local/IPv4-mapped bypasses (`::ffff:127.0.0.1`), and unsafe redirect hops.
- **Session Hygiene**: `Sign out` deletes the server cookie, wipes temporary server storage, clears all Dexie IndexedDB tables (`cards`, `collections`, `auth`, `meta`, `syncQueue`, `mediaCache`, `dismissedSuggestions`), and clears user preference keys in `localStorage`.

---

## Setup & Commands

### Prerequisites
- **Node.js 22+** (uses `--experimental-strip-types` for native TypeScript unit tests)
- **npm 10+**

### 1. Install Dependencies & Configure Environment
```bash
npm install
cp .env.example .env.local
```
Set these **required** environment variables in `.env.local` (and in your hosting provider's dashboard):
- `SESSION_SECRET`: 32–64+ random hex characters (`openssl rand -hex 32`)
- `NOTHING_DEVICE_API_KEY`: Nothing Account device app-signing key (required for Email/Password/OTP login & token refresh)
- `NOTHING_API_KEY`: Nothing Essential Space Cloud API key (required for cloud card sync & proxy requests)

### 2. Development Mode
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 3. Production Build & Start
```bash
npm run build
npm start
```

### 4. Automated Checks (`tsc`, ESLint, Unit Tests & Playwright E2E)
```bash
npx tsc --noEmit
npm run lint
npm test
npm run test:e2e
```

### 5. Deploying to Vercel
1. Import this repository in [vercel.com/new](https://vercel.com/new) (Framework Preset: **Next.js**).
2. Add `SESSION_SECRET`, `NOTHING_DEVICE_API_KEY`, and `NOTHING_API_KEY` under **Project Settings → Environment Variables**.
3. Deploy from `master`.

### 6. Docker Deployment
```bash
docker compose up -d --build
```
Provide `SESSION_SECRET`, `NOTHING_DEVICE_API_KEY`, and `NOTHING_API_KEY` in your container environment before deploying.

---

## Known Nothing Cloud API Limitations

Due to Nothing Technology not publishing an official third-party Essential Space SDK/API, the integration has these boundaries:
1. **No Webhooks or Push Subscriptions**: Phone-to-cloud updates appear on the web via polling (`5s`–`60s`), window `focus` / `visibilitychange`, `online` events, or manual `Sync`.
2. **No `since` / Cursor Incremental Feed**: `/storage/card/v1/list` and `/storage/restore/v1/list` return full paginated pages; delta reconciliation happens client-side via timestamps and payload diffing.
3. **Expiring Media Signed URLs**: Media URLs from `/storage/card/v1/files` carry temporary GCS signatures. Images and voice recordings are cached locally in IndexedDB and automatically re-signed on error when online.
4. **Device/OS-Only Settings**: Features such as on-device Essential Memory indexing, Whisper monthly transcription quotas, and Android OS Google Calendar binding are managed locally inside Nothing OS and are not exposed to web APIs.

---

## License

Licensed under the **Elastic License 2.0 (ELv2)** — see [`LICENSE`](LICENSE) for full terms.
