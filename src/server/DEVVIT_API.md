# RDBMS API — Devvit Server Reference

Endpoint reference for calling the quiz-content service (domains, question
sets, questions) from a **Devvit server** (`src/server/`).

> Service contract, data model and field mapping live in [`rdbms-api.md`](./rdbms-api.md).
> This document is the caller-facing view: base URL, auth, and every endpoint's
> path, parameters, request and response.

---

## 1. Quick start

Three things must be in place before the first call succeeds.

**1. Allow-list the host** in `devvit.json` — Devvit server `fetch()` only
reaches exact hostnames listed here:

```json
{
  "permissions": {
    "http": {
      "enable": true,
      "domains": ["<PROJECT_REF>.supabase.co"]
    }
  }
}
```

Rules enforced by Devvit review:

- Exact hostname only — no scheme (`https://…`), no path (`…/functions/v1`),
  no wildcard (`*.supabase.co`).
- HTTPS only; requests time out at **30 s**.
- Server-side only — the webview/client cannot reach this host.
- Add a **"Fetch Domains"** section to the app README explaining why the
  domain is needed (required for approval).

**2. Store the shared token** as an encrypted app setting (never in source):

```ts
// src/server/index.ts
import { Devvit, SettingScope } from '@devvit/web';

Devvit.addSettings([
  {
    type: 'string',
    name: 'rdbmsApiToken',
    label: 'RDBMS API token',
    scope: SettingScope.App,
    isSecret: true,
  },
]);
```

```bash
npx devvit settings set rdbmsApiToken   # prompts for the value
npx devvit settings list                # shows the name, not the value
```

**3. Send the token on every request** — see [§3 Authentication](#3-authentication).

---

## 2. Base URL

| Environment | Base URL |
| --- | --- |
| Production | `https://<PROJECT_REF>.supabase.co/functions/v1/smooth-endpoint/rdbms-api` |
| Local | `http://127.0.0.1:8000/rdbms-api` |

Full endpoint URL = base + path in [§5](#5-endpoint-reference), e.g.

```
https://<PROJECT_REF>.supabase.co/functions/v1/smooth-endpoint/rdbms-api/domains?domain=0
```

> The router strips everything up to and including `/rdbms-api`, so a shorter
> base such as `https://<PROJECT_REF>.supabase.co/functions/v1/smooth-endpoint`
> with paths `/rdbms-api/domains` works identically. The form above is the
> canonical one — use it.

---

## 3. Authentication

Every request must carry the shared secret in the `Authorization` header:

```
Authorization: Bearer <RDBMS_API_TOKEN>
```

| Property | Value |
| --- | --- |
| Scheme | `Bearer` — matched **case-insensitively** (`bearer`, `BEARER` all fine) |
| Separator | One or more whitespace characters after the scheme |
| Value | The exact token, trimmed of leading/trailing whitespace |
| Transport | Header only — never a query parameter, never the body |
| Comparison | SHA-256 of both sides, constant-time compare |

```ts
const token = await settings.get('rdbmsApiToken'); // string | undefined
if (!token) throw new Error('rdbmsApiToken is not set');

const res = await fetch(`${BASE}/domains?domain=0`, {
  headers: { Authorization: `Bearer ${token}` },
});
```

**Failure → `401`** with header `WWW-Authenticate: Bearer realm="rdbms-api",
error="invalid_token"` and body:

```json
{ "status": "error", "message": "Unauthorized" }
```

A `401` is a **caller configuration problem** (missing, stale or mistyped
token) — not a service outage. Log it distinctly so a bad token is never
mistaken for the service being down.

### Curl test

```powershell
curl.exe -H "Authorization: Bearer <TOKEN>" "<BASE>/domains?domain=0"
```

> A browser address bar cannot set headers. Use curl, a header extension
> (ModHeader, Requestly), or DevTools → Network → *Edit and Resend*.

---

## 4. Request conventions

| Aspect | Rule |
| --- | --- |
| Method | **`GET` only** — any other method → `405` (after auth) |
| Request body | None — no body is read on any endpoint |
| `Content-Type` request header | Not required |
| Response `Content-Type` | `application/json; charset=utf-8` |
| Encoding | UTF-8 |
| Timestamps (`added_at`) | **integer epoch seconds, UTC** — a JSON number, not a string |
| `domain` query param | Required on endpoints 1 and 2; ignored on 3 and 4 |
| Pagination | None — responses are always the complete result set |

**Order of checks** (determines which error you get when several are wrong):

```
auth  →  method  →  route match  →  query-param validation  →  SQL
 401         405          404                400                200/500
```

**`domain` validation** (endpoints 1 and 2 only):

- Required. Absent or empty (`?domain=`) → `400`.
- Must be digits only — `/^\d+$/` after trimming. `-1`, `1.5`, `abc`, `+1`,
  `1e3` → `400`.
- Leading zeros allowed: `?domain=007` is read as `7`.
- Must fit a Postgres `int4`: ≤ `2147483647`. Larger → `400` rather than a
  database error.

Exact `400` bodies:

| Condition | `message` |
| --- | --- |
| Absent or empty | `domain query parameter is required` |
| Not digits, or out of int4 range | `domain must be a non-negative integer` |

---

## 5. Endpoint reference

### 5.1 `GET /domains`

Returns the **children** of a domain (its sub-domains).

| | |
| --- | --- |
| **Path** | `/domains` |
| **Method** | `GET` |
| **Auth** | Required |

**Query parameters**

| Name | In | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `domain` | query | integer ≥ 0 | **Yes** | Matches `parent_id`. `0` = roots (top level). |

**Responses**

| Status | Body | When |
| --- | --- | --- |
| `200` | `Domain[]` | Always for a valid `domain` (may be `[]`) |
| `400` | error object | `domain` missing or malformed |
| `401` | error object | Missing/invalid token |
| `404` | error object | Path not matched |
| `405` | error object | Method not `GET` |
| `500` | error object | Database or runtime failure |

**Example**

```http
GET /domains?domain=0
Authorization: Bearer <TOKEN>
```

```json
[
  { "id": 1, "parent_id": 0, "image_url": "/domains/history.png", "title": "History", "desc": "Events, civilizations and people that shaped the world." },
  { "id": 2, "parent_id": 0, "image_url": "/domains/science.png", "title": "Science", "desc": "Physics, space and the natural world." }
]
```

- `?domain=1` → domains whose parent is 1.
- No match → `200 []`. This endpoint **never** returns `404` for an empty
  result.

**`Domain` fields**

| Field | Type | Notes |
| --- | --- | --- |
| `id` | integer | Stable primary key — persisted in Redis, do not renumber |
| `parent_id` | integer | `0` = root |
| `image_url` | string | May be `""` |
| `title` | string | |
| `desc` | string | Key is `desc` (snake_case, not `description`) |

---

### 5.2 `GET /question-sets`

Returns the question sets that belong to a domain.

| | |
| --- | --- |
| **Path** | `/question-sets` |
| **Method** | `GET` |
| **Auth** | Required |

**Query parameters**

| Name | In | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `domain` | query | integer ≥ 0 | **Yes** | Matches `domain_id`. |

**Responses**

| Status | Body | When |
| --- | --- | --- |
| `200` | `QuestionSet[]` | Always for a valid `domain` (may be `[]`) |
| `400` | error object | `domain` missing or malformed |
| `401` | error object | Missing/invalid token |
| `404` | error object | Path not matched |
| `405` | error object | Method not `GET` |
| `500` | error object | Database or runtime failure |

**Example**

```http
GET /question-sets?domain=1
Authorization: Bearer <TOKEN>
```

```json
[
  { "set_id": 1, "domain_id": 1, "no_of_question": 5, "title": "Ancient Civilizations", "image_url": "/sets/ancient.png", "desc": "Test your knowledge of the ancient world." },
  { "set_id": 2, "domain_id": 1, "no_of_question": 3, "title": "World Wars", "image_url": "/sets/wars.png", "desc": "Twentieth century conflict." }
]
```

**`QuestionSet` fields**

| Field | Type | Notes |
| --- | --- | --- |
| `set_id` | integer | Primary key; `0` is reserved for Daily Mix and has no row, so real sets start at 1 |
| `domain_id` | integer | Foreign key to `domains.id` |
| `no_of_question` | integer | ≥ 1; equals the row count from endpoint 5.4 |
| `title` | string | |
| `image_url` | string | May be `""` |
| `desc` | string | |

---

### 5.3 `GET /question-sets/{setId}`

Returns a single set. **No `domain` parameter** — it is keyed by `setId`.

| | |
| --- | --- |
| **Path** | `/question-sets/{setId}` |
| **Method** | `GET` |
| **Auth** | Required |

**Path parameters**

| Name | In | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `setId` | path | integer ≥ 0, digits only | **Yes** | Matches `set_id` |

A non-numeric segment (`/question-sets/abc`) does not match the route → `404`.
Any `domain` query string is present but ignored.

**Responses**

| Status | Body | When |
| --- | --- | --- |
| `200` | `QuestionSet` (single object, not an array) | Set exists |
| `404` | `{ "status": "error", "message": "Question set not found" }` | Unknown id |
| `401` / `405` / `500` | error object | As above |

**Example**

```http
GET /question-sets/1
Authorization: Bearer <TOKEN>
```

```json
{ "set_id": 1, "domain_id": 1, "no_of_question": 5, "title": "Ancient Civilizations", "image_url": "/sets/ancient.png", "desc": "Test your knowledge of the ancient world." }
```

> Map `404` to `null` in app code — an unknown set is a normal "not found",
> not a failure.

---

### 5.4 `GET /question-sets/{setId}/questions`

Returns every question in a set, ordered by `set_index` ascending. **No
`domain` parameter.**

| | |
| --- | --- |
| **Path** | `/question-sets/{setId}/questions` |
| **Method** | `GET` |
| **Auth** | Required |

**Path parameters**

| Name | In | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `setId` | path | integer ≥ 0, digits only | **Yes** | Matches `set_id` |

**Responses**

| Status | Body | When |
| --- | --- | --- |
| `200` | `Question[]` (always an array) | Set exists with questions |
| `200` | `[]` | Unknown id, or set with no rows — **see warning below** |
| `401` / `405` / `500` | error object | As above |

> **Warning:** an empty array is **not valid** for a set the app can open — the
> app treats it as `RdbmsUnavailableError` ("No questions found"). Only expose
> sets with ≥ 1 question. `404` is never returned here.

**Example**

```http
GET /question-sets/1/questions
Authorization: Bearer <TOKEN>
```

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
  },
  {
    "question": "Which river did Julius Caesar cross in 49 BC?",
    "options": ["Danube", "Rubicon", "Rhine", "Tiber"],
    "correct_answer": "Rubicon",
    "image_url": "",
    "timeout_seconds": 30,
    "set_index": 1,
    "level": 2,
    "added_at": 1766476800
  }
]
```

**`Question` fields**

| Field | Type | Notes |
| --- | --- | --- |
| `question` | string | Prompt text |
| `options` | string[] | ≥ 2 entries |
| `correct_answer` | string | Always one of `options` |
| `image_url` | string | May be `""` |
| `timeout_seconds` | integer | `0` = untimed, `> 0` = countdown seconds |
| `set_index` | integer | 0-based; unique per set; the app's question identity is `(set_id, set_index)` |
| `level` | integer | ≥ 1; feeds `pointsForLevel(level)` |
| `added_at` | integer | Epoch **seconds** UTC; immutable — it is the Daily Mix window score |

`options` + `correct_answer` are combined client-side into the app's
`Question.answer` via `encodeAnswer(...)` — see the field-mapping table in
[`rdbms-api.md`](./rdbms-api.md).

---

## 6. Error reference

All error bodies share the same shape:

```json
{ "status": "error", "message": "<human-readable reason>" }
```

| Status | `message` | Cause | Action |
| --- | --- | --- | --- |
| `400` | `domain query parameter is required` | `domain` omitted or empty on endpoint 1/2 | Caller bug — fix the call |
| `400` | `domain must be a non-negative integer` | Non-digit or > int4 range | Caller bug — fix the call |
| `401` | `Unauthorized` | Token missing, stale or mistyped | **Config problem, not an outage** — log distinctly |
| `404` | `Not Found` | Path doesn't match any endpoint | Caller bug — check the URL |
| `404` | `Question set not found` | Valid route, unknown `setId` (endpoint 5.3 only) | Map to `null` |
| `405` | `Method Not Allowed` | Method other than `GET` | Caller bug |
| `500` | *(database/runtime message)* | Service-side failure | Treat as `RdbmsUnavailableError` |

**Classification for the app:**

- `400` / `404` / `405` → caller bug. Retrying will not help.
- `401` → configuration problem. Retrying will not help.
- `500`, network failure, timeout → genuine outage. Throw
  `RdbmsUnavailableError` and degrade.

Note `401` is returned **before** the method check, so an unauthenticated
`POST` yields `401`, not `405`.

---

## 7. Devvit client example

```ts
// src/server/source.ts
import { settings } from '@devvit/web/server';

const BASE =
  'https://<PROJECT_REF>.supabase.co/functions/v1/smooth-endpoint/rdbms-api';

export class RdbmsUnavailableError extends Error {}

async function getJson<T>(path: string, token: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (e) {
    // network failure / timeout → outage
    throw new RdbmsUnavailableError(String(e));
  }

  if (res.status === 401) {
    // config problem, not an outage — log it separately
    console.error('rdbms-api: 401 — check rdbmsApiToken');
    throw new RdbmsUnavailableError('unauthorized');
  }

  if (!res.ok) {
    // 500 and anything else unexpected
    throw new RdbmsUnavailableError(`rdbms-api ${res.status}`);
  }

  return (await res.json()) as T;
}

export interface Domain {
  id: number;
  parent_id: number;
  image_url: string;
  title: string;
  desc: string;
}

export interface QuestionSet {
  set_id: number;
  domain_id: number;
  no_of_question: number;
  title: string;
  image_url: string;
  desc: string;
}

export interface FetchedQuestion {
  question: string;
  options: string[];
  correct_answer: string;
  image_url: string;
  timeout_seconds: number;
  set_index: number;
  level: number;
  added_at: number;
}

async function requireToken(): Promise<string> {
  const token = await settings.get('rdbmsApiToken');
  if (!token) throw new RdbmsUnavailableError('rdbmsApiToken not set');
  return token;
}

export const httpSource = {
  /** `domain` is required — 0 = roots. */
  async fetchDomains(domain: number): Promise<Domain[]> {
    return getJson(`/domains?domain=${domain}`, await requireToken());
  },

  /** `domain` is required — matches domain_id. */
  async fetchQuestionSets(domain: number): Promise<QuestionSet[]> {
    return getJson(`/question-sets?domain=${domain}`, await requireToken());
  },

  /** 404 → null, not a failure. */
  async fetchQuestionSet(setId: number): Promise<QuestionSet | null> {
    const token = await requireToken();
    let res: Response;
    try {
      res = await fetch(`${BASE}/question-sets/${setId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (e) {
      throw new RdbmsUnavailableError(String(e));
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new RdbmsUnavailableError(`rdbms-api ${res.status}`);
    return (await res.json()) as QuestionSet;
  },

  /** Empty array → RdbmsUnavailableError ("No questions found"). */
  async fetchQuestions(setId: number): Promise<FetchedQuestion[]> {
    const rows = await getJson<FetchedQuestion[]>(
      `/question-sets/${setId}/questions`,
      await requireToken()
    );
    if (rows.length === 0) throw new RdbmsUnavailableError('No questions found');
    return rows;
  },
};
```

Flip `source.ts` to use it with `export const rdbms = httpSource;`.

---

## 8. Testing

**Local smoke test** (service running on `127.0.0.1:8000`):

```powershell
$H = "Authorization: Bearer <TOKEN>"
$B = "http://127.0.0.1:8000/rdbms-api"

curl.exe -s -H $H "$B/domains?domain=0"                 # 200  roots
curl.exe -s -H $H "$B/question-sets?domain=1"            # 200  sets of domain 1
curl.exe -s -H $H "$B/question-sets/1"                   # 200  single set
curl.exe -s -H $H "$B/question-sets/1/questions"         # 200  questions

curl.exe -s -o NUL -w "%{http_code}`n" -H $H "$B/domains"            # 400
curl.exe -s -o NUL -w "%{http_code}`n" -H $H "$B/question-sets/999"   # 404
curl.exe -s -o NUL -w "%{http_code}`n" -H $H "$B/nope"                # 404
curl.exe -s -o NUL -w "%{http_code}`n" "$B/domains?domain=0"          # 401
```

**Expected status matrix**

| Request | Status |
| --- | --- |
| valid token + valid `domain` | `200` |
| no `domain` on endpoint 1 or 2 | `400` |
| `domain=abc` / `domain=-1` / `domain=1.5` | `400` |
| no/incorrect token | `401` |
| unknown path | `404` |
| `/question-sets/999` | `404` |
| `POST` anything | `405` |
| database unreachable | `500` |

---

## 9. Gotchas

1. **`domain` is mandatory** on `/domains` and `/question-sets`. Omitting it is
   a `400`, not "fetch everything". Endpoints 3 and 4 ignore any `domain`.
2. **`/domains` means children, not roots** — pass `parent_id`. `?domain=0`
   gives the top level; there is no "list all domains" call.
3. **`401` ≠ outage.** It means the token is wrong. Surface it as a config
   error in logs, not as a user-visible service failure.
4. **The webview cannot call this API.** Devvit HTTP fetch is server-side only;
   the client may only call your own `/api/*` routes. Proxy through your server.
5. **Timeout is 30 s** (Devvit limit). These endpoints are single indexed
   queries and normally answer in single-digit milliseconds.
6. **`desc`, not `description`**, on every type — and `options`/`correct_answer`
   stay separate on the wire; combine them with `encodeAnswer`.
7. **Never renumber ids.** `domains.id`, `question_sets.set_id` and
   `questions.set_index` are persisted in Redis hashes keyed by id.
8. **`set_id 0` is reserved** for the server-side Daily Mix and has no RDBMS
   row.
