import { redis } from '@devvit/web/server';
import type {
  AnswerFlag,
  LeaderboardEntry,
  Question,
  UserProgress,
  UserStats,
} from '../../shared/schema';
import { keys, pointsForLevel, toAnswerFlag } from '../../shared/schema';
import { toUserStats } from './parse';
import { nextStreakState } from './stats';

/**
 * All keys accessed here are installation-scoped `redis` (per-subreddit).
 * Global Redis is not available on this app, so stats, streaks, answered
 * flags and the leaderboard are per-installation.
 * Multi-key writes use watch/multi/exec so profile and leaderboard never drift.
 * Lock contention (exec → null) is retried a bounded number of times.
 */

const TXN_MAX_ATTEMPTS = 3;

export type AnswerResult = {
  stats: UserStats;
};

/** Thrown when the question's answered-flag key already exists. */
export class AlreadyAnsweredError extends Error {
  constructor(ref: string) {
    super(`Question ${ref} was already answered`);
    this.name = 'AlreadyAnsweredError';
  }
}

export const getStats = async (userId: string): Promise<UserStats | null> => {
  const raw = await redis.hGetAll(keys.user(userId));
  if (Object.keys(raw).length === 0) return null;
  return toUserStats(raw);
};

/**
 * Record one answered question: writes the AnswerFlag key and increments
 * stats + per-domain counters + leaderboard in one transaction. Streak fields
 * need a prior read, so the update is guarded with watch.
 *
 * Double-count guard: when `p:{userId}:{setId}:{idx}` already holds a flag the
 * call throws `AlreadyAnsweredError` before anything is written. Watching only
 * `u:{userId}` is enough — every answer mutates it (correct/wrong), so the
 * watch serializes all of a user's answers and the in-loop re-check sees the
 * first writer's flag. Stats, progress and rank move exactly once per question,
 * whichever screen it was answered on.
 *
 * `points` is decided by the caller (formula TBD); 0 for wrong/timeout —
 * `correct`/streak still follow the judgment.
 */
export const recordAnswer = async (
  userId: string,
  input: {
    correct: boolean;
    points: number;
    domainId: number;
    setId: number;
    questionIndex: number;
    flag: AnswerFlag;
  }
): Promise<AnswerResult> => {
  const userKey = keys.user(userId);
  const lbKey = keys.leaderboard();
  const flagKey = keys.answered(userId, input.setId, input.questionIndex);
  const ref = `${input.setId}:${input.questionIndex}`;
  const domainScoreField = `d:${input.domainId}:score`;
  const domainOutcomeField = `d:${input.domainId}:${input.correct ? 'correct' : 'wrong'}`;
  const points = input.correct ? input.points : 0;

  const already = await redis.get(flagKey);
  if (already) throw new AlreadyAnsweredError(ref);

  for (let attempt = 1; attempt <= TXN_MAX_ATTEMPTS; attempt++) {
    const txn = await redis.watch(userKey);
    // Reads inside a TxClient only resolve via exec(); read through the
    // main client instead — watch still aborts exec if the key changes.
    const seen = await redis.get(flagKey);
    if (seen) {
      await txn.unwatch();
      throw new AlreadyAnsweredError(ref);
    }
    const current = await redis.hMGet(userKey, ['current_streak', 'best_streak']);
    const currentStreak = Number.parseInt(current[0] ?? '0', 10) || 0;
    const bestStreak = Number.parseInt(current[1] ?? '0', 10) || 0;

    const next = nextStreakState(currentStreak, bestStreak, input.correct);

    await txn.multi();
    await txn.set(flagKey, input.flag);
    await txn.hIncrBy(userKey, input.correct ? 'correct' : 'wrong', 1);
    if (points !== 0) {
      await txn.hIncrBy(userKey, 'lifetime_score', points);
      await txn.hIncrBy(userKey, domainScoreField, points);
      await txn.zIncrBy(lbKey, userId, points);
    }
    await txn.hIncrBy(userKey, domainOutcomeField, 1);
    await txn.hSet(userKey, {
      current_streak: String(next.current_streak),
      best_streak: String(next.best_streak),
    });
    const result = await txn.exec();

    if (result !== null) {
      const raw = await redis.hGetAll(userKey);
      return { stats: toUserStats(raw) };
    }

    if (attempt === TXN_MAX_ATTEMPTS) {
      throw new Error(
        `recordAnswer: transaction contention for user ${userId} after ${TXN_MAX_ATTEMPTS} attempts`
      );
    }
  }

  throw new Error(`recordAnswer: unreachable state for user ${userId}`);
};

/**
 * Assemble the UserProgress wire view for one set from its flat answered keys
 * in a single mGet. `user_score` is derived — Σ pointsForLevel(level) over
 * flags === 'c' — never stored.
 */
export const getSetProgress = async (
  userId: string,
  setId: number,
  questions: Question[]
): Promise<UserProgress> => {
  const flagKeys = questions.map((question) =>
    keys.answered(userId, setId, question.set_index)
  );
  const values = await redis.mGet(flagKeys);
  const answered: Record<number, AnswerFlag> = {};
  let userScore = 0;
  questions.forEach((question, i) => {
    const flag = toAnswerFlag(values[i] ?? null);
    if (flag === null) return;
    answered[question.set_index] = flag;
    if (flag === 'c') userScore += pointsForLevel(question.level);
  });
  return { set_id: setId, answered, user_score: userScore };
};

/**
 * Mark a set as completed (idempotent — returns false when already done).
 * One transaction: zAdd completed + games_played + leaderboard sync.
 */
export const completeSet = async (
  userId: string,
  setId: number
): Promise<boolean> => {
  const userKey = keys.user(userId);
  const completedKey = keys.completed(userId);
  const lbKey = keys.leaderboard();
  const member = String(setId);

  const existing = await redis.zScore(completedKey, member);
  if (existing !== undefined) return false;

  for (let attempt = 1; attempt <= TXN_MAX_ATTEMPTS; attempt++) {
    const txn = await redis.watch(completedKey, userKey);

    const seen = await redis.zScore(completedKey, member);
    if (seen !== undefined) {
      await txn.unwatch();
      return false;
    }

    const lifetimeRaw = await redis.hMGet(userKey, ['lifetime_score']);
    const lifetimeScore = Number.parseInt(lifetimeRaw[0] ?? '0', 10) || 0;

    await txn.multi();
    await txn.zAdd(completedKey, { member, score: Date.now() / 1000 });
    await txn.hIncrBy(userKey, 'games_played', 1);
    await txn.zAdd(lbKey, { member: userId, score: lifetimeScore });
    const result = await txn.exec();

    if (result !== null) return true;

    if (attempt === TXN_MAX_ATTEMPTS) {
      throw new Error(
        `completeSet: transaction contention for user ${userId} after ${TXN_MAX_ATTEMPTS} attempts`
      );
    }
  }

  throw new Error(`completeSet: unreachable state for user ${userId}`);
};

/** Top N leaderboard entries, highest score first (rank is 1-based). */
export const getLeaderboardTop = async (n: number): Promise<LeaderboardEntry[]> => {
  const rows = await redis.zRange(keys.leaderboard(), 0, Math.max(n, 1) - 1, {
    by: 'rank',
    reverse: true,
  });
  return rows.map((row, index) => ({
    user_id: row.member,
    score: row.score,
    rank: index + 1,
  }));
};

/** Set ids the user has completed (member of `u:{userId}:c`), sorted ascending. */
export const getCompletedSetIds = async (userId: string): Promise<number[]> => {
  const rows = await redis.zRange(keys.completed(userId), 0, -1, { by: 'rank' });
  const ids: number[] = [];
  for (const row of rows) {
    const id = Number.parseInt(row.member, 10);
    if (Number.isSafeInteger(id) && id > 0) ids.push(id);
  }
  return ids.sort((a, b) => a - b);
};

/** 1-based rank from the top of the leaderboard (highest score = 1); null when absent. */
export const getRank = async (userId: string): Promise<number | null> => {
  const [rank, total] = await Promise.all([
    redis.zRank(keys.leaderboard(), userId),
    redis.zCard(keys.leaderboard()),
  ]);
  if (rank === undefined) return null;
  return total - rank;
};
