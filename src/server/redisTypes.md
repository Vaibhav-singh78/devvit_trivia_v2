# Redis key registry

Single source of truth: the `keys` builders in `src/shared/schema.ts`.
Every key is installation-scoped (per subreddit) — no global or cross-install
keys; cross-community data would live behind the HTTP content service.

| Builder | Type | Shape |
| --- | --- | --- |
| `domains()` | hash | field `domainId` → JSON `Domain` (base content cache, refreshed by 12 h sync) |
| `qsets()` | hash | field `setId` → JSON `QuestionSet` (base content cache, refreshed by 12 h sync) |
| `adhoc()` | hash | field `adhocSetId` → JSON `AdhocSet` (server-side, no RDBMS row) |
| `adhocRefs(adhocSetId)` | zset | member `{setId}:{set_index}`, score `added_at` (epoch s) — daily 10-day window; first use seeds the bundled seed questions, authored questions add their ref on create |
| `questions(setId)` | hash | field `questionIndex` → JSON `Question`; TTL 24 h (base content cache) |
| `authoredDomains()` | hash | field `domainId` → JSON `Domain` — user-authored domains, no TTL; merged onto base content on reads |
| `authoredSets()` | hash | field `setId` → JSON `QuestionSet` (`no_of_question` stored as `0`; live count = base count + authored questions) — user-authored sets, no TTL |
| `authoredQuestions(setId)` | hash | field `questionIndex` → JSON `Question` — user-authored questions, no TTL; survives `questions()` TTL and 12 h sync |
| `answered(userId, setId, questionIndex)` | string | `AnswerFlag`: `c` correct in time / `w` wrong in time / `t` timer expired; absent = not visited |
| `user(userId)` | hash | `lifetime_score`, `games_played`, `correct`, `wrong`, `current_streak`, `best_streak` + flat `d:{domainId}:score` / `d:{domainId}:correct` / `d:{domainId}:wrong` |
| `completed(userId)` | zset | member `setId`, score `completedAt` (epoch s) |
| `leaderboard()` | zset | member `userId`, score `lifetime_score` |
| `submissions()` | zset | member submission comment id (`t1_…`), score `created_at` (epoch ms) — moderation queue, newest first |
| `submissionRecords()` | hash | field comment id → JSON `SubmissionRecord` (`id`, `kind`, `target`, `title`, `username`, `created_at`, `status`) |
| `hiddenTargets()` | hash | field target (`domain:{id}` / `set:{id}` / `question:{setId}:{setIndex}`) → `1`; filtered out of all content reads |
