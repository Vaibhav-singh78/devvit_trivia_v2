import { redis } from '@devvit/web/server';
import type { Domain, QuestionSet } from '../../shared/schema';
import { DAILY_ADHOC_SET_ID, encodeAnswer, keys } from '../../shared/schema';
import { toQuestionSet } from './parse';
import { QUESTION_CACHE_TTL_SECONDS } from './question';
import type { NewDomain, NewQuestion, NewQuestionSet, SavedQuestion } from './source';
import { rdbms } from './source';

/**
 * User authoring path: RDBMS write first, then write-through to this
 * installation's cache so the new content is playable immediately.
 * Other installs pick it up via the 12 h metadata sync (domains/sets)
 * or their own 24 h question cache miss (questions + daily refs).
 */

export const createDomain = async (input: NewDomain): Promise<Domain> => {
  const domain = await rdbms.saveDomain(input);
  await redis.hSet(keys.domains(), { [String(domain.id)]: JSON.stringify(domain) });
  return domain;
};

export const createQuestionSet = async (input: NewQuestionSet): Promise<QuestionSet> => {
  const set = await rdbms.saveQuestionSet(input);
  await redis.hSet(keys.qsets(), { [String(set.set_id)]: JSON.stringify(set) });
  return set;
};

export const createQuestion = async (
  setId: number,
  input: NewQuestion
): Promise<SavedQuestion> => {
  const saved = await rdbms.saveQuestion(setId, input);

  const question = {
    question: input.question,
    answer: encodeAnswer(input.options, input.correct),
    imageURL: input.image_url,
    timeOut: input.timeOut,
    set_index: saved.set_index,
    level: input.level,
  };
  await Promise.all([
    redis.hSet(keys.questions(setId), {
      [String(saved.set_index)]: JSON.stringify(question),
    }),
    redis.expire(keys.questions(setId), QUESTION_CACHE_TTL_SECONDS),
    redis.zAdd(keys.adhocRefs(DAILY_ADHOC_SET_ID), {
      member: `${setId}:${saved.set_index}`,
      score: saved.added_at,
    }),
  ]);

  const qsetsKey = keys.qsets();
  const rawSet = await redis.hGet(qsetsKey, String(setId));
  if (rawSet !== undefined) {
    const parsed = toQuestionSet(rawSet);
    if (parsed !== null) {
      await redis.hSet(qsetsKey, {
        [String(setId)]: JSON.stringify({
          ...parsed,
          no_of_question: saved.no_of_question,
        }),
      });
    }
  }

  return saved;
};
