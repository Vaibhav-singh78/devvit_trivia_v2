import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type {
  AuthorDomainResponse,
  AuthorQuestionResponse,
  AuthorSetResponse,
  CreateDomainRequest,
  CreateQuestionRequest,
  CreateSetRequest,
} from '../../shared/schema';
import { createDomain, createQuestion, createQuestionSet } from '../Repo/authoring';
import { getDomains } from '../Repo/domain';
import { getQuestionSet } from '../Repo/qset';
import { RdbmsUnavailableError } from '../Repo/source';

type ErrorResponse = {
  status: 'error';
  message: string;
};

const MAX_TITLE = 80;
const MAX_DESC = 500;
const MAX_IMAGE_URL = 500;
const MAX_QUESTION = 500;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;
const MAX_LEVEL = 10;
const MAX_TIMEOUT = 600;

export const authoring = new Hono();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const toErrorPayload = (error: unknown, fallback: string): ErrorResponse => {
  if (error instanceof RdbmsUnavailableError) {
    return { status: 'error', message: error.message };
  }
  if (error instanceof Error) {
    return { status: 'error', message: `${fallback}: ${error.message}` };
  }
  return { status: 'error', message: fallback };
};

const isIntInRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

const isNonEmptyText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;

const isShortText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length <= max;

const isCreateDomainRequest = (value: unknown): value is CreateDomainRequest =>
  isRecord(value) &&
  isIntInRange(value.parent_id, 0, Number.MAX_SAFE_INTEGER) &&
  isNonEmptyText(value.title, MAX_TITLE) &&
  isShortText(value.desc, MAX_DESC) &&
  isShortText(value.image_url, MAX_IMAGE_URL);

const isCreateSetRequest = (value: unknown): value is CreateSetRequest =>
  isRecord(value) &&
  isIntInRange(value.domain_id, 1, Number.MAX_SAFE_INTEGER) &&
  isNonEmptyText(value.title, MAX_TITLE) &&
  isShortText(value.desc, MAX_DESC) &&
  isShortText(value.image_url, MAX_IMAGE_URL);

const isCreateQuestionRequest = (value: unknown): value is CreateQuestionRequest =>
  isRecord(value) &&
  isIntInRange(value.setId, 1, Number.MAX_SAFE_INTEGER) &&
  isNonEmptyText(value.question, MAX_QUESTION) &&
  Array.isArray(value.options) &&
  value.options.length >= MIN_OPTIONS &&
  value.options.length <= MAX_OPTIONS &&
  value.options.every(
    (option: unknown) => typeof option === 'string' && option.trim().length > 0
  ) &&
  new Set(value.options).size === value.options.length &&
  typeof value.correct === 'string' &&
  value.options.includes(value.correct) &&
  isIntInRange(value.timeOut, 0, MAX_TIMEOUT) &&
  isIntInRange(value.level, 1, MAX_LEVEL) &&
  isShortText(value.image_url, MAX_IMAGE_URL);

authoring.post('/domain', async (c) => {
  if (context.userId === null || context.userId === undefined) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to contribute' },
      400
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid JSON body' }, 400);
  }
  if (!isCreateDomainRequest(body)) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          'Body must be { parent_id: number, title: string (1-80), desc: string (≤500), image_url: string (≤500) }',
      },
      400
    );
  }

  try {
    if (body.parent_id !== 0) {
      const domains = await getDomains();
      if (!domains.some((domain) => domain.id === body.parent_id)) {
        return c.json<ErrorResponse>(
          { status: 'error', message: `Unknown parent domain ${body.parent_id}` },
          400
        );
      }
    }
    const domain = await createDomain({
      parent_id: body.parent_id,
      title: body.title.trim(),
      desc: body.desc.trim(),
      image_url: body.image_url.trim(),
    });
    return c.json<AuthorDomainResponse>({ type: 'author-domain', domain }, 200);
  } catch (error) {
    console.error('API Author Domain Error:', error);
    return c.json<ErrorResponse>(toErrorPayload(error, 'Failed to create domain'), 400);
  }
});

authoring.post('/set', async (c) => {
  if (context.userId === null || context.userId === undefined) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to contribute' },
      400
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid JSON body' }, 400);
  }
  if (!isCreateSetRequest(body)) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          'Body must be { domain_id: number, title: string (1-80), desc: string (≤500), image_url: string (≤500) }',
      },
      400
    );
  }

  try {
    const domains = await getDomains();
    if (!domains.some((domain) => domain.id === body.domain_id)) {
      return c.json<ErrorResponse>(
        { status: 'error', message: `Unknown domain ${body.domain_id}` },
        400
      );
    }
    const set = await createQuestionSet({
      domain_id: body.domain_id,
      title: body.title.trim(),
      desc: body.desc.trim(),
      image_url: body.image_url.trim(),
    });
    return c.json<AuthorSetResponse>({ type: 'author-set', set }, 200);
  } catch (error) {
    console.error('API Author Set Error:', error);
    return c.json<ErrorResponse>(toErrorPayload(error, 'Failed to create question set'), 400);
  }
});

authoring.post('/question', async (c) => {
  if (context.userId === null || context.userId === undefined) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to contribute' },
      400
    );
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid JSON body' }, 400);
  }
  if (!isCreateQuestionRequest(body)) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          'Body must be { setId: number, question: string (1-500), options: 2-6 unique non-empty strings containing correct, correct: string, timeOut: 0-600, level: 1-10, image_url: string (≤500) }',
      },
      400
    );
  }

  try {
    const set = await getQuestionSet(body.setId);
    if (set === null) {
      return c.json<ErrorResponse>(
        { status: 'error', message: `Unknown question set ${body.setId}` },
        400
      );
    }
    const saved = await createQuestion(body.setId, {
      question: body.question.trim(),
      options: body.options,
      correct: body.correct,
      image_url: body.image_url.trim(),
      timeOut: body.timeOut,
      level: body.level,
    });
    return c.json<AuthorQuestionResponse>(
      {
        type: 'author-question',
        set_id: body.setId,
        set_index: saved.set_index,
        added_at: saved.added_at,
        no_of_question: saved.no_of_question,
      },
      200
    );
  } catch (error) {
    console.error('API Author Question Error:', error);
    return c.json<ErrorResponse>(toErrorPayload(error, 'Failed to create question'), 400);
  }
});
