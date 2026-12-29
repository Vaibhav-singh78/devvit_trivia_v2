import { redis } from '@devvit/web/server';
import type { Domain, Question, QuestionSet } from '../../shared/schema';
import { DAILY_ADHOC_SET_ID, encodeAnswer, keys } from '../../shared/schema';
import { getAuthoredQuestions } from './authored';
import { LOCAL_ID_FLOOR, nextIdFrom } from './authoringRules';
import { getBaseQuestions } from './question';
import { getQuestionSet } from './qset';
import { seedDomains, seedQuestionSets } from './seed';

/**
 * User authoring path: the external content service is GET-only, so every
 * user contribution is stored in this installation's Redis under dedicated
 * `a:*` keys (no TTL) and merged onto the fetched content on reads. The
 * Contribute flow works the same in playtest and production.
 */

export type NewDomain = {
  parent_id: number;
  image_url: string;
  title: string;
  desc: string;
};

export type NewQuestionSet = {
  domain_id: number;
  image_url: string;
  title: string;
  desc: string;
};

export type NewQuestion = {
  question: string;
  options: string[];
  correct: string;
  image_url: string;
  timeOut: number;
  level: number;
};

/** Identity + total question count for a created question. */
export type SavedQuestion = {
  set_index: number;
  added_at: number;
  no_of_question: number;
};

export const createDomain = async (input: NewDomain): Promise<Domain> => {
  const [cachedFields, authoredFields] = await Promise.all([
    redis.hKeys(keys.domains()),
    redis.hKeys(keys.authoredDomains()),
  ]);
  const id = nextIdFrom(
    [...cachedFields, ...authoredFields],
    seedDomains.map((seed) => seed.id),
    LOCAL_ID_FLOOR
  );
  const domain: Domain = { id, ...input };
  await redis.hSet(keys.authoredDomains(), {
    [String(id)]: JSON.stringify(domain),
  });
  return domain;
};

export const createQuestionSet = async (
  input: NewQuestionSet
): Promise<QuestionSet> => {
  const [cachedFields, authoredFields] = await Promise.all([
    redis.hKeys(keys.qsets()),
    redis.hKeys(keys.authoredSets()),
  ]);
  const setId = nextIdFrom(
    [...cachedFields, ...authoredFields],
    seedQuestionSets.map((seed) => seed.set_id),
    LOCAL_ID_FLOOR
  );
  const set: QuestionSet = {
    set_id: setId,
    domain_id: input.domain_id,
    no_of_question: 0,
    title: input.title,
    image_url: input.image_url,
    desc: input.desc,
  };
  await redis.hSet(keys.authoredSets(), {
    [String(setId)]: JSON.stringify(set),
  });
  return set;
};

export const createQuestion = async (
  setId: number,
  input: NewQuestion
): Promise<SavedQuestion> => {
  const [baseQuestions, authoredQuestions] = await Promise.all([
    getBaseQuestions(setId),
    getAuthoredQuestions(setId),
  ]);
  const indexes = new Set<number>();
  for (const question of baseQuestions) indexes.add(question.set_index);
  for (const question of authoredQuestions) indexes.add(question.set_index);
  const setIndex = indexes.size === 0 ? 0 : Math.max(...indexes) + 1;

  const addedAt = Math.floor(Date.now() / 1000);
  const question: Question = {
    question: input.question,
    answer: encodeAnswer(input.options, input.correct),
    imageURL: input.image_url,
    timeOut: input.timeOut,
    set_index: setIndex,
    level: input.level,
  };
  await Promise.all([
    redis.hSet(keys.authoredQuestions(setId), {
      [String(setIndex)]: JSON.stringify(question),
    }),
    redis.zAdd(keys.adhocRefs(DAILY_ADHOC_SET_ID), {
      member: `${setId}:${setIndex}`,
      score: addedAt,
    }),
  ]);

  const set = await getQuestionSet(setId);
  return {
    set_index: setIndex,
    added_at: addedAt,
    no_of_question: set?.no_of_question ?? 1,
  };
};
