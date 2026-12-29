import { redis } from '@devvit/web/server';
import type { QuestionSet } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { countAuthoredQuestions, getAuthoredQuestionSets } from './authored';
import { mergeById } from './authoringRules';
import { getHiddenTargets } from './moderation';
import { setTarget } from './moderationRules';
import { toQuestionSet } from './parse';
import { rdbms } from './source';

const parseAll = (raw: Record<string, string>): QuestionSet[] =>
  Object.keys(raw)
    .map((field) => toQuestionSet(raw[field] ?? ''))
    .filter((set): set is QuestionSet => set !== null);

/** Adds this installation's authored question count to a base set counter. */
const withAuthoredCount = async (set: QuestionSet): Promise<QuestionSet> => {
  const extra = await countAuthoredQuestions(set.set_id);
  return extra > 0
    ? { ...set, no_of_question: set.no_of_question + extra }
    : set;
};

/**
 * Single set by id: authored overlay first, then cache-aside on the `qsets`
 * collection hash. Returns null when the set does not exist or is hidden.
 */
export const getQuestionSet = async (setId: number): Promise<QuestionSet | null> => {
  const hidden = await getHiddenTargets();
  if (hidden.has(setTarget(setId))) return null;
  const key = keys.qsets();

  const authored = await redis.hGet(keys.authoredSets(), String(setId));
  if (authored !== undefined) {
    const parsed = toQuestionSet(authored);
    if (parsed !== null) return withAuthoredCount(parsed);
  }

  const cached = await redis.hGet(key, String(setId));
  if (cached !== undefined) {
    const parsed = toQuestionSet(cached);
    if (parsed !== null) return withAuthoredCount(parsed);
  }

  const set = await rdbms.fetchQuestionSet(setId);
  if (set === null) return null;

  await redis.hSet(key, { [String(setId)]: JSON.stringify(set) });
  return withAuthoredCount(set);
};

/**
 * Sets of one domain: base content (cache-aside on the shared `qsets` hash;
 * the service has no list-all endpoint — a miss fetches just this domain)
 * merged with this installation's authored sets, minus hidden rows.
 * Authored set rows carry `no_of_question: 0`; the live count is always
 * derived by adding the authored questions stored for the set.
 */
export const getQuestionSetsByDomain = async (
  domainId: number
): Promise<QuestionSet[]> => {
  const key = keys.qsets();
  const hidden = await getHiddenTargets();
  const isVisible = (set: QuestionSet): boolean => !hidden.has(setTarget(set.set_id));

  const cached = await redis.hGetAll(key);
  let base = parseAll(cached).filter((set) => set.domain_id === domainId);
  if (base.length === 0) {
    const fetched = await rdbms.fetchQuestionSets(domainId);
    if (fetched.length > 0) {
      const backfill: Record<string, string> = {};
      for (const set of fetched) {
        backfill[String(set.set_id)] = JSON.stringify(set);
      }
      await redis.hSet(key, backfill);
      base = fetched;
    }
  }

  const authored = (await getAuthoredQuestionSets()).filter(
    (set) => set.domain_id === domainId
  );
  const merged = mergeById(base, authored, (set) => set.set_id).filter(isVisible);
  const withCounts = await Promise.all(merged.map(withAuthoredCount));
  return withCounts.sort((a, b) => a.set_id - b.set_id);
};
