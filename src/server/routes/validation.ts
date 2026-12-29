import type {
  AnswerRequest,
  CreateDomainRequest,
  CreateQuestionRequest,
  CreateSetRequest,
  ModActionRequest,
} from '../../shared/schema';

export const MAX_TITLE = 80;
export const MAX_DESC = 500;
export const MAX_IMAGE_URL = 500;
export const MAX_QUESTION = 500;
export const MAX_OPTION = 200;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;
export const MAX_LEVEL = 10;
export const MAX_TIMEOUT = 600;
export const MAX_IMAGE_PATH = 300;

const IMAGE_PATH_SEGMENT = /^[A-Za-z0-9_.-]+$/;
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isUint = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

export const isIntInRange = (
  value: unknown,
  min: number,
  max: number
): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

export const isNonEmptyText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;

export const isShortText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length <= max;

export const isAnswerRequest = (value: unknown): value is AnswerRequest => {
  if (!isRecord(value)) return false;
  return (
    isUint(value.setId) &&
    isUint(value.questionIndex) &&
    typeof value.choice === 'string' &&
    typeof value.timed_out === 'boolean'
  );
};

/** Digits-only query/path id (DEVVIT_API.md validation style); null when absent/malformed. */
export const parseId = (raw: string | undefined): number | null => {
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) ? value : null;
};

/** Bucket-relative image path (no leading slash, no traversal, raster extension). */
export const isValidImagePath = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > MAX_IMAGE_PATH) return false;
  if (value.startsWith('/') || value.endsWith('/')) return false;
  const segments = value.split('/');
  for (const segment of segments) {
    if (!IMAGE_PATH_SEGMENT.test(segment)) return false;
    if (segment === '.' || segment === '..') return false;
  }
  const last = segments[segments.length - 1] ?? '';
  const lower = last.toLowerCase();
  return IMAGE_EXTENSIONS.some(
    (extension) => lower.endsWith(extension) && lower.length > extension.length
  );
};

export const isModActionRequest = (value: unknown): value is ModActionRequest =>
  isRecord(value) && isNonEmptyText(value.id, 40);

export const isCreateDomainRequest = (value: unknown): value is CreateDomainRequest =>
  isRecord(value) &&
  isIntInRange(value.parent_id, 0, Number.MAX_SAFE_INTEGER) &&
  isNonEmptyText(value.title, MAX_TITLE) &&
  isShortText(value.desc, MAX_DESC) &&
  isShortText(value.image_url, MAX_IMAGE_URL);

export const isCreateSetRequest = (value: unknown): value is CreateSetRequest =>
  isRecord(value) &&
  isIntInRange(value.domain_id, 1, Number.MAX_SAFE_INTEGER) &&
  isNonEmptyText(value.title, MAX_TITLE) &&
  isShortText(value.desc, MAX_DESC) &&
  isShortText(value.image_url, MAX_IMAGE_URL);

export const isCreateQuestionRequest = (value: unknown): value is CreateQuestionRequest =>
  isRecord(value) &&
  isIntInRange(value.setId, 1, Number.MAX_SAFE_INTEGER) &&
  isNonEmptyText(value.question, MAX_QUESTION) &&
  Array.isArray(value.options) &&
  value.options.length >= MIN_OPTIONS &&
  value.options.length <= MAX_OPTIONS &&
  value.options.every(
    (option: unknown) =>
      typeof option === 'string' &&
      option.trim().length > 0 &&
      option.trim().length <= MAX_OPTION
  ) &&
  new Set(value.options).size === value.options.length &&
  typeof value.correct === 'string' &&
  value.options.includes(value.correct) &&
  isIntInRange(value.timeOut, 0, MAX_TIMEOUT) &&
  isIntInRange(value.level, 1, MAX_LEVEL) &&
  isShortText(value.image_url, MAX_IMAGE_URL);
