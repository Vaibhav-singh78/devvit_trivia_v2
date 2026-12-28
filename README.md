# chronicle-shift

A quiz game for Reddit built on [Devvit](https://developers.reddit.com/) —
domains → question sets → timed questions, a rolling Daily Mix, streaks and a
per-installation leaderboard, plus a Contribute flow for user-authored content.

- **Frontend**: React 19 + Tailwind CSS 4 + Vite (inline `splash.html`, expanded `game.html`)
- **Backend**: Hono server in the Devvit serverless environment (`src/server`)
- **Storage**: Devvit Redis (installation-scoped content caches and user data)
- **Content**: external quiz-content service (Supabase Edge Functions) — see *Fetch Domains* below

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Playtest — builds, installs to `chronicle_shift_dev`, live-reloads, streams logs |
| `npm run build` | Build client + server bundles |
| `npm run deploy` | Type-check + lint + `devvit upload` (owner-only version) |
| `npm run launch` | `deploy` + `devvit publish` (submits for Reddit review) |
| `npm run login` | Log the CLI into Reddit |
| `npm run test:types` | TypeScript project build check |
| `npm run test:unit` | Pure-function tests (`src/**/*.test.ts`) |
| `npm run lint` | ESLint over `src/**` |

## Configuration

The app reads four server-side values, in order: process env (playtesting only,
via `.env` — copy `.env.example`) → Devvit app settings (production):

| Setting | Secret | Purpose |
| --- | --- | --- |
| `rdbmsApiBase` | no | Base URL of the quiz-content service (default: production) |
| `rdbmsApiToken` | **yes** | Shared Bearer token — set with `npx devvit settings set rdbmsApiToken` (requires one playtest installation first) |
| `appDomainId` | no | Domain id sent as a query parameter on every request — `npx devvit settings set appDomainId` |
| `publishableKey` | no | Supabase publishable key sent as the `apikey` header — `npx devvit settings set publishableKey` |

## Content

- `seed.sql` — loads the seed dataset (2 roots + 2 sub-domains, 3 sets,
  11 questions) into the content service. **Run it before playtesting** or
  the app reports "No domains available".
- The app server pulls metadata (domains/sets) from the service every 12 h
  (`content-sync` scheduler task) and lazily caches questions for 24 h.

## Fetch Domains

The following domains are requested for this app:

- `gqeavtismavgozppqxpi.supabase.co` — Quiz-content service (Supabase Edge
  Functions). Required for the game's content library (domains, question sets,
  questions): the Devvit server fetches it over HTTPS to populate the Redis
  caches and serve `/api/init`, `/api/sets`, `/api/questions` and the 12 h
  sync. The exact hostname (no wildcard) is declared in `devvit.json` under
  `permissions.http.domains`.
**How**: server-side only (`src/server/Repo/source.ts`). Requests carry an
`Authorization: Bearer <token>` header, an `apikey: <publishable key>`
header, and the domain-id query parameter. **No user data is sent** — only
content ids are requested. The webview/client can never reach this host; it
only calls the app's own `/api/*` routes.

**Legal**: [Privacy Policy](docs/privacy-policy.md) ·
[Terms & Conditions](docs/terms-and-conditions.md) — publish both (e.g.
GitHub Pages) and add the hosted URLs to the app details form; Reddit
requires them for domain review of any app using `fetch`.

## Launch checklist

1. `seed.sql` loaded, `rdbmsApiToken` set, playtest verified (`npm run dev`)
2. Domain allow-list review (1–2 business days after playtest/upload)
3. Publish `docs/privacy-policy.md` + `docs/terms-and-conditions.md` and add
   both hosted URLs to the app details form (required for any app using
   `fetch` — part of domain review)
4. `git init` + commit before `npm run launch` (source is bundled for review)
