import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import type {
  AnswerFlag,
  AnswerRequest,
  AnswerResponse,
  DailyResponse,
  DomainsResponse,
  InitResponse,
  QuestionPayload,
  QuestionsResponse,
  SetsResponse,
  UserStats,
} from '../../shared/schema';
import {
  decodeAnswer,
  keys,
  pointsForLevel,
  toAnswerFlag,
} from '../../shared/schema';
import { getDailyQuestions } from '../Repo/daily';
import { getDomains } from '../Repo/domain';
import { getQuestionSet, getQuestionSetsByDomain } from '../Repo/qset';
import { getQuestions } from '../Repo/question';
import {
  AlreadyAnsweredError,
  completeSet,
  getLeaderboardTop,
  getRank,
  getSetProgress,
  getStats,
  recordAnswer,
} from '../Repo/user';
import { authoring } from './authoring';

type ErrorResponse = {
  status: 'error';
  message: string;
};

const err = (message: string): ErrorResponse => ({ status: 'error', message });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isUint = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isAnswerRequest = (value: unknown): value is AnswerRequest => {
  if (!isRecord(value)) return false;
  return (
    isUint(value.setId) &&
    isUint(value.questionIndex) &&
    typeof value.choice === 'string' &&
    typeof value.timed_out === 'boolean'
  );
};

/** Digits-only query/path id (DEVVIT_API.md validation style); null when absent/malformed. */
const parseId = (raw: string | undefined): number | null => {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) ? value : null;
};

/** Logged-in identity for stats/leaderboard keys; null when logged out. */
const identity = (): string | null => {
  const name = context.username ?? context.userId;
  return name !== undefined && name !== '' ? name : null;
};

const reportError = (scope: string, error: unknown): ErrorResponse => {
  console.error(`${scope}:`, error);
  return err(error instanceof Error ? error.message : 'Unknown error');
};

export const api = new Hono();

api.get('/init', async (c) => {
  const postId = context.postId;
  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json(err('postId is required but missing from context'), 400);
  }

  try {
    const user = identity();
    const [stats, rank, top, domains] = await Promise.all([
      user !== null ? getStats(user) : Promise.resolve(null),
      user !== null ? getRank(user) : Promise.resolve(null),
      getLeaderboardTop(10),
      getDomains(0),
    ]);

    return c.json<InitResponse>(
      {
        type: 'init',
        postId,
        username: user ?? 'guest',
        stats,
        rank,
        top,
        domains,
      },
      200
    );
  } catch (error) {
    return c.json(reportError(`API Init Error for post ${postId}`, error), 500);
  }
});

api.get('/sets', async (c) => {
  const domainId = parseId(c.req.query('domainId'));
  if (domainId === null) {
    return c.json(err('domainId query parameter is required'), 400);
  }

  try {
    const sets = await getQuestionSetsByDomain(domainId);
    return c.json<SetsResponse>({ type: 'sets', sets }, 200);
  } catch (error) {
    return c.json(reportError(`API Sets Error for domain ${domainId}`, error), 500);
  }
});

api.get('/domains', async (c) => {
  const raw = c.req.query('parentId');
  const parentId = raw === undefined ? 0 : parseId(raw);
  if (parentId === null) {
    return c.json(err('parentId must be a non-negative integer'), 400);
  }

  try {
    const domains = await getDomains(parentId);
    return c.json<DomainsResponse>({ type: 'domains', domains }, 200);
  } catch (error) {
    return c.json(reportError(`API Domains Error for parent ${parentId}`, error), 500);
  }
});

api.get('/questions', async (c) => {
  const setId = parseId(c.req.query('setId'));
  if (setId === null) {
    return c.json(err('setId query parameter is required'), 400);
  }

  try {
    const rows = await getQuestions(setId);
    const questions: QuestionPayload[] = [];
    for (const question of rows) {
      const decoded = decodeAnswer(question.answer);
      if (decoded === null) continue;
      const { answer: _answer, ...rest } = question;
      questions.push({ ...rest, set_id: setId, options: decoded.options });
    }
    return c.json<QuestionsResponse>({ type: 'questions', questions }, 200);
  } catch (error) {
    return c.json(reportError(`API Questions Error for set ${setId}`, error), 500);
  }
});

api.get('/daily', async (c) => {
  const user = identity();
  if (user === null) {
    return c.json(err('Login required'), 401);
  }

  try {
    const response: DailyResponse = await getDailyQuestions(user);
    return c.json(response, 200);
  } catch (error) {
    return c.json(reportError('API Daily Error', error), 500);
  }
});

api.post('/answer', async (c) => {
  const user = identity();
  if (user === null) {
    return c.json(err('Login required'), 401);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(err('Invalid JSON body'), 400);
  }
  if (!isAnswerRequest(body)) {
    return c.json(err('Invalid answer request'), 400);
  }
  const { setId, questionIndex, choice, timed_out } = body;

  try {
    const questions = await getQuestions(setId);
    const question = questions.find((row) => row.set_index === questionIndex);
    if (question === undefined) {
      return c.json(err('Question not found'), 404);
    }
    const decoded = decodeAnswer(question.answer);
    if (decoded === null) {
      return c.json(err('Malformed answer data'), 500);
    }

    const set = await getQuestionSet(setId);
    const domainId = set !== null ? set.domain_id : 0;

    let flag: AnswerFlag = timed_out
      ? 't'
      : choice === decoded.correct
        ? 'c'
        : 'w';
    let correct = flag === 'c';
    let points = correct ? pointsForLevel(question.level) : 0;

    let stats: UserStats;
    try {
      const result = await recordAnswer(user, {
        correct,
        points,
        domainId,
        setId,
        questionIndex,
        flag,
      });
      stats = result.stats;
    } catch (error) {
      if (!(error instanceof AlreadyAnsweredError)) throw error;
      // Replay: rebuild the response from the stored flag (page refresh mid-quiz).
      const existing = await redis.get(
        keys.answered(user, setId, questionIndex)
      );
      const storedFlag = toAnswerFlag(existing ?? null);
      const storedStats = await getStats(user);
      if (storedFlag === null || storedStats === null) throw error;
      flag = storedFlag;
      correct = storedFlag === 'c';
      points = correct ? pointsForLevel(question.level) : 0;
      stats = storedStats;
    }

    const progress = await getSetProgress(user, setId, questions);
    if (Object.keys(progress.answered).length >= questions.length) {
      await completeSet(user, setId);
    }

    return c.json<AnswerResponse>(
      {
        type: 'answer',
        correct,
        correct_answer: decoded.correct,
        points,
        stats,
        progress,
      },
      200
    );
  } catch (error) {
    return c.json(reportError(`API Answer Error for ${setId}:${questionIndex}`, error), 500);
  }
});

api.route('/authoring', authoring);
