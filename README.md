# Essential Space — Web Companion

A monochrome desktop web companion for Nothing Phone's **Essential Space**. It syncs your notes, screenshots, voice memos, collections, events, and tasks with Nothing Cloud while keeping everything available offline in IndexedDB.

**Live App**: [https://essential-space-web.vercel.app](https://essential-space-web.vercel.app)

---

## Screenshots

![Essential Space Web sign-in screen with floating blurred card backdrop](docs/screenshots/login.png)

| Library & Collections | For You (Events & Tasks) |
| --- | --- |
| ![Library view with collections, synced phone tag pills, masonry grid, and translucent dock](docs/screenshots/library.jpg) | ![For You view with upcoming events carousel and interactive tasks](docs/screenshots/for-you.jpg) |

| Global Search (`⌘K` / `/`) | Account, Sync & Privacy |
| --- | --- |
| ![Global Search overlay with filter pills and suggested topics](docs/screenshots/search.png) | ![Account screen with Cloud Sync, Settings, Trash, and Essential Web Privacy](docs/screenshots/account.png) |

---

## Features

- **Library & Collections**: Filter by Notes, Screenshots, Voice, Links, Tasks, or synced phone `#tags`, switch between Grid and List layouts, and organize captures into collections.
- **For You**: Upcoming events carousel, interactive task checklist with undo, and quick collection suggestions.
- **Global Search (`⌘K` / `/`)**: Instant local search across titles, summaries, transcripts, tags, links, tasks, and locations.
- **Note & Media Workspace**: Image zoom viewer, voice memo player with waveform & transcripts, inline editing, tag/event management, and export to **Image**, **PDF**, or **Markdown**.
- **Create & Capture**: Add notes, paste or drop images, record voice memos, save links with OpenGraph previews, and create tasks.
- **Offline-First Sync**: Works offline with queued mutations and locally cached media, automatically syncing when online.

---

## Architecture

```mermaid
flowchart LR
  Phone["Nothing Phone"] <-->|Encrypted Room Sync| Cloud["Nothing Cloud & Storage"]
  Cloud <-->|HTTPS + Signed Tokens| Proxy["Next.js Server (/api/proxy & /api/auth)"]
  Proxy <-->|HttpOnly Session Cookie| Browser["Web UI (React + SyncProvider)"]
  Browser <-->|Offline Cache & Queue| DB["IndexedDB (Dexie)"]
```

- **Local-First UI**: Captures, collections, and media blobs are cached in IndexedDB (`Dexie`) so views load immediately and work offline.
- **Push-Before-Pull Sync**: Queued local edits flush to Nothing Cloud before pulling updates, with conflict detection to avoid overwriting phone edits.
- **Smart Media Caching**: Reuses valid signed URLs and caches images/audio locally in batches.
- **Server Auth & Proxy**: Next.js API routes verify identity, keep tokens server-side in `HttpOnly` cookies, and handle automatic token refresh.

---

## Security Overview

- **Server-Side Sessions**: Nothing tokens stay inside signed `HS256` `HttpOnly` cookies (`nothing_session`), never stored in `localStorage` or browser JS.
- **Strict Proxy & SSRF Checks**: `/api/proxy` allows HTTPS-only Nothing/Firebase hosts with timeouts and payload limits; `/api/link-preview` blocks private/local IPs and DNS-rebinding targets.
- **CSRF & Headers**: Same-origin checks protect mutating routes, alongside CSP, `X-Frame-Options: DENY`, `nosniff`, and production HSTS.
- **Rate Limiting & Safe Errors**: Login and OTP verification are rate-limited, demo mode is disabled in production by default, and sign-out wipes cookies and local IndexedDB data.

---

## Quick Start

**Requirements:** Node.js 22+ and npm 10+

```bash
npm install
cp .env.example .env.local
```

Add the required environment variables in `.env.local`:

| Variable | Purpose |
| --- | --- |
| `SESSION_SECRET` | Random 32+ byte secret (`openssl rand -hex 32`) |
| `NOTHING_DEVICE_API_KEY` | Nothing Account device signing key (login & token refresh) |
| `NOTHING_API_KEY` | Nothing Essential Space Cloud API key (card sync) |
| `ALLOW_DEMO_LOGIN` *(optional)* | Set `true` only if enabling Demo Mode in production |

Run locally:

```bash
npm run dev       # http://localhost:3000
```

Build & test:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run test:e2e
```

Deploy via **Vercel** (`Next.js` preset, set env vars in Project Settings) or **Docker** (`docker compose up -d --build`).

---

## License

Source code in this repository is licensed under the **Apache License 2.0** — see [`LICENSE`](LICENSE) for full terms.

- **Third-Party Trademarks & Brand Fonts**: [`LICENSE`](LICENSE) applies to source code only. Nothing trademarks, APIs, and proprietary Nothing font files (`public/fonts/Ndot57Caps-Regular.otf`, `public/fonts/NType82-Regular.otf`, and `public/fonts/NType82-Headline.otf`) belong to Nothing Technology Ltd. and are not covered by Apache 2.0.
- **Icon Font**: `public/fonts/MaterialSymbolsOutlined.woff2` is bundled from Google Material Symbols under the Apache License 2.0.
