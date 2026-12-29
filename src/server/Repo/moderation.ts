import { redis } from '@devvit/web/server';
import type { SubmissionRecord, SubmissionStatus } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { toSubmissionRecord } from './moderationRules';

/**
 * Post-moderation registry: every contributed item's public comment id is
 * linked to the stored content target, and moderators can tombstone targets in
 * `mod:hidden`. Read repos filter hidden targets at read time, so takedowns
 * survive the 12 h metadata sync and the 24 h question-cache refetch, work for
 * content coming from either the RDBMS or local Redis, and can be restored.
 */

export const recordSubmission = async (record: SubmissionRecord): Promise<void> => {
  await Promise.all([
    redis.zAdd(keys.submissions(), { member: record.id, score: record.created_at }),
    redis.hSet(keys.submissionRecords(), { [record.id]: JSON.stringify(record) }),
  ]);
};

export const getSubmission = async (id: string): Promise<SubmissionRecord | null> => {
  const raw = await redis.hGet(keys.submissionRecords(), id);
  return raw !== undefined ? toSubmissionRecord(raw) : null;
};

export const listSubmissions = async (): Promise<SubmissionRecord[]> => {
  const ranked = await redis.zRange(keys.submissions(), 0, -1, {
    by: 'score',
    reverse: true,
  });
  if (ranked.length === 0) return [];
  const raw = await redis.hMGet(
    keys.submissionRecords(),
    ranked.map((row) => row.member)
  );
  const submissions: SubmissionRecord[] = [];
  for (const value of raw) {
    if (value === null) continue;
    const record = toSubmissionRecord(value);
    if (record !== null) submissions.push(record);
  }
  return submissions;
};

export const setSubmissionStatus = async (
  record: SubmissionRecord,
  status: SubmissionStatus
): Promise<SubmissionRecord> => {
  const updated = { ...record, status };
  await redis.hSet(keys.submissionRecords(), { [record.id]: JSON.stringify(updated) });
  return updated;
};

export const getHiddenTargets = async (): Promise<Set<string>> => {
  const hidden = await redis.hGetAll(keys.hiddenTargets());
  return new Set(Object.keys(hidden));
};

export const hideTarget = async (target: string): Promise<void> => {
  await redis.hSet(keys.hiddenTargets(), { [target]: '1' });
};

export const unhideTarget = async (target: string): Promise<void> => {
  await redis.hDel(keys.hiddenTargets(), [target]);
};
