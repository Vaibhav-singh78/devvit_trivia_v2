# Content API — chronicle-shift

Public reference for the quiz-content API consumed by the **chronicle-shift**
Devvit app server (hosted copy: [`content-api.html`](content-api.html)).

- **Base URL**: `https://gqeavtismavgozppqxpi.supabase.co/functions/v1/smooth-endpoint/rdbms-api`
- **Host**: `gqeavtismavgozppqxpi.supabase.co` (Supabase Edge Functions + Storage)
- **Format**: JSON, UTF-8; all timestamps are integer epoch seconds (UTC)
- **Method**: `GET` only (the API is read-only)

## Authentication

Every request carries two headers:

| Header | Value | Notes |
| --- | --- | --- |
| `Authorization` | `Bearer <rdbmsApiToken>` | Shared server-side token (trimmed; header only, never a query param) |
| `apikey` | `<publishableKey>` | Supabase publishable key |

Both values are configured as server-side Devvit app settings and are never
exposed to the webview. Requests without a valid token receive `401`.

## Data handling

- The API serves **shared quiz content only**: domains, question sets and
  questions. It is the same content library for every subreddit installation.
- **No user data is sent.** Requests contain only numeric content ids; no
  Reddit username, user id, gameplay data or answers are ever transmitted to
  this host.
- User contributions (Contribute flow) are **not** sent to this API — they
  are stored in each installation's Devvit Redis and merged client-side by the
  app server. See the app [Privacy Policy](privacy-policy.html).

## Endpoints

### 1. `GET /domains?domain={parentId}`

Returns the child domains of `parentId` (`?domain=0` returns root domains).
An empty result is `[]`, never `404`. There is no list-all endpoint; walk the
tree from `0`.

```json
[
  {
    "id": 1,
    "parent_id": 0,
    "image_url": "/domains/history.png",
    "title": "History",
    "desc": "Events, civilizations and people that shaped the world."
  }
]
```

### 2. `GET /question-sets?domain={domainId}`

Returns the question sets belonging to `domainId` (empty result is `[]`).

```json
[
  {
    "set_id": 1,
    "domain_id": 1,
    "no_of_question": 5,
    "title": "Ancient Civilizations",
    "image_url": "/sets/ancient.png",
    "desc": "Test your knowledge of the ancient world."
  }
]
```

### 3. `GET /question-sets/{setId}`

Returns a single question set object, or `404` if the id is unknown.

### 4. `GET /question-sets/{setId}/questions`

Returns the question rows of a set. Only sets with at least one question are
exposed; `set_index` is the 0-based position within the set.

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

Field notes: `timeout_seconds` `0` means untimed; `level` is `1–10`; `added_at`
is immutable and drives the 10-day Daily Mix window.

## Images (Supabase Storage)

Quiz images are served from the public bucket `chronicle-images` on the same
host:

```
GET https://gqeavtismavgozppqxpi.supabase.co/storage/v1/object/public/chronicle-images/{path}
```

The Devvit webview never calls this URL directly (its CSP blocks external
image loads); the app server proxies bucket objects through its own same-origin
route `GET /api/images?path={path}` (`png/jpg/jpeg/webp/gif`, max 2 MB).

## Errors

Errors return JSON: `{ "status": "error", "message": "..." }`.

| Status | Meaning |
| --- | --- |
| `401` | Missing/invalid `Authorization` header (server configuration problem) |
| `400` | Validation failure / bad request parameters |
| `404` | Unknown content id (`GET /question-sets/{setId}` maps this to "not found") |
| `405` | Non-`GET` method (the API is read-only) |
| `500` | Service error |

The app server treats any non-2xx, network error or timeout as
"content service unavailable" and falls back to its bundled seed content so
gameplay continues.

## Usage

The API is called only by the chronicle-shift Devvit server to populate
per-installation read caches: metadata (domains, sets) is refreshed every
12 hours and a set's questions are cached for 24 hours. See the app
[README](../README.md) for the Fetch Domains declaration and
[Terms & Conditions](terms-and-conditions.html).
