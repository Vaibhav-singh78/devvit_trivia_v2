import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { context, reddit } from '@devvit/web/server';
import type {
  ModActionResponse,
  ModQueueResponse,
} from '../../shared/schema';
import {
  getSubmission,
  hideTarget,
  listSubmissions,
  setSubmissionStatus,
  unhideTarget,
} from '../Repo/moderation';
import { canModerate } from '../Repo/moderationRules';
import { createRateLimiter } from './rateLimit';
import { isModActionRequest } from './validation';

type ErrorResponse = {
  status: 'error';
  message: string;
};

type AccessFailure = {
  status: 403 | 429;
  payload: ErrorResponse;
};

const MAX_BODY_BYTES = 16 * 1024;
const actionLimiter = createRateLimiter(60, 60_000);
const modBodyLimit = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) =>
    c.json<ErrorResponse>(
      { status: 'error', message: 'Request body too large' },
      413
    ),
});

const forbidden = (): ErrorResponse => ({
  status: 'error',
  message: 'Moderator access required',
});

/** Moderator of this subreddit with full or content (`posts`) permissions. */
export const isModerator = async (): Promise<boolean> => {
  if (context.userId === null || context.userId === undefined) return false;
  try {
    const user = await reddit.getCurrentUser();
    if (user === undefined) return false;
    const permissions = await user.getModPermissionsForSubreddit(
      context.subredditName
    );
    return canModerate(permissions);
  } catch (error) {
    console.error('API Mod Permission Error:', error);
    return false;
  }
};

const checkModAccess = async (): Promise<AccessFailure | null> => {
  if (!(await isModerator())) return { status: 403, payload: forbidden() };
  const userId = context.userId;
  if (userId === null || userId === undefined) {
    return { status: 403, payload: forbidden() };
  }
  const limit = actionLimiter.check(userId);
  if (!limit.allowed) {
    return {
      status: 429,
      payload: {
        status: 'error',
        message: `Too many moderation actions — try again in ${limit.retryAfterSeconds}s`,
      },
    };
  }
  return null;
};

const isCommentId = (value: string): value is `t1_${string}` =>
  value.startsWith('t1_') && /^[a-z0-9]+$/i.test(value.slice(3));

const parseActionId = async (request: {
  json: () => Promise<unknown>;
}): Promise<string | null> => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  if (!isModActionRequest(body)) return null;
  const id = body.id.trim();
  return isCommentId(id) ? id : null;
};

const removeComment = async (commentId: `t1_${string}`): Promise<boolean> => {
  try {
    const comment = await reddit.getCommentById(commentId);
    await comment.remove();
    return true;
  } catch (error) {
    console.warn('API Mod Comment Remove Warning:', error);
    return false;
  }
};

export const mod = new Hono();

mod.get('/queue', async (c) => {
  if (!(await isModerator())) {
    return c.json<ErrorResponse>(forbidden(), 403);
  }
  try {
    const submissions = await listSubmissions();
    return c.json<ModQueueResponse>({ type: 'mod-queue', submissions }, 200);
  } catch (error) {
    console.error('API Mod Queue Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to load submissions' },
      500
    );
  }
});

mod.post('/remove', modBodyLimit, async (c) => {
  const failure = await checkModAccess();
  if (failure !== null) return c.json<ErrorResponse>(failure.payload, failure.status);

  const id = await parseActionId(c.req);
  if (id === null) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Body must be { id: string } with a t1_ comment id' },
      400
    );
  }

  try {
    const record = await getSubmission(id);
    if (record === null) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Unknown submission' },
        404
      );
    }
    if (record.status === 'removed') {
      return c.json<ModActionResponse>(
        { type: 'mod-action', id: record.id, status: record.status, comment_removed: false },
        200
      );
    }
    await hideTarget(record.target);
    const updated = await setSubmissionStatus(record, 'removed');
    const commentRemoved = isCommentId(record.id)
      ? await removeComment(record.id)
      : false;
    return c.json<ModActionResponse>(
      {
        type: 'mod-action',
        id: updated.id,
        status: updated.status,
        comment_removed: commentRemoved,
      },
      200
    );
  } catch (error) {
    console.error(`API Mod Remove Error for ${id}:`, error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to remove the submission' },
      500
    );
  }
});

mod.post('/restore', modBodyLimit, async (c) => {
  const failure = await checkModAccess();
  if (failure !== null) return c.json<ErrorResponse>(failure.payload, failure.status);

  const id = await parseActionId(c.req);
  if (id === null) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Body must be { id: string } with a t1_ comment id' },
      400
    );
  }

  try {
    const record = await getSubmission(id);
    if (record === null) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Unknown submission' },
        404
      );
    }
    if (record.status === 'visible') {
      return c.json<ModActionResponse>(
        { type: 'mod-action', id: record.id, status: record.status, comment_removed: false },
        200
      );
    }
    await unhideTarget(record.target);
    const updated = await setSubmissionStatus(record, 'visible');
    return c.json<ModActionResponse>(
      {
        type: 'mod-action',
        id: updated.id,
        status: updated.status,
        comment_removed: false,
      },
      200
    );
  } catch (error) {
    console.error(`API Mod Restore Error for ${id}:`, error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to restore the submission' },
      500
    );
  }
});
