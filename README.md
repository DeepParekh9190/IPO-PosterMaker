# 📈 IPO Poster Maker

Turn live IPO listings into share-ready poster cards — price band, lot size, GMP and a scannable QR code, exported as an image.

**[Live demo →](https://ipo-poster-maker.vercel.app)** · [Report a bug](https://github.com/DeepParekh9190/IPO-PosterMaker/issues)

![Next.js](https://img.shields.io/badge/Next.js-App_Router-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Deployed on Vercel](https://img.shields.io/badge/Vercel-deployed-black?logo=vercel&logoColor=white)

---

## Why

IPO content creators post the same numbers every week by hand: price band, lot size, GMP, dates. This app pulls the current IPO list, normalises it, and renders a branded poster card you can download and post in one click.

## Features

- **Live IPO feed with automatic verification** — server-side route (`app/api/ipos`) checks the primary feed (IPO Premium) against IPO Watch and NSE on a short interval, merges missing IPOs and fills GMP / lot / date gaps into a typed `Ipo` model. If the primary platform fails or stops showing active IPOs, fallback platforms are used automatically.
- **Client-side auto recovery** — the page re-checks every 60 seconds and forces a fresh multi-platform fetch if no IPOs are displayed while any platform reports active issues.
- **Admin panel** (`/admin`) — sign in to reset all platform caches and source state, re-fetch and show every currently active IPO, and see per-platform health.
- **Admin GMP toggle** — switch whether GMP is visible to all visitors on IPO cards, poster cards and copy templates. Changes apply within 30 seconds without a reload.
- **Poster card generator** — renders company logo, name, key numbers and a QR code that points at the source listing.
- **Logo proxy** — `app/api/logo/[id]` serves logos from any of the active platforms through an allowlisted server proxy, avoiding hotlink/CORS breakage.
- **Copy helpers** — pre-built caption text per IPO for quick posting.
- **One-click download** of the finished card.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js (App Router) + React |
| Language | TypeScript |
| Poster + QR | Custom `ShareCard` component, `qrcode-generator` |
| Data | Route handlers normalising and merging three IPO platforms |
| Hosting | Vercel |
| Tests | `node --test` on the normalisation and merge layer |

## How it works

```
lib/sources.ts             adapters: ipopremium, ipowatch, NSE + pure normalisers/merge
lib/feed.ts                cache, automatic health check, fallback chain, reset + snapshot
lib/settings.ts            client GMP visibility setting (.data/admin-settings.json)
lib/admin-auth.ts          password + signed HttpOnly admin session
app/api/ipos/route.ts      merged feed + health report + client settings
app/api/admin/*            login, logout, reset + active IPOs, GMP toggle
app/api/settings/route.ts  public client display settings
app/admin/page.tsx         admin controls and platform health view
lib/ipos.ts                shared pure types, date/price parsing, logo tokens
components/ShareCard.tsx   poster layout + QR + download
app/api/logo/[id]/route.ts allowlisted logo proxy
```

The mapping in `lib/ipos.ts` and `lib/sources.ts` is deliberately pure so it can be unit-tested without network access — `lib/ipos.test.ts` covers formatting edge cases, source parsers, dedupe/merge and GMP visibility in copy templates.

## Broker SaaS portal (Neon Postgres + Drizzle)

`/portal` is the multi-tenant broker workspace backed by Neon PostgreSQL:

- Tenant-scoped login (`tenants`, `users` with `platform_admin` / `broker` / `sub_broker` roles, scrypt password hashes, signed HttpOnly cookie).
- Shared `ipos` catalogue in Neon synced automatically from the three IPO platforms (`lib/ipo-sync.ts`, `/api/cron/sync`).
- Tenant-isolated client master (`clients`) with single add and CSV import (PAN/UPI validation, duplicate detection, sample CSV download).
- Bidding workspace (`bids`): single bid entry, bulk bid CSV upload/download, lot-size validation, cut-off price support.
- **Official NSE & BSE IPO forms** (`lib/offer-docs.ts`): fetches DRHP, RHP, Final Prospectus, Abridged Prospectus/Advertisement and Basis of Allotment PDFs from NSE's `corporates/offerdocs` and BSE's `Pubissues_IPODRHP_par_ng` feeds, matches them to each IPO by company name, stores the allowlisted links in `ipos.offer_documents`, and exposes them for download in `/portal`.
- One-click **pre-filled broker ASBA / application PDF** generation (`lib/asba-pdf.ts`, `asba_documents`) scoped to the tenant.
- **UPI intent** links (`upi_mandates`): opens a collect request in the client's own UPI app for approval, with status tracking and re-initiation count. Never collects or stores a UPI PIN; automated mandate initiation requires a licensed PSP / sponsor bank with client consent.
- `source_health_logs`, `admin_settings` and `audit_logs` tables for health history and platform settings.

**Drizzle CLI commands**

```bash
npm run db:push       # sync lib/schema.ts to Neon (dev)
npm run db:generate   # create a versioned SQL migration in drizzle/
npm run db:migrate    # apply pending migrations via CLI
npm run db:studio     # browse tables in Drizzle Studio
npm run db:seed       # create platform owner + demo broker accounts
```

Seeded accounts (password `ADMIN_PASSWORD`, default `190905`):
- `admin@ipo-studio.local` (`platform_admin`)
- `broker@demo.local` (`broker`, demo tenant "Demo Broking House")

Set `DATABASE_URL` (Neon pooled connection string), `SESSION_SECRET` and `ADMIN_PASSWORD` in `.env.local`. See `.env.example`. Optionally set `CRON_SECRET` and call `/api/cron/sync` with `Authorization: Bearer <CRON_SECRET>` from a cron job to refresh the Neon catalogue every 15 minutes.

## Admin access

Open `/admin`. Copy `.env.example` to `.env.local` and set `ADMIN_PASSWORD` before deploying.

- In local development (`npm run dev`), if `ADMIN_PASSWORD` is unset the password defaults to `190905` (`.env.local` is included for local `npm run start` too).
- In production, admin stays locked until `ADMIN_PASSWORD` is set, so the reset and GMP controls are never publicly exposed.
- An optional `ADMIN_SECRET` can be set to sign the session cookie independently of the password.

The GMP setting and last good IPO snapshot are stored under `.data/`. On serverless hosts that filesystem is ephemeral; mount persistent storage or swap in a KV for cross-instance persistence.

## Run locally

```bash
npm install
npm run dev     # http://localhost:3000  (admin at /admin, password: 190905)
npm test        # normalisation + merge tests
```

## What I'd improve next

- Cache the IPO feed (currently fetched per request) with revalidation to cut upstream calls.
- Move poster rendering to `@vercel/og`/canvas so the export is pixel-perfect across browsers.
- Add a "post directly to X/LinkedIn" step instead of download-then-upload.
