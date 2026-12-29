// ——— Entity hierarchy: domain → questionSet → question ———

/**
 * `answer` is a hyper-string: a JSON-encoded `{ options, correct }` pair so
 * choices and the right answer live together in one Redis string value.
 * Use `encodeAnswer` / `decodeAnswer` — never hand-build the string.
 */
export type Question = {
  question: string;
  answer: string;
  imageURL: string;
  timeOut: number; // 0 = untimed; >0 = seconds, timer starts on player click
  set_index: number; // combination set_id and set_index will identify uniqely.
  level: number;
};

/**
 * A question as delivered by the external RDBMS. `added_at` (epoch s) is a
 * temporal attribute of the ad-hoc daily set membership — it is stored as the
 * adhoc-ref zset score, never on the cached `Question` itself.
 */
export type FetchedQuestion = {
  question: Question;
  added_at: number;
};

export type QuestionSet = {
  set_id: number;
  no_of_question: number;
  title: string;
  image_url: string;
  desc: string;
  domain_id: number;
};

/**
 * Server-side ad-hoc set (not an RDBMS row). The daily set's *value* is the
 * adhocRefs zset: references to real questions (`{setId}:{set_index}`) whose
 * score carries `added_at` — the temporary 10-day window attribute.
 */
export type AdhocSet = {
  set_id: number;
  title: string;
  desc: string;
  image_url: string;
};

/** Reserved set_id for the daily ad-hoc set. */
export const DAILY_ADHOC_SET_ID = 0;
/** Rolling window: refs older than this drop out of the daily set. */
export const DAILY_WINDOW_SECONDS = 10 * 24 * 60 * 60;

export type Domain = {
  id: number;
  parent_id: number; // 0 = root domain
  image_url: string;
  title: string;
  desc: string;
};

// ——— Per-user data (installation-scoped redis) ———

/**
 * Outcome flag stored in each answered-question key `p:{userId}:{setId}:{idx}`:
 *   'c' = answered in time, choice correct  (earns pointsForLevel(level))
 *   'w' = answered in time, choice wrong    (0 points)
 *   't' = timer expired before confirm      (0 points, choice irrelevant)
 * Key absent = question not visited yet.
 */
export type AnswerFlag = 'c' | 'w' | 't';

/** Parses an AnswerFlag from `p:{userId}:{setId}:{idx}` ('c' | 'w' | 't'); null when absent/malformed. */
export const toAnswerFlag = (raw: string | null): AnswerFlag | null =>
  raw === 'c' || raw === 'w' || raw === 't' ? raw : null;

/** Wire view assembled from the flat answered keys — one row per set the user has touched. */
export type UserProgress = {
  set_id: number;
  /** question index → outcome flag (only visited questions appear) */
  answered: Record<number, AnswerFlag>;
  /** Σ pointsForLevel(level) over flags === 'c' — derived, never stored */
  user_score: number;
};

export type DomainStats = {
  domain_id: number;
  score: number;
  correct: number;
  wrong: number;
};

export type UserStats = {
  lifetime_score: number;
  games_played: number;
  correct: number;
  wrong: number;
  current_streak: number;
  best_streak: number;
  // Per-domain stats are stored as flat hash fields:
  // d:{domainId}:score, d:{domainId}:correct, d:{domainId}:wrong (hIncrBy-able)
  by_domain: DomainStats[];
};

export type LeaderboardEntry = {
  user_id: string;
  score: number;
  rank: number;
};

export type CompletedSetEntry = {
  set_id: number;
  completed_at: number;
};

// ——— Answer hyper-string helpers ———

export type AnswerField = {
  options: string[];
  correct: string;
};

export const encodeAnswer = (options: string[], correct: string): string =>
  JSON.stringify({ options, correct });

/** Parses a Question.answer hyper-string; null when malformed. */
export const decodeAnswer = (raw: string): AnswerField | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  if (!('options' in parsed) || !('correct' in parsed)) return null;
  const { options, correct } = parsed;
  if (!Array.isArray(options)) return null;
  if (!options.every((option: unknown) => typeof option === 'string')) return null;
  if (typeof correct !== 'string') return null;
  return { options, correct };
};

// ——— API payloads ———

/** Question as sent to the client — options decoded, correct answer stripped.
 *  `set_id` is the origin set (daily questions are mixed across sets). */
export type QuestionPayload = Omit<Question, 'answer'> & {
  options: string[];
  set_id: number;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  /** True when the viewer is a moderator of this subreddit with `all` or `posts` permission. */
  isMod: boolean;
  stats: UserStats | null;
  rank: number | null;
  top: LeaderboardEntry[];
  domains: Domain[];
};

export type SetsResponse = {
  type: 'sets';
  sets: QuestionSet[];
  /** Set ids the current user has completed in this installation. */
  completed: number[];
};

/** Children of one domain (drill-down); `parentId` 0 = roots. */
export type DomainsResponse = {
  type: 'domains';
  domains: Domain[];
};

export type QuestionsResponse = {
  type: 'questions';
  questions: QuestionPayload[];
};

export type DailyResponse = {
  type: 'daily';
  set: AdhocSet;
  /** Undone questions from the 10-day window, newest first. */
  questions: QuestionPayload[];
};

export type AnswerRequest = {
  setId: number;
  questionIndex: number;
  choice: string;
  /** true when the countdown expired before the player confirmed. */
  timed_out: boolean;
};

export type AnswerResponse = {
  type: 'answer';
  correct: boolean;
  /** The right choice, revealed after judging. */
  correct_answer: string;
  points: number;
  stats: UserStats;
  progress: UserProgress;
};

// ——— Authoring (user-contributed content; contract: Repo/rdbms-api.md) ———

export type CreateDomainRequest = {
  parent_id: number;
  title: string;
  desc: string;
  image_url: string;
};

export type CreateSetRequest = {
  domain_id: number;
  title: string;
  desc: string;
  image_url: string;
};

export type CreateQuestionRequest = {
  setId: number;
  question: string;
  options: string[];
  correct: string;
  image_url: string;
  timeOut: number;
  level: number;
};

export type AuthorDomainResponse = {
  type: 'author-domain';
  domain: Domain;
};

export type AuthorSetResponse = {
  type: 'author-set';
  set: QuestionSet;
};

export type AuthorQuestionResponse = {
  type: 'author-question';
  set_id: number;
  set_index: number;
  added_at: number;
  no_of_question: number;
};

// ——— Moderation (user-contributed content; post-moderation) ———

export type SubmissionKind = 'domain' | 'set' | 'question';

export type SubmissionStatus = 'visible' | 'removed';

/**
 * Registry entry for one contributed item. `id` is the Reddit comment id
 * (`t1_…`) published for the submission (User Actions); `target` addresses the
 * stored content: `domain:{id}` | `set:{id}` | `question:{setId}:{setIndex}`.
 */
export type SubmissionRecord = {
  id: string;
  kind: SubmissionKind;
  target: string;
  title: string;
  username: string | null;
  created_at: number;
  status: SubmissionStatus;
};

export type ModQueueResponse = {
  type: 'mod-queue';
  submissions: SubmissionRecord[];
};

export type ModActionRequest = {
  id: string;
};

export type ModActionResponse = {
  type: 'mod-action';
  id: string;
  status: SubmissionStatus;
  /** True when the public Reddit comment was removed by this action. */
  comment_removed: boolean;
};

/**
 * Points awarded for a correct answer, weighted by question level.
 * Exact numbers TBD — single source for server judging and client display.
 */
export const pointsForLevel = (level: number): number => level * 10;

// ——— Redis key builders (single source of truth) ———
// Scope: everything is installation-scoped (per-subreddit) — redis.global is
// not available on this app; cross-install data would need an HTTP service.

export const keys = {
  /** installation hash: domainId → JSON Domain */
  domains: () => `domains`,
  /** installation hash: setId → JSON QuestionSet */
  qsets: () => `qsets`,
  /** installation hash: adhocSetId → JSON AdhocSet (server-side, no RDBMS row) */
  adhoc: () => `adhoc`,
  /** installation zset: member `{setId}:{set_index}`, score = added_at (epoch s) — daily 10-day window */
  adhocRefs: (adhocSetId: number) => `adhoc:${adhocSetId}:refs`,
  /** installation hash: questionIndex → JSON Question, TTL 24h (RDBMS cache) */
  questions: (setId: number) => `q:${setId}`,
  /** installation string: value = AnswerFlag ('c'|'w'|'t'); absent = not visited — the answered-question record */
  answered: (userId: string, setId: number, questionIndex: number) =>
    `p:${userId}:${setId}:${questionIndex}`,
  /** installation hash: numeric stats + flat d:{domainId}:score|correct|wrong fields */
  user: (userId: string) => `u:${userId}`,
  /** installation zset: member=setId, score=completedAt (epoch seconds) */
  completed: (userId: string) => `u:${userId}:c`,
  /** installation zset: member=userId, score=lifetime_score */
  leaderboard: () => `lb`,
  /** installation zset: member=submission comment id, score=created_at (epoch ms) */
  submissions: () => `mod:subs`,
  /** installation hash: comment id → JSON SubmissionRecord */
  submissionRecords: () => `mod:sub`,
  /** installation hash: hidden target key → '1' (filtered out of all reads) */
  hiddenTargets: () => `mod:hidden`,
  /** installation hash: authored domainId → JSON Domain (user contributions, no TTL) */
  authoredDomains: () => `a:domains`,
  /** installation hash: authored setId → JSON QuestionSet (no TTL) */
  authoredSets: () => `a:qsets`,
  /** installation hash: authored questionIndex → JSON Question (no TTL) */
  authoredQuestions: (setId: number) => `a:q:${setId}`,
} as const;
