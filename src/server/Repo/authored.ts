import { redis } from '@devvit/web/server';
import type { Domain, Question, QuestionSet } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { toDomain, toQuestion, toQuestionSet } from './parse';

const parseAll = <T>(
  raw: Record<string, string>,
  parse: (value: string) => T | null
): T[] => {
  const parsedRows: T[] = [];
  for (const value of Object.values(raw)) {
    const parsed = parse(value);
    if (parsed !== null) parsedRows.push(parsed);
  }
  return parsedRows;
};

export const getAuthoredDomains = async (): Promise<Domain[]> =>
  parseAll(await redis.hGetAll(keys.authoredDomains()), toDomain);

export const getAuthoredQuestionSets = async (): Promise<QuestionSet[]> =>
  parseAll(await redis.hGetAll(keys.authoredSets()), toQuestionSet);

export const getAuthoredQuestions = async (setId: number): Promise<Question[]> =>
  parseAll(await redis.hGetAll(keys.authoredQuestions(setId)), toQuestion);

export const countAuthoredQuestions = async (setId: number): Promise<number> =>
  redis.hLen(keys.authoredQuestions(setId));
