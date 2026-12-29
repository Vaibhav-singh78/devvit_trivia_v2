import { redis } from '@devvit/web/server';
import type { Question } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { getAuthoredQuestions } from './authored';
import { mergeById } from './authoringRules';
import { getHiddenTargets } from './moderation';
import { questionTarget, setTarget } from './moderationRules';
import { toQuestion } from './parse';
import { rdbms, RdbmsUnavailableError } from './source';

/** Questions are the largest collection — cache-aside with a 24 h TTL. */
export const QUESTION_CACHE_TTL_SECONDS = 24 * 60 * 60;

/**
 * RDBMS-backed (or seed-fallback) questions of one set, cache-aside on
 * `q:{setId}`. Returns [] when the base content service has no such set
 * (e.g. a locally authored set) or is unavailable — callers merge the
 * authored overlay and decide whether an empty result is an error.
 */
export const getBaseQuestions = async (setId: number): Promise<Question[]> => {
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

  let fetched: Awaited<ReturnType<typeof rdbms.fetchQuestions>>;
  try {
    fetched = await rdbms.fetchQuestions(setId);
  } catch (error) {
    if (error instanceof RdbmsUnavailableError) {
      console.warn(`questions ${setId} unavailable from base content:`, error);
      return [];
    }
    throw error;
  }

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

/**
 * Questions of one set ordered by `set_index`: base content merged with the
 * installation's authored questions, minus moderator-hidden rows.
 */
export const getQuestions = async (setId: number): Promise<Question[]> => {
  const hidden = await getHiddenTargets();
  if (hidden.has(setTarget(setId))) {
    throw new RdbmsUnavailableError('This question set is no longer available');
  }
  const isVisible = (question: Question): boolean =>
    !hidden.has(questionTarget(setId, question.set_index));

  const [base, authored] = await Promise.all([
    getBaseQuestions(setId),
    getAuthoredQuestions(setId),
  ]);
  const visible = mergeById(base, authored, (question) => question.set_index)
    .filter(isVisible)
    .sort((a, b) => a.set_index - b.set_index);
  if (visible.length === 0) {
    throw new RdbmsUnavailableError('No questions found');
  }
  return visible;
};
