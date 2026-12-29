import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { context, reddit } from '@devvit/web/server';
import type {
  AuthorDomainResponse,
  AuthorQuestionResponse,
  AuthorSetResponse,
  DomainsResponse,
  SubmissionKind,
  SubmissionRecord,
} from '../../shared/schema';
import { createDomain, createQuestion, createQuestionSet } from '../Repo/authoring';
import { getAllDomains } from '../Repo/domain';
import { recordSubmission } from '../Repo/moderation';
import { domainTarget, questionTarget, setTarget } from '../Repo/moderationRules';
import { getQuestionSet } from '../Repo/qset';
import { RdbmsUnavailableError } from '../Repo/source';
import {
  formatDomainSubmission,
  formatQuestionSubmission,
  formatSetSubmission,
} from '../Repo/ugc';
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

const currentUsername = (): string | null => {
  const username = context.username;
  return username !== undefined && username !== '' ? username : null;
};

/**
 * Every submitted item must exist on a reportable Reddit surface first: it is
 * posted as a comment authored by the submitting user (User Actions,
 * runAs: 'USER') on the app post. If that fails, nothing is saved.
 */
const publishSubmission = async (text: string): Promise<string | null> => {
  const postId = context.postId;
  if (postId === undefined) {
    console.error('API Author Publish Error: postId missing from context');
    return null;
  }
  try {
    const comment = await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    return comment.id;
  } catch (error) {
    console.error('API Author Publish Error:', error);
    return null;
  }
};

const publishFailed = (): ErrorResponse => ({
  status: 'error',
  message: 'Could not publish your submission as a comment — please try again',
});

/**
 * Links the published comment to the stored content so moderators can review
 * and take it down. Failing to record it must not lose an already-saved item.
 */
const recordSubmissionSafe = async (
  commentId: string,
  kind: SubmissionKind,
  target: string,
  title: string
): Promise<void> => {
  const record: SubmissionRecord = {
    id: commentId,
    kind,
    target,
    title,
    username: currentUsername(),
    created_at: Date.now(),
    status: 'visible',
  };
  try {
    await recordSubmission(record);
  } catch (error) {
    console.error('API Author Record Error:', error);
  }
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
    let parentTitle: string | null = null;
    if (body.parent_id !== 0) {
      const domains = await getAllDomains();
      const parent = domains.find((row) => row.id === body.parent_id);
      if (parent === undefined) {
        return c.json<ErrorResponse>(
          { status: 'error', message: `Unknown parent domain ${body.parent_id}` },
          400
        );
      }
      parentTitle = parent.title;
    }
    const commentId = await publishSubmission(
      formatDomainSubmission({
        username: currentUsername(),
        title: body.title.trim(),
        desc: body.desc.trim(),
        parentTitle,
      })
    );
    if (commentId === null) {
      return c.json<ErrorResponse>(publishFailed(), 502);
    }
    const domain = await createDomain({
      parent_id: body.parent_id,
      title: body.title.trim(),
      desc: body.desc.trim(),
      image_url: body.image_url.trim(),
    });
    await recordSubmissionSafe(
      commentId,
      'domain',
      domainTarget(domain.id),
      domain.title
    );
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
    const domain = domains.find((row) => row.id === body.domain_id);
    if (domain === undefined) {
      return c.json<ErrorResponse>(
        { status: 'error', message: `Unknown domain ${body.domain_id}` },
        400
      );
    }
    const commentId = await publishSubmission(
      formatSetSubmission({
        username: currentUsername(),
        title: body.title.trim(),
        desc: body.desc.trim(),
        domainTitle: domain.title,
      })
    );
    if (commentId === null) {
      return c.json<ErrorResponse>(publishFailed(), 502);
    }
    const set = await createQuestionSet({
      domain_id: body.domain_id,
      title: body.title.trim(),
      desc: body.desc.trim(),
      image_url: body.image_url.trim(),
    });
    await recordSubmissionSafe(commentId, 'set', setTarget(set.set_id), set.title);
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
    const commentId = await publishSubmission(
      formatQuestionSubmission({
        username: currentUsername(),
        setTitle: set.title,
        question: body.question.trim(),
        options: body.options,
        correct: body.correct,
      })
    );
    if (commentId === null) {
      return c.json<ErrorResponse>(publishFailed(), 502);
    }
    const saved = await createQuestion(body.setId, {
      question: body.question.trim(),
      options: body.options,
      correct: body.correct,
      image_url: body.image_url.trim(),
      timeOut: body.timeOut,
      level: body.level,
    });
    await recordSubmissionSafe(
      commentId,
      'question',
      questionTarget(body.setId, saved.set_index),
      body.question.trim()
    );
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
