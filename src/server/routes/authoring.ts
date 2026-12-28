import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { context } from '@devvit/web/server';
import type {
  AuthorDomainResponse,
  AuthorQuestionResponse,
  AuthorSetResponse,
  DomainsResponse,
} from '../../shared/schema';
import { createDomain, createQuestion, createQuestionSet } from '../Repo/authoring';
import { getAllDomains } from '../Repo/domain';
import { getQuestionSet } from '../Repo/qset';
import { RdbmsUnavailableError } from '../Repo/source';
import { createRateLimiter } from './rateLimit';
import {
  isCreateDomainRequest,
  isCreateQuestionRequest,
  isCreateSetRequest,
} from './validation';

type ErrorResponse = {
  status: 'error';
  message: string;
};

const MAX_BODY_BYTES = 16 * 1024;
const writeLimiter = createRateLimiter(20, 60_000);
const authorBodyLimit = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) =>
    c.json<ErrorResponse>(
      { status: 'error', message: 'Request body too large' },
      413
    ),
});

const rateLimitError = (): ErrorResponse | null => {
  const userId = context.userId;
  if (userId === null || userId === undefined) return null;
  const result = writeLimiter.check(userId);
  if (result.allowed) return null;
  return {
    status: 'error',
    message: `Too many submissions — try again in ${result.retryAfterSeconds}s`,
  };
};

export const authoring = new Hono();

const toErrorPayload = (error: unknown, fallback: string): ErrorResponse => {
  if (error instanceof RdbmsUnavailableError) {
    return { status: 'error', message: error.message };
  }
  if (error instanceof Error) {
    return { status: 'error', message: `${fallback}: ${error.message}` };
  }
  return { status: 'error', message: fallback };
};

authoring.get('/domains', async (c) => {
  if (context.userId === null || context.userId === undefined) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to contribute' },
      400
    );
  }

  try {
    const domains = await getAllDomains();
    return c.json<DomainsResponse>({ type: 'domains', domains }, 200);
  } catch (error) {
    console.error('API Author Domains Error:', error);
    return c.json<ErrorResponse>(toErrorPayload(error, 'Failed to load domains'), 400);
  }
});

authoring.post('/domain', authorBodyLimit, async (c) => {
  if (context.userId === null || context.userId === undefined) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to contribute' },
      400
    );
  }
  const limited = rateLimitError();
  if (limited !== null) return c.json<ErrorResponse>(limited, 429);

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
      const domains = await getAllDomains();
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

authoring.post('/set', authorBodyLimit, async (c) => {
  if (context.userId === null || context.userId === undefined) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to contribute' },
      400
    );
  }
  const limited = rateLimitError();
  if (limited !== null) return c.json<ErrorResponse>(limited, 429);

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
    const domains = await getAllDomains();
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

authoring.post('/question', authorBodyLimit, async (c) => {
  if (context.userId === null || context.userId === undefined) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'You must be logged in to contribute' },
      400
    );
  }
  const limited = rateLimitError();
  if (limited !== null) return c.json<ErrorResponse>(limited, 429);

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
          'Body must be { setId: number, question: string (1-500), options: 2-6 unique non-empty strings ≤200 containing correct, correct: string, timeOut: 0-600, level: 1-10, image_url: string (≤500) }',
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
