import { redis } from '@devvit/web/server';
import type { Question } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { getHiddenTargets } from './moderation';
import { questionTarget, setTarget } from './moderationRules';
import { toQuestion } from './parse';
import { rdbms, RdbmsUnavailableError } from './source';

/** Questions are the largest collection — cache-aside with a 24 h TTL. */
export const QUESTION_CACHE_TTL_SECONDS = 24 * 60 * 60;

/**
 * Questions of one set ordered by `set_index`, cache-aside on `q:{setId}`.
 * Service failures and empty sets propagate as RdbmsUnavailableError
 * from the source ("No questions found").
 */
export const getQuestions = async (setId: number): Promise<Question[]> => {
  const hidden = await getHiddenTargets();
  if (hidden.has(setTarget(setId))) {
    throw new RdbmsUnavailableError('This question set is no longer available');
  }
  const isVisible = (question: Question): boolean =>
    !hidden.has(questionTarget(setId, question.set_index));
  const key = keys.questions(setId);

  const cached = await redis.hGetAll(key);
  const fields = Object.keys(cached);
  if (fields.length > 0) {
    const parsed = fields
      .map((field) => toQuestion(cached[field] ?? ''))
      .filter((question): question is Question => question !== null);
    if (parsed.length > 0) {
      const visible = parsed
        .filter(isVisible)
        .sort((a, b) => a.set_index - b.set_index);
      if (visible.length > 0) return visible;
      throw new RdbmsUnavailableError('No questions found');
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

  const visible = fetched
    .map((row) => row.question)
    .filter(isVisible)
    .sort((a, b) => a.set_index - b.set_index);
  if (visible.length === 0) {
    throw new RdbmsUnavailableError('No questions found');
  }
  return visible;
};
