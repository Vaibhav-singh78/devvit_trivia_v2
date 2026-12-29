import { redis } from '@devvit/web/server';
import type { QuestionSet } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { getHiddenTargets } from './moderation';
import { setTarget } from './moderationRules';
import { toQuestionSet } from './parse';
import { rdbms } from './source';

const parseAll = (raw: Record<string, string>): QuestionSet[] =>
  Object.keys(raw)
    .map((field) => toQuestionSet(raw[field] ?? ''))
    .filter((set): set is QuestionSet => set !== null);

/** Single set by id, cache-aside on the `qsets` collection hash. */
export const getQuestionSet = async (setId: number): Promise<QuestionSet | null> => {
  const hidden = await getHiddenTargets();
  if (hidden.has(setTarget(setId))) return null;
  const key = keys.qsets();

  const cached = await redis.hGet(key, String(setId));
  if (cached !== undefined) {
    const parsed = toQuestionSet(cached);
    if (parsed !== null) return parsed;
  }

  const set = await rdbms.fetchQuestionSet(setId);
  if (set === null) return null;

  await redis.hSet(key, { [String(setId)]: JSON.stringify(set) });
  return set;
};

/**
 * Sets of one domain, cache-aside on the shared `qsets` hash (the service
 * has no list-all endpoint — a miss fetches just this domain). An empty
 * service result is a normal "domain has no sets"; no negative caching,
 * the 12 h sync reconciles deletions.
 */
export const getQuestionSetsByDomain = async (
  domainId: number
): Promise<QuestionSet[]> => {
  const key = keys.qsets();
  const hidden = await getHiddenTargets();
  const isVisible = (set: QuestionSet): boolean => !hidden.has(setTarget(set.set_id));

  const cached = await redis.hGetAll(key);
  const parsed = parseAll(cached).filter((set) => set.domain_id === domainId);
  if (parsed.length > 0) return parsed.filter(isVisible);

  const sets = await rdbms.fetchQuestionSets(domainId);
  if (sets.length === 0) return [];

  const backfill: Record<string, string> = {};
  for (const set of sets) {
    backfill[String(set.set_id)] = JSON.stringify(set);
  }
  await redis.hSet(key, backfill);
  return sets.filter(isVisible);
};
