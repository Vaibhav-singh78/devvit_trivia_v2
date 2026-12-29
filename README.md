# chronicle-shift

A quiz game for Reddit built on [Devvit](https://developers.reddit.com/) —
domains → question sets → timed questions, a rolling Daily Mix, streaks and a
per-installation leaderboard, plus a Contribute flow for user-authored content.

- **Frontend**: React 19 + Tailwind CSS 4 + Vite (inline `splash.html`, expanded `game.html`)
- **Backend**: Hono server in the Devvit serverless environment (`src/server`)
- **Storage**: Devvit Redis (installation-scoped content caches, user-authored content and user data)
- **Content**: external quiz-content service (Supabase Edge Functions) — see *Fetch Domains* below

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Playtest — builds, installs to `chronicle_shift_dev`, live-reloads, streams logs |
| `npm run build` | Build client + server bundles |
| `npm run prettier` | Format with Prettier |
| `npm run deploy` | Type-check + lint + `devvit upload` (owner-only version) |
| `npm run launch` | `deploy` + `devvit publish` (submits for Reddit review) |
| `npm run login` | Log the CLI into Reddit |
| `npm run test:types` | TypeScript project build check |
| `npm run test:unit` | Pure-function tests (`src/**/*.test.ts`) |
| `npm run lint` | ESLint over `src/**` |

## Configuration

The app reads four server-side values, in order: Devvit app settings
(production) → process env (playtesting-only fallback, ignored when
`NODE_ENV=production`; via `.env` — copy `.env.example`):

| Setting | Secret | Purpose |
| --- | --- | --- |
| `rdbmsApiBase` | no | Base URL of the quiz-content service (default: production) |
| `rdbmsApiToken` | **yes** | Shared Bearer token — set with `npx devvit settings set rdbmsApiToken` (requires one playtest installation first) |
| `appDomainId` | no | Numeric id of the parent domain whose children are listed as the app's top-level domains; `0` lists root domains — `npx devvit settings set appDomainId` |
| `publishableKey` | no | Supabase publishable key sent as the `apikey` header — `npx devvit settings set publishableKey` |

## Content

- `seed.sql` — loads the seed dataset (2 roots + 2 sub-domains, 3 sets,
  11 questions) into the content service when the service is available.
- **Always-on seed fallback**: whenever a read from the content service fails
  (not configured, token missing/unauthorized, unreachable, unexpected shape)
  the server serves the bundled `seed.ts` dataset instead — in **every**
  environment, production included. The app therefore stays fully playable
  while the Supabase domain is awaiting approval or the service is down.
- The app server pulls metadata (domains/sets) from the service every 12 h
  (`content-sync` scheduler task) and lazily caches questions for 24 h.
- **Authoring (works in production; no `NODE_ENV` gates)**: `POST /api/authoring/{domain,set,question}`
  validates input, applies a per-user rate limit (20 writes/min, per serverless
  instance) and a 16 KB body limit. Each submission is **first published as a
  public comment authored by the submitting user** on the post (User Actions:
  `runAs: 'USER'`, `permissions.reddit.asUser: ["SUBMIT_COMMENT"]` in
  `devvit.json`) with `u/<username>` attribution and the correct answer in a
  spoiler (`>!answer!<`) — so user content lives on a reportable Reddit
  surface and the user can delete it. Nothing is saved if that comment cannot
  be posted.
  The content service is GET-only, so contributions are stored in the
  installation's own Redis under dedicated `a:*` keys (`a:domains`, `a:qsets`,
  `a:q:{setId}`, no TTL) and merged onto base content on every read
  (`domain.ts`, `qset.ts`, `question.ts`, `daily.ts`). They are playable
  immediately, survive the 24 h question-cache expiry and the 12 h metadata
  sync, and appear in the Daily Mix. Guests see Contribute disabled
  ("Log in to contribute").
- **Moderation** (post-moderation; in-app): each submission is recorded in
  `mod:subs` / `mod:sub` (comment id → `SubmissionRecord` with kind, target,
  author and status). Viewers who are moderators of the subreddit with `all` or
  `posts` permission (`getModPermissionsForSubreddit`) get `isMod: true` from
  `/api/init` and a **Moderation** button on the home screen (`ModScreen`).
  `GET /api/mod/queue` lists submissions newest first.
  `POST /api/mod/remove` adds the target to `mod:hidden` (filtered out of
  domains, sets, questions, answer judging and Daily Mix, and surviving the
  12 h sync / 24 h cache TTL) and then deletes the Reddit comment via
  `reddit.getCommentById(id).remove()`; `POST /api/mod/restore` un-hides the
  target in the app (the comment stays deleted). Mod actions are rate-limited
  (60/min per instance) and capped at 16 KB per body.

## Data & scaling

- Every Redis key is installation-scoped (per subreddit) — no global or
  cross-install keys; the key registry lives in `src/shared/schema.ts` and is
  documented in `src/server/redisTypes.md`.
- Metadata (domains, question sets) is cached and refreshed every 12 h; a
  set's questions are cached for 24 h with a lazy cache-aside refetch.
- The content service is queried by id only — tree walk from the root, sets
  per domain, questions per set — never a list-all scan.
- User-authored content is kept in separate installation-scoped keys
  (`a:domains`, `a:qsets`, `a:q:{setId}`) and merged at read time, so the 12 h
  metadata sync and 24 h question-cache expiry never delete it.
- Authoring writes are rate-limited (20/min per instance) and capped at 16 KB
  per request body.
- Moderation takedowns are stored as hidden target keys (`mod:hidden`) and
  applied at read time, so they work for content from either the content
  service or local Redis and are reversible.

## Fetch Domains

The following domain is requested for this app:

- `gqeavtismavgozppqxpi.supabase.co` — our quiz-content service (Supabase
  Edge Functions **and** Supabase Storage bucket `chronicle-images`). It is the
  **shared relational database** holding the game's content library (domains,
  question sets, questions) read by every subreddit installation, and the
  **shared asset host** for quiz images.

**Why this capability is needed (`@devvit/server` does not support it)**:
the content library must be identical across all subreddit installations and
queried relationally (children of a domain, sets of a domain, questions of a
set), and quiz images must be hosted as shared assets. Devvit Redis is
installation-scoped and non-relational, so it cannot serve a cross-install
relational content library or host shared image assets. The service is
GET-only; user contributions stay in each installation's own Redis (see
*Content*).

**Endpoints called** — server-side only (`src/server/Repo/source.ts`), HTTPS,
`GET`:

| Endpoint | Purpose | Data sent |
| --- | --- | --- |
| `GET /functions/v1/smooth-endpoint/rdbms-api/domains?domain={parentId}` | child domains (`0` = roots) | numeric domain id |
| `GET /functions/v1/smooth-endpoint/rdbms-api/question-sets?domain={domainId}` | sets of a domain | numeric domain id |
| `GET /functions/v1/smooth-endpoint/rdbms-api/question-sets/{setId}` | one question set | numeric set id |
| `GET /functions/v1/smooth-endpoint/rdbms-api/question-sets/{setId}/questions` | questions of a set | numeric set id |
| `GET /storage/v1/object/public/chronicle-images/{path}` (via `/api/images`) | quiz images | bucket image path |

Every request carries an `Authorization: Bearer <rdbmsApiToken>` header and an
`apikey: <publishableKey>` header; both values are server-side only (Devvit
app settings / playtest env) and are never sent to the webview. **No user data
is sent** — only numeric content ids and bucket image paths; no username, user
id, gameplay data or answers are ever transmitted to this host. The webview
never reaches this host directly; it only calls the app's same-origin
`/api/*` routes (`src/server/routes/api.ts`). The exact hostname (no wildcard)
is declared in `devvit.json` under `permissions.http.domains`.

**Fallback**: if the service is unreachable, not configured, or the domain is
not yet approved, every read falls back to the bundled seed dataset
(`src/server/Repo/seed.ts`), so gameplay never hard-depends on this host.

**Public API reference**: [docs/content-api.md](docs/content-api.md) (hosted
copy: [docs/content-api.html](docs/content-api.html)).

**Images**: image files live in the public Supabase Storage bucket
`chronicle-images` on the same host. The Devvit webview CSP blocks direct
external `<img>` loads, so the client never requests the bucket itself — it
calls the app's same-origin proxy `GET /api/images?path=<bucket path>`
(`src/server/routes/api.ts`), which fetches the object server-side and returns
the bytes (`png/jpg/jpeg/webp/gif`, max 2 MB, `Cache-Control: public,
max-age=86400`). Author image fields take a bucket path (`questions/foo.png`)
or a path to a file in `public/` (`/sets/foo.png`).

**Legal**: [Privacy Policy](docs/privacy-policy.html) ·
[Terms & Conditions](docs/terms-and-conditions.html) ·
[Content API](docs/content-api.html) — static site lives in `docs/`
(`docs/index.html` is the landing page) and deploys to GitHub Pages via
`.github/workflows/pages.yml`. Add the hosted URLs to the app details form;
Reddit requires policy and terms URLs for domain review of any app using
`fetch`.

## Launch checklist

1. `seed.sql` loaded, `rdbmsApiToken` + `publishableKey` (+ optional
   `rdbmsApiBase` / `appDomainId`) set, playtest verified (`npm run dev`)
2. Re-upload the app after code changes so domain review is re-triggered;
   domain allow-list review takes 1–2 business days after upload
3. Enable GitHub Pages (Settings → Pages → Source: GitHub Actions) and add
   the hosted Policy + Terms URLs to the app details form (required for any
   app using `fetch` — part of domain review)
4. Commit all changes before `npm run launch` (source is bundled for review)
