# RDBMS Service Contract — reference for parallel development

The quiz content (domains, question sets, questions) lives in an external
RDBMS service. The app consumes it through the `RdbmsSource` interface in
`source.ts`; the live implementation is **`httpSource`** — Bearer-authenticated
calls against the deployed service. The caller-facing reference (base URL,
auth, exact endpoint/request/response details, error matrix) is
[`DEVVIT_API.md`](../DEVVIT_API.md); this document is the service contract
the app codes against.

> **Status:** reads are live. **Writes (§5–7) are planned** — the deployed
> service is GET-only today (POST → `405`), so the Contribute flow fails with
> a friendly "not supported yet" message until the POST endpoints below exist.

Two authoring entry points feed the same database:

1. **Platform representative** writes rows directly in the database; the app
   server pulls them on a 12-hour schedule (see *Scheduled sync*).
2. **Users** contribute through the client (Contribute screen) → app server →
   the write API below; content is live immediately (write-through to the
   author's install cache).

## How the app consumes the service

```
src/server/Repo/source.ts   RdbmsSource = {
                              fetchQuestions(setId): Promise<FetchedQuestion[]>
                              fetchQuestionSet(setId): Promise<QuestionSet | null>
                              fetchQuestionSets(domainId): Promise<QuestionSet[]>
                              fetchDomains(parentId): Promise<Domain[]>
                              saveDomain(NewDomain): Promise<Domain>
                              saveQuestionSet(NewQuestionSet): Promise<QuestionSet>
                              saveQuestion(setId, NewQuestion): Promise<SavedQuestion>
                            }
```

`httpSource` implements the contract with runtime shape guards and the wire →
app field mapping (`options` + `correct_answer` → `encodeAnswer`). Writes
(`save*`) throw `RdbmsUnavailableError("…not supported yet")` until §5–7 exist
— only the error message changes when they land.

- **Config**: `rdbmsApiBase` / `rdbmsApiToken` app settings (production)
  → `RDBMS_API_BASE` / `RDBMS_API_TOKEN` env (playtest-only fallback, ignored
  when `NODE_ENV=production`). Token is set with
  `npx devvit settings set rdbmsApiToken`.
- **Allow-list**: Devvit server `fetch()` only reaches domains listed in
  `permissions.http.domains` in `devvit.json`. The service host
  (`<PROJECT_REF>.supabase.co`) is listed there.
- **Errors**: 401 → config problem (logged distinctly); 400/404/405 → caller
  bug; non-2xx/network/timeout → `RdbmsUnavailableError` → routes return
  `{ status: 'error', message }` to the client.
- **Caching** (what the service actually sees — load profile):

| Data | App cache | Consequence for the service |
| --- | --- | --- |
| `domains`, `question-sets` | Redis hash, **no TTL** + 12 h sync refresh | First fetch per install, then the sync job twice a day |
| questions of a set | Redis hash, **24 h TTL** | One fetch per set per install per day |
| daily set | assembled from adhoc refs + answered flags | No direct service call |

> Known limitation: a **new question added to an existing set** reaches other
> installs only when that set's 24 h cache expires (then cache-aside refetch
> also zAdds the daily ref). Metadata changes (new domain/set) propagate on
> the next 12 h sync.

## HTTP API — reads (v1)

Base: `https://<PROJECT_REF>.supabase.co/functions/v1/smooth-endpoint/rdbms-api`
(allow-listed; full details in [`DEVVIT_API.md`](../DEVVIT_API.md)). All
responses `Content-Type: application/json`, UTF-8. All timestamps/`added_at`
are **integer epoch seconds, UTC**. Every request carries
`Authorization: Bearer <rdbmsApiToken>`.

### 1. `GET /domains?domain={parentId}`

→ `200` — `Domain[]` — the **children** of `parentId` (`?domain=0` = roots;
empty result is `[]`, never `404`). No list-all endpoint — the app walks the
tree from `0` using returned ids.

```json
[
  { "id": 1, "parent_id": 0, "image_url": "/domains/history.png", "title": "History", "desc": "Events, civilizations and people that shaped the world." },
  { "id": 2, "parent_id": 0, "image_url": "/domains/science.png", "title": "Science", "desc": "Physics, space and the natural world." }
]
```

`parent_id: 0` = root domain.

### 2. `GET /question-sets?domain={domainId}`

→ `200` — `QuestionSet[]` belonging to that domain (empty result is `[]`)

```json
[
  { "set_id": 1, "domain_id": 1, "no_of_question": 5, "title": "Ancient Civilizations", "image_url": "/sets/ancient.png", "desc": "Test your knowledge of the ancient world." }
]
```

### 3. `GET /question-sets/{setId}`

→ `200` — single `QuestionSet` object
→ `404` — unknown id (app maps to `null`, does not treat as failure)

### 4. `GET /question-sets/{setId}/questions`

→ `200` — array of question rows (app maps to `FetchedQuestion[]`)

```json
[
  {
    "question": "Which ancient city was buried by the eruption of Mount Vesuvius in 79 AD?",
    "options": ["Pompeii", "Carthage", "Sparta", "Athens"],
    "correct_answer": "Pompeii",
    "image_url": "",
    "timeout_seconds": 30,
    "set_index": 0,
    "level": 1,
    "added_at": 1766476800
  }
]
```

- Empty array is **not valid** for a set the app can open: the app treats it as
  `RdbmsUnavailableError` ("No questions found"). Only expose sets with ≥ 1
  question.
- `set_index`: 0-based position within the set; unique per set; the app's
  question identity is `(set_id, set_index)`.

## HTTP API — writes (app server → service) — PLANNED, NOT YET IMPLEMENTED

> The deployed service is **GET-only** today: any non-GET → `405`. These three
> endpoints are the contract `httpSource.save*` is waiting on; until they
> exist, `saveDomain` / `saveQuestionSet` / `saveQuestion` throw
> `RdbmsUnavailableError("Adding content isn't supported yet — content is
> managed by the admins")` and the Contribute screen shows that message.

Used by the user-authoring flow (`POST /api/authoring/*`). Only the app server
calls these (never browsers). Same Bearer auth as the reads. The service owns
**all** ids and timestamps and re-checks every invariant below even though the
app validates first.

### 5. `POST /domains`

```json
{ "parent_id": 0, "title": "Geography", "desc": "Maps, capitals and terrains.", "image_url": "" }
```

→ `200` — the created `Domain` with **service-assigned** `id`
→ `400` — validation failure; `404` — unknown `parent_id` when ≠ 0

### 6. `POST /question-sets`

```json
{ "domain_id": 1, "title": "Capital Cities", "desc": "Name the capital.", "image_url": "" }
```

→ `200` — the created `QuestionSet` with **service-assigned** `set_id` and
`no_of_question: 0`
→ `400` — validation failure; `404` — unknown `domain_id`

### 7. `POST /question-sets/{setId}/questions`

```json
{
  "question": "What is the capital of France?",
  "options": ["Paris", "Lyon", "Marseille", "Nice"],
  "correct_answer": "Paris",
  "image_url": "",
  "timeout_seconds": 30,
  "level": 1
}
```

→ `200` — `{ "set_index": 5, "added_at": 1766476800, "no_of_question": 6 }`

- Service assigns `set_index` (next in set) and `added_at` = now (epoch s).
- Service bumps `question_sets.no_of_question` atomically and returns the new
  value (the app updates its cached set row with it).
→ `400` — validation failure; `404` — unknown set

## Data model (SQL reference)

```sql
CREATE TABLE domains (
  id          integer PRIMARY KEY,
  parent_id   integer NOT NULL DEFAULT 0,   -- 0 = root
  image_url   text    NOT NULL DEFAULT '',
  title       text    NOT NULL,
  desc        text    NOT NULL
);

CREATE TABLE question_sets (
  set_id         integer PRIMARY KEY,
  domain_id      integer NOT NULL REFERENCES domains(id),
  no_of_question integer NOT NULL CHECK (no_of_question > 0),
  title          text    NOT NULL,
  image_url      text    NOT NULL DEFAULT '',
  desc           text    NOT NULL
);

CREATE TABLE questions (
  id              integer PRIMARY KEY,        -- or serial
  set_id          integer NOT NULL REFERENCES question_sets(set_id),
  set_index       integer NOT NULL,           -- 0-based position in set
  question        text    NOT NULL,
  options         jsonb   NOT NULL,           -- ["A","B",...] — ≥ 2 entries
  correct_answer  text    NOT NULL,           -- must be one entry of options
  image_url       text    NOT NULL DEFAULT '',
  timeout_seconds integer NOT NULL DEFAULT 0 CHECK (timeout_seconds BETWEEN 0 AND 600), -- 0 = untimed
  level           integer NOT NULL CHECK (level BETWEEN 1 AND 10),
  added_at        bigint  NOT NULL,           -- epoch s UTC; immutable (daily window)
  UNIQUE (set_id, set_index)
);

-- Hot lookup paths: tree walk (`WHERE parent_id = ?`) and sets per domain
-- (`WHERE domain_id = ?`). Postgres does not index FK columns automatically;
-- `questions.set_id` lookups are covered by UNIQUE (set_id, set_index).
CREATE INDEX domains_parent_id_idx ON domains(parent_id);
CREATE INDEX question_sets_domain_id_idx ON question_sets(domain_id);
```

> `no_of_question > 0` conflicts with step 6 returning `0` for a brand-new
> set — either relax the CHECK to `>= 0` (and treat 0 as "empty set, not yet
> openable") or create sets with a first question. The app never opens an
> empty set (fetch of 0 questions errors), so `>= 0` is the simple choice.

### Invariants the app relies on

1. `correct_answer` ∈ `options`; `options.length` ∈ `2–6`; options unique.
2. `no_of_question` = actual number of rows for the set (UI shows it;
   completion is judged against the fetched row count — they must agree).
3. `added_at` is set on insert and **never updated** — it is the score of the
   daily 10-day window (`zAdd ... score: added_at`). Editing it re-dates a
   question in the Daily Mix.
4. `timeout_seconds` ∈ `0–600`: `0` = untimed, `1–600` = countdown seconds
   (starts on player click). Expiry is judged as an answer with 0 points —
   the value is purely presentational/limits, not correctness.
5. `level` ∈ `1–10` feeds scoring: `pointsForLevel(level)` (placeholder
   `level * 10`, exact numbers TBD — single source in `schema.ts`).
6. `set_id 0` is **reserved** for the server-side Daily Mix (no RDBMS row);
   real sets must start at 1.
7. Domain/set ids are stable integers — they are persisted in Redis hashes
   keyed by id; renumbering orphans cached rows.
8. Question text ≤ 500 chars; titles ≤ 80; descs ≤ 500 (app-enforced, keep
   service-side checks aligned).

## Scheduled sync (12 h metadata pull)

The app registers a scheduler task in `devvit.json`:

```json
"scheduler": { "tasks": { "content-sync": {
  "endpoint": "/internal/cron/content-sync",
  "cron": "0 */12 * * *"
} } }
```

Every 12 hours the handler calls `GET /domains` + `GET /question-sets`, then:

- replaces both collection hashes with the fresh rows,
- `hDel`s hash fields missing from the response (service-side deletes
  propagate to existing installs),
- does **not** touch questions — they stay lazy on the 24 h cache-aside path.

So: admin-entered domains/sets reach all installs within 12 h; admin-entered
questions within 24 h (when their set's cache expires and refetches).

## Field mapping (service wire → app type)

| Wire field (service) | App field (`schema.ts`) | Notes |
| --- | --- | --- |
| `options` + `correct_answer` | `Question.answer` | Adapter calls `encodeAnswer(options, correct_answer)` → hyper-string JSON; never ship `answer` on the wire |
| `image_url` (question) | `Question.imageURL` | app is camelCase here |
| `timeout_seconds` | `Question.timeOut` | 0 = untimed |
| `set_index`, `level`, `question` | same names | |
| `added_at` | `FetchedQuestion.added_at` | not stored on cached `Question` — becomes adhoc-ref zset score |
| `image_url` (set/domain) | `image_url` | snake_case both sides |
| everything else | same names | `Domain`, `QuestionSet` are 1:1 |

Reference implementation of the read shape: `seed.ts` (`FetchedQuestion` rows
produced with `encodeAnswer`) — the service should round-trip these structures
for drop-in parity. App-side write inputs are `NewDomain` / `NewQuestionSet` /
`NewQuestion` in `source.ts` (`correct`/`timeOut` naming maps to
`correct_answer`/`timeout_seconds` on the HTTP wire).

## Out of scope (v1)

- **Auth / rate limiting**: reads are public; writes are only ever called by
  the app server. Consider a shared secret for the write endpoints before
  launch; per-user rate limits deferred.
- **Content moderation**: submissions are live immediately (user decision);
  spam/wrong answers handled service-side later (delete = removal, next sync
  propagates).
- **Pagination**: sets are small; add only if a set exceeds a few hundred
  questions (app loads a whole set into one Redis hash anyway).
- **Image upload**: `image_url` is a plain string the client leaves empty for
  now; no upload flow in v1.

## Swap checklist

1. Service implements the 4 read + 3 write endpoints with the invariants above.
2. Add the host to `permissions.http.domains` in `devvit.json`.
3. Add `httpSource` in `source.ts` (read mapping per the field table; write
   mapping `correct`→`correct_answer`, `timeOut`→`timeout_seconds`; throw
   `RdbmsUnavailableError` on non-2xx/timeout).
4. Flip `export const rdbms = mockSource` → `httpSource`.
5. Keep `seed.ts` for local/dev fallback (the mock already implements writes
   in-memory).
6. Verify the `content-sync` cron fires against the real service
   (`devvit playtest` + logs).
