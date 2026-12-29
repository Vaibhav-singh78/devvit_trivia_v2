import type {
  SubmissionKind,
  SubmissionRecord,
  SubmissionStatus,
} from '../../shared/schema';

const ALLOWED_PERMISSIONS = ['all', 'posts'];
const SUBMISSION_KINDS: SubmissionKind[] = ['domain', 'set', 'question'];
const SUBMISSION_STATUSES: SubmissionStatus[] = ['visible', 'removed'];

export const canModerate = (permissions: string[]): boolean =>
  permissions.some((permission) =>
    ALLOWED_PERMISSIONS.some((allowed) => permission === allowed)
  );

export const domainTarget = (domainId: number): string => `domain:${domainId}`;

export const setTarget = (setId: number): string => `set:${setId}`;

export const questionTarget = (setId: number, setIndex: number): string =>
  `question:${setId}:${setIndex}`;

const isSubmissionKind = (value: unknown): value is SubmissionKind =>
  typeof value === 'string' && SUBMISSION_KINDS.some((kind) => kind === value);

const isSubmissionStatus = (value: unknown): value is SubmissionStatus =>
  typeof value === 'string' && SUBMISSION_STATUSES.some((status) => status === value);

/** Parses a stored SubmissionRecord JSON string; null when malformed. */
export const toSubmissionRecord = (raw: string): SubmissionRecord | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  if (
    !('id' in parsed) ||
    !('kind' in parsed) ||
    !('target' in parsed) ||
    !('title' in parsed) ||
    !('username' in parsed) ||
    !('created_at' in parsed) ||
    !('status' in parsed)
  ) {
    return null;
  }
  const { id, kind, target, title, username, created_at, status } = parsed;
  if (typeof id !== 'string' || id === '') return null;
  if (!isSubmissionKind(kind)) return null;
  if (typeof target !== 'string' || target === '') return null;
  if (typeof title !== 'string') return null;
  if (username !== null && typeof username !== 'string') return null;
  if (typeof created_at !== 'number' || !Number.isFinite(created_at)) return null;
  if (!isSubmissionStatus(status)) return null;
  return { id, kind, target, title, username, created_at, status };
};
