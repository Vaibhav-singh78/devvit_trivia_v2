import { redis } from '@devvit/web/server';
import type { Domain, QuestionSet } from '../../shared/schema';
import { DAILY_ADHOC_SET_ID, encodeAnswer, keys } from '../../shared/schema';
import { localAuthoringEnabled } from './flags';
import { toQuestionSet } from './parse';
import { QUESTION_CACHE_TTL_SECONDS } from './question';
import { seedDomains, seedQuestions, seedQuestionSets } from './seed';
import type { NewDomain, NewQuestion, NewQuestionSet, SavedQuestion } from './source';
import { rdbms, RdbmsUnavailableError } from './source';

/**
 * User authoring path: RDBMS write first, then write-through to this
 * installation's cache so the new content is playable immediately.
 * Other installs pick it up via the 12 h metadata sync (domains/sets)
 * or their own 24 h question cache miss (questions + daily refs).
 */

// Dev/playtest fallback: while the content service has no write endpoints,
// create records locally and persist them in the installation's Redis cache so
// the Contribute flow stays testable. Off in production unless explicitly
// enabled via CHRONICLE_LOCAL_AUTHORING=true (see flags.ts).
const fallbackReason = (label: string, error: RdbmsUnavailableError): void => {
  if (!localAuthoringEnabled()) throw error;
  console.warn(`rdbms-api ${label} failed — creating record locally:`, error);
};

const nextIdFrom = (fields: string[], baseline: number[]): number => {
  let max = baseline.reduce((acc, id) => Math.max(acc, id), 0);
  for (const field of fields) {
    const value = Number.parseInt(field, 10);
    if (Number.isFinite(value)) max = Math.max(max, value);
  }
  return max + 1;
};

export const createDomain = async (input: NewDomain): Promise<Domain> => {
  let domain: Domain;
  try {
    domain = await rdbms.saveDomain(input);
  } catch (error) {
    if (!(error instanceof RdbmsUnavailableError)) throw error;
    fallbackReason('saveDomain', error);
    const id = nextIdFrom(
      await redis.hKeys(keys.domains()),
      seedDomains.map((seed) => seed.id)
    );
    domain = { id, ...input };
  }
  await redis.hSet(keys.domains(), { [String(domain.id)]: JSON.stringify(domain) });
  return domain;
};

export const createQuestionSet = async (input: NewQuestionSet): Promise<QuestionSet> => {
  let set: QuestionSet;
  try {
    set = await rdbms.saveQuestionSet(input);
  } catch (error) {
    if (!(error instanceof RdbmsUnavailableError)) throw error;
    fallbackReason('saveQuestionSet', error);

    const cached = await redis.hGetAll(keys.qsets());
    const domainCached = Object.keys(cached).some((field) => {
      const parsed = toQuestionSet(cached[field] ?? '');
      return parsed !== null && parsed.domain_id === input.domain_id;
    });
    if (!domainCached) {
      const backfill: Record<string, string> = {};
      for (const seedSet of seedQuestionSets) {
        if (seedSet.domain_id === input.domain_id) {
          backfill[String(seedSet.set_id)] = JSON.stringify(seedSet);
        }
      }
      if (Object.keys(backfill).length > 0) {
        await redis.hSet(keys.qsets(), backfill);
      }
    }

    const id = nextIdFrom(
      Object.keys(cached),
      seedQuestionSets.map((seed) => seed.set_id)
    );
    set = {
      set_id: id,
      domain_id: input.domain_id,
      no_of_question: 0,
      title: input.title,
      image_url: input.image_url,
      desc: input.desc,
    };
  }
  await redis.hSet(keys.qsets(), { [String(set.set_id)]: JSON.stringify(set) });
  return set;
};

const createLocalQuestion = async (setId: number): Promise<SavedQuestion> => {
  const questionKey = keys.questions(setId);
  const cachedFields = await redis.hKeys(questionKey);
  const baseline = seedQuestions[setId] ?? [];

  if (cachedFields.length === 0 && baseline.length > 0) {
    const backfill: Record<string, string> = {};
    for (const row of baseline) {
      backfill[String(row.question.set_index)] = JSON.stringify(row.question);
    }
    await redis.hSet(questionKey, backfill);
  }

  const indexes = new Set<number>();
  for (const row of baseline) indexes.add(row.question.set_index);
  for (const field of cachedFields) {
    const value = Number.parseInt(field, 10);
    if (Number.isFinite(value)) indexes.add(value);
  }
  const setIndex = indexes.size === 0 ? 0 : Math.max(...indexes) + 1;

  const rawSet = await redis.hGet(keys.qsets(), String(setId));
  const set = rawSet !== undefined ? toQuestionSet(rawSet) : null;
  const noOfQuestion = Math.max(set?.no_of_question ?? 0, indexes.size) + 1;

  return {
    set_index: setIndex,
    added_at: Math.floor(Date.now() / 1000),
    no_of_question: noOfQuestion,
  };
};

export const createQuestion = async (
  setId: number,
  input: NewQuestion
): Promise<SavedQuestion> => {
  let saved: SavedQuestion;
  try {
    saved = await rdbms.saveQuestion(setId, input);
  } catch (error) {
    if (!(error instanceof RdbmsUnavailableError)) throw error;
    fallbackReason('saveQuestion', error);
    saved = await createLocalQuestion(setId);
  }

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
