import { settings } from '@devvit/web/server';
import type { Domain, FetchedQuestion, QuestionSet } from '../../shared/schema';
import { encodeAnswer } from '../../shared/schema';
import { isProduction, seedReadFallbackEnabled } from './flags';
import { seedDomains, seedQuestions, seedQuestionSets } from './seed';

/**
 * External RDBMS access layer over the deployed quiz-content service
 * (caller reference: DEVVIT_API.md, contract: rdbms-api.md).
 *
 * Configuration resolves in order:
 *   1. the rdbmsApiBase / rdbmsApiToken app settings (production)
 *   2. process.env.RDBMS_API_BASE / RDBMS_API_TOKEN (playtest-only fallback,
 *      ignored when NODE_ENV=production)
 *
 * Error classification (DEVVIT_API.md §6): 401 → config problem (logged
 * distinctly), 400/404/405 → caller bug, network/500 → RdbmsUnavailableError.
 * Writes: the service is GET-only today, so save* fail with a friendly message
 * until POST endpoints exist (spec: rdbms-api.md).
 */
export type RdbmsSource = {
  fetchQuestions(setId: number): Promise<FetchedQuestion[]>;
  fetchQuestionSet(setId: number): Promise<QuestionSet | null>;
  /** Sets of one domain — the service has no list-all endpoint. */
  fetchQuestionSets(domainId: number): Promise<QuestionSet[]>;
  /** Children of a domain — `parentId` 0 returns the roots. */
  fetchDomains(parentId: number): Promise<Domain[]>;
  saveDomain(input: NewDomain): Promise<Domain>;
  saveQuestionSet(input: NewQuestionSet): Promise<QuestionSet>;
  saveQuestion(setId: number, input: NewQuestion): Promise<SavedQuestion>;
};

export type NewDomain = {
  parent_id: number;
  image_url: string;
  title: string;
  desc: string;
};

export type NewQuestionSet = {
  domain_id: number;
  image_url: string;
  title: string;
  desc: string;
};

export type NewQuestion = {
  question: string;
  options: string[];
  correct: string;
  image_url: string;
  timeOut: number;
  level: number;
};

/** Service-assigned identity + maintained set counter for a created question. */
export type SavedQuestion = {
  set_index: number;
  added_at: number;
  no_of_question: number;
};

export class RdbmsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RdbmsUnavailableError';
  }
}

const WRITE_PENDING_MESSAGE =
  "Adding content isn't supported yet — content is managed by the admins";

const resolveConfig = async (
  envKey: string,
  settingKey: string
): Promise<string | undefined> => {
  const value = await settings.get<string>(settingKey);
  if (value !== undefined && value !== '') return value;
  if (isProduction()) return undefined;
  const fromEnv =
    typeof process !== 'undefined' ? process.env[envKey] : undefined;
  return fromEnv !== undefined && fromEnv !== '' ? fromEnv : undefined;
};

const getBaseUrl = async (): Promise<string> => {
  const base = await resolveConfig('RDBMS_API_BASE', 'rdbmsApiBase');
  if (base === undefined) {
    throw new RdbmsUnavailableError('rdbmsApiBase is not configured');
  }
  return base.replace(/\/+$/, '');
};

const getToken = async (): Promise<string> => {
  const token = await resolveConfig('RDBMS_API_TOKEN', 'rdbmsApiToken');
  if (token === undefined) {
    throw new RdbmsUnavailableError('rdbmsApiToken is not configured');
  }
  return token;
};

export const getAPIparticulars = async (
  forDomainId: boolean
): Promise<string> => {
  if (forDomainId) {
    const domain = await resolveConfig('APP_DOMAIN_ID', 'appDomainId');
    if (domain === undefined) {
      throw new Error('app domain is not configured');
    }
    return domain;
  } else {
    const publishablekey = await resolveConfig(
      'PUBLISHABLE_KEY',
      'publishableKey'
    );
    if (publishablekey === undefined) {
      throw new RdbmsUnavailableError('publishableKey is not configured');
    }
    return publishablekey;
  }
};

/** Executes one request. Returns null only for an allowed 404. */
const call = async (
  path: string,
  allowNotFound = false
): Promise<Response | null> => {
  const [base, token] = await Promise.all([getBaseUrl(), getToken()]);
  const publishablekey = await getAPIparticulars(false);

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${token}`, apikey: publishablekey },
    });
  } catch (error) {
    throw new RdbmsUnavailableError(`rdbms-api unreachable: ${String(error)}`);
  }

  if (res.status === 401) {
    console.error(
      'rdbms-api: 401 — check rdbmsApiToken (configuration problem, not an outage)'
    );
    throw new RdbmsUnavailableError(
      'rdbms-api unauthorized — check rdbmsApiToken'
    );
  }
  if (res.status === 404) {
    if (allowNotFound) return null;
    throw new RdbmsUnavailableError(
      `rdbms-api 404 for ${path} — check the request path`
    );
  }
  if (!res.ok) {
    throw new RdbmsUnavailableError(
      `rdbms-api ${res.status} — request bug, not an outage`
    );
  }
  return res;
};

const readBody = async (res: Response): Promise<unknown> => {
  try {
    return await res.json();
  } catch {
    throw new RdbmsUnavailableError('rdbms-api returned invalid JSON');
  }
};

const getJson = async <T>(
  path: string,
  parse: (data: unknown) => T | null
): Promise<T> => {
  const res = await call(path);
  if (res === null) {
    throw new RdbmsUnavailableError(
      `rdbms-api 404 for ${path} — check the request path`
    );
  }
  const parsed = parse(await readBody(res));
  if (parsed === null) {
    throw new RdbmsUnavailableError('rdbms-api returned an unexpected shape');
  }
  return parsed;
};

// ——— Runtime shape guards (no casts — AGENTS.md) ———

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const toStringArray = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    out.push(item);
  }
  return out;
};

const toDomainValue = (data: unknown): Domain | null => {
  if (!isRecord(data)) return null;
  if (!isFiniteNumber(data.id) || !isFiniteNumber(data.parent_id)) return null;
  if (typeof data.image_url !== 'string') return null;
  if (typeof data.title !== 'string' || typeof data.desc !== 'string')
    return null;
  return {
    id: data.id,
    parent_id: data.parent_id,
    image_url: data.image_url,
    title: data.title,
    desc: data.desc,
  };
};

const toDomainList = (data: unknown): Domain[] | null => {
  if (!Array.isArray(data)) return null;
  const out: Domain[] = [];
  for (const item of data) {
    const domain = toDomainValue(item);
    if (domain === null) return null;
    out.push(domain);
  }
  return out;
};

const toQuestionSetValue = (data: unknown): QuestionSet | null => {
  if (!isRecord(data)) return null;
  if (!isFiniteNumber(data.set_id) || !isFiniteNumber(data.domain_id))
    return null;
  if (!isFiniteNumber(data.no_of_question)) return null;
  if (typeof data.title !== 'string') return null;
  if (typeof data.image_url !== 'string' || typeof data.desc !== 'string')
    return null;
  return {
    set_id: data.set_id,
    domain_id: data.domain_id,
    no_of_question: data.no_of_question,
    title: data.title,
    image_url: data.image_url,
    desc: data.desc,
  };
};

const toQuestionSetList = (data: unknown): QuestionSet[] | null => {
  if (!Array.isArray(data)) return null;
  const out: QuestionSet[] = [];
  for (const item of data) {
    const set = toQuestionSetValue(item);
    if (set === null) return null;
    out.push(set);
  }
  return out;
};

/** Wire shape of a question row (DEVVIT_API.md §5.4) before app mapping. */
type WireQuestion = {
  question: string;
  options: string[];
  correct_answer: string;
  image_url: string;
  timeout_seconds: number;
  set_index: number;
  level: number;
  added_at: number;
};

const toWireQuestion = (data: unknown): WireQuestion | null => {
  if (!isRecord(data)) return null;
  if (
    typeof data.question !== 'string' ||
    typeof data.correct_answer !== 'string'
  ) {
    return null;
  }
  if (typeof data.image_url !== 'string') return null;
  const options = toStringArray(data.options);
  if (options === null) return null;
  if (
    !isFiniteNumber(data.timeout_seconds) ||
    !isFiniteNumber(data.set_index) ||
    !isFiniteNumber(data.level) ||
    !isFiniteNumber(data.added_at)
  ) {
    return null;
  }
  return {
    question: data.question,
    options,
    correct_answer: data.correct_answer,
    image_url: data.image_url,
    timeout_seconds: data.timeout_seconds,
    set_index: data.set_index,
    level: data.level,
    added_at: data.added_at,
  };
};

const toWireQuestionList = (data: unknown): WireQuestion[] | null => {
  if (!Array.isArray(data)) return null;
  const out: WireQuestion[] = [];
  for (const item of data) {
    const row = toWireQuestion(item);
    if (row === null) return null;
    out.push(row);
  }
  return out;
};

/** Field mapping (rdbms-api.md): options + correct_answer → answer hyper-string. */
const toFetchedQuestion = (row: WireQuestion): FetchedQuestion => ({
  question: {
    question: row.question,
    answer: encodeAnswer(row.options, row.correct_answer),
    imageURL: row.image_url,
    timeOut: row.timeout_seconds,
    set_index: row.set_index,
    level: row.level,
  },
  added_at: row.added_at,
});

// Dev/playtest fallback: while the content service is not usable (fetch
// rejected, not configured, offline), serve the bundled seed dataset so
// gameplay can be exercised locally. Off in production unless explicitly
// enabled via CHRONICLE_SEED_FALLBACK=true (see flags.ts).
const devFallback = <T>(label: string, error: unknown, data: T): T => {
  if (!seedReadFallbackEnabled()) throw error;
  console.warn(`rdbms-api ${label} failed — serving local seed data:`, error);
  return data;
};

export const httpSource: RdbmsSource = {
  async fetchDomains(parentId) {
    try {
      return await getJson(`/domains?domain=${parentId}`, toDomainList);
    } catch (error) {
      return devFallback(
        `domains?domain=${parentId}`,
        error,
        seedDomains.filter((domain) => domain.parent_id === parentId)
      );
    }
  },
  async fetchQuestionSets(domainId) {
    try {
      return await getJson(`/question-sets?domain=${domainId}`, toQuestionSetList);
    } catch (error) {
      return devFallback(
        `question-sets?domain=${domainId}`,
        error,
        seedQuestionSets.filter((set) => set.domain_id === domainId)
      );
    }
  },
  async fetchQuestionSet(setId) {
    try {
      const res = await call(`/question-sets/${setId}`, true);
      if (res === null) return null;
      const parsed = toQuestionSetValue(await readBody(res));
      if (parsed === null) {
        throw new RdbmsUnavailableError('rdbms-api returned an unexpected shape');
      }
      return parsed;
    } catch (error) {
      return devFallback(
        `question-sets/${setId}`,
        error,
        seedQuestionSets.find((set) => set.set_id === setId) ?? null
      );
    }
  },
  async fetchQuestions(setId) {
    try {
      const rows = await getJson(
        `/question-sets/${setId}/questions`,
        toWireQuestionList
      );
      if (rows.length === 0) {
        throw new RdbmsUnavailableError('No questions found');
      }
      return rows.map(toFetchedQuestion);
    } catch (error) {
      const fallback = seedQuestions[setId];
      if (fallback !== undefined && fallback.length > 0) {
        return devFallback(`question-sets/${setId}/questions`, error, fallback);
      }
      throw error;
    }
  },
  async saveDomain() {
    throw new RdbmsUnavailableError(WRITE_PENDING_MESSAGE);
  },
  async saveQuestionSet() {
    throw new RdbmsUnavailableError(WRITE_PENDING_MESSAGE);
  },
  async saveQuestion() {
    throw new RdbmsUnavailableError(WRITE_PENDING_MESSAGE);
  },
};

export const rdbms: RdbmsSource = httpSource;
