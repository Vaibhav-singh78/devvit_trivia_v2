import { redis } from '@devvit/web/server';
import type { Question } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { toQuestion } from './parse';
import { rdbms } from './source';

/** Questions are the largest collection — cache-aside with a 24 h TTL. */
export const QUESTION_CACHE_TTL_SECONDS = 24 * 60 * 60;

/**
 * Questions of one set ordered by `set_index`, cache-aside on `q:{setId}`.
 * Service failures and empty sets propagate as RdbmsUnavailableError
 * from the source ("No questions found").
 */
export const getQuestions = async (setId: number): Promise<Question[]> => {
  const key = keys.questions(setId);

  const cached = await redis.hGetAll(key);
  const fields = Object.keys(cached);
  if (fields.length > 0) {
    const parsed = fields
      .map((field) => toQuestion(cached[field] ?? ''))
      .filter((question): question is Question => question !== null);
    if (parsed.length > 0) {
      return parsed.sort((a, b) => a.set_index - b.set_index);
    }
  }

  const fetched = await rdbms.fetchQuestions(setId);
  const backfill: Record<string, string> = {};
  for (const row of fetched) {
    backfill[String(row.question.set_index)] = JSON.stringify(row.question);
  }
  await Promise.all([
    redis.hSet(key, backfill),
    redis.expire(key, QUESTION_CACHE_TTL_SECONDS),
  ]);

  return fetched
    .map((row) => row.question)
    .sort((a, b) => a.set_index - b.set_index);
};
