import type {
  AdhocSet,
  Domain,
  DomainStats,
  Question,
  QuestionSet,
  UserStats,
} from '../../shared/schema';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const tryParse = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const toQuestion = (raw: string): Question | null => {
  const v = tryParse(raw);
  if (!isRecord(v)) return null;
  const { question, answer, imageURL, timeOut, set_index, level } = v;
  if (
    typeof question !== 'string' ||
    typeof answer !== 'string' ||
    typeof imageURL !== 'string' ||
    typeof timeOut !== 'number' ||
    typeof set_index !== 'number' ||
    typeof level !== 'number'
  ) {
    return null;
  }
  return { question, answer, imageURL, timeOut, set_index, level };
};

export const toQuestionSet = (raw: string): QuestionSet | null => {
  const v = tryParse(raw);
  if (!isRecord(v)) return null;
  const { set_id, domain_id, no_of_question, title, image_url, desc } = v;
  if (
    typeof set_id !== 'number' ||
    typeof domain_id !== 'number' ||
    typeof no_of_question !== 'number' ||
    typeof title !== 'string' ||
    typeof image_url !== 'string' ||
    typeof desc !== 'string'
  ) {
    return null;
  }
  return { set_id, domain_id, no_of_question, title, image_url, desc };
};

export const toAdhocSet = (raw: string): AdhocSet | null => {
  const v = tryParse(raw);
  if (!isRecord(v)) return null;
  const { set_id, title, desc, image_url } = v;
  if (
    typeof set_id !== 'number' ||
    typeof title !== 'string' ||
    typeof desc !== 'string' ||
    typeof image_url !== 'string'
  ) {
    return null;
  }
  return { set_id, title, desc, image_url };
};

export const toDomain = (raw: string): Domain | null => {
  const v = tryParse(raw);
  if (!isRecord(v)) return null;
  const { id, parent_id, image_url, title, desc } = v;
  if (
    typeof id !== 'number' ||
    typeof parent_id !== 'number' ||
    typeof image_url !== 'string' ||
    typeof title !== 'string' ||
    typeof desc !== 'string'
  ) {
    return null;
  }
  return { id, parent_id, image_url, title, desc };
};

const toFiniteNumber = (v: string | undefined): number => {
  if (v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const DOMAIN_STAT_FIELD = /^d:(\d+):(score|correct|wrong)$/;

const toDomainStats = (raw: Record<string, string>): DomainStats[] => {
  const byId = new Map<number, DomainStats>();
  for (const [field, value] of Object.entries(raw)) {
    const match = DOMAIN_STAT_FIELD.exec(field);
    if (match === null) continue;
    const domainId = Number.parseInt(match[1] ?? '', 10);
    const metric = match[2];
    if (!Number.isSafeInteger(domainId) || domainId <= 0 || metric === undefined) continue;
    const entry = byId.get(domainId) ?? {
      domain_id: domainId,
      score: 0,
      correct: 0,
      wrong: 0,
    };
    const parsed = toFiniteNumber(value);
    if (metric === 'score') entry.score = parsed;
    else if (metric === 'correct') entry.correct = parsed;
    else entry.wrong = parsed;
    byId.set(domainId, entry);
  }
  return [...byId.values()].sort((a, b) => a.domain_id - b.domain_id);
};

export const toUserStats = (raw: Record<string, string>): UserStats => ({
  lifetime_score: toFiniteNumber(raw.lifetime_score),
  games_played: toFiniteNumber(raw.games_played),
  correct: toFiniteNumber(raw.correct),
  wrong: toFiniteNumber(raw.wrong),
  current_streak: toFiniteNumber(raw.current_streak),
  best_streak: toFiniteNumber(raw.best_streak),
  by_domain: toDomainStats(raw),
});
