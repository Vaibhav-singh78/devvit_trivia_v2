import { redis } from '@devvit/web/server';
import type {
  AdhocSet,
  DailyResponse,
  Question,
  QuestionPayload,
} from '../../shared/schema';
import {
  DAILY_ADHOC_SET_ID,
  DAILY_WINDOW_SECONDS,
  decodeAnswer,
  keys,
} from '../../shared/schema';
import { getHiddenTargets } from './moderation';
import { questionTarget, setTarget } from './moderationRules';
import { toAdhocSet } from './parse';
import { getQuestions } from './question';
import { SEED_REFERENCE_NOW, seedDailyAdhocSet, seedQuestions } from './seed';

/**
 * Daily ad-hoc set assembly.
 *
 * The adhoc set's value is the `adhoc:{id}:refs` zset: member
 * `{setId}:{set_index}` (the question's actual id within its set), score =
 * added_at — the temporary 10-day window attribute lives here, not on
 * `Question`. A question's origin `setId` travels in the payload, so the
 * client POSTs it to `/answer` unchanged.
 *
 * Progress is NOT owned here: the window is filtered against the per-user
 * answered flags (`p:{userId}:{setId}:{idx}`) via one mGet — adhoc only
 * refers to that schema, whatever screen the answer came from.
 */

type QuestionRef = { setId: number; index: number };

const parseRef = (raw: string): QuestionRef | null => {
  const parts = raw.split(':');
  if (parts.length !== 2) return null;
  const setId = Number.parseInt(parts[0] ?? '', 10);
  const index = Number.parseInt(parts[1] ?? '', 10);
  if (!Number.isFinite(setId) || !Number.isFinite(index)) return null;
  return { setId, index };
};

/** Daily ad-hoc set meta — stored server-side, seeded once, no RDBMS row. */
export const getDailyAdhocSet = async (): Promise<AdhocSet> => {
  const key = keys.adhoc();
  const field = String(DAILY_ADHOC_SET_ID);
  const existing = await redis.hGet(key, field);
  if (existing) {
    const parsed = toAdhocSet(existing);
    if (parsed !== null) return parsed;
  }
  await redis.hSet(key, { [field]: JSON.stringify(seedDailyAdhocSet) });
  return seedDailyAdhocSet;
};

/**
 * First-run seed for the daily refs: bundled seed questions inside the
 * window, rebased to the current time so the window is always populated on
 * a fresh installation (authored questions add their own refs on create).
 */
const ensureSeedDailyRefs = async (): Promise<void> => {
  const refsKey = keys.adhocRefs(DAILY_ADHOC_SET_ID);
  const existing = await redis.zCard(refsKey);
  if (existing > 0) return;

  const delta = Math.floor(Date.now() / 1000) - SEED_REFERENCE_NOW;
  const members: { member: string; score: number }[] = [];
  for (const [setIdRaw, rows] of Object.entries(seedQuestions)) {
    const setId = Number.parseInt(setIdRaw, 10);
    if (!Number.isFinite(setId)) continue;
    for (const row of rows) {
      members.push({
        member: `${setId}:${row.question.set_index}`,
        score: row.added_at + delta,
      });
    }
  }
  if (members.length === 0) return;
  await redis.zAdd(refsKey, ...members);
};

/**
 * Undone questions inside the 10-day window, newest first.
 * Sets whose cache expired are re-fetched via cache-aside.
 */
export const getDailyQuestions = async (userId: string): Promise<DailyResponse> => {
  const set = await getDailyAdhocSet();
  await ensureSeedDailyRefs();
  const cutoff = Math.floor(Date.now() / 1000) - DAILY_WINDOW_SECONDS;

  const windowRefs = await redis.zRange(
    keys.adhocRefs(DAILY_ADHOC_SET_ID),
    cutoff,
    Number.MAX_SAFE_INTEGER,
    { by: 'score', reverse: true }
  );
  if (windowRefs.length === 0) {
    return { type: 'daily', set, questions: [] };
  }

  const refs: QuestionRef[] = [];
  for (const row of windowRefs) {
    const ref = parseRef(row.member);
    if (ref !== null) refs.push(ref);
  }
  if (refs.length === 0) {
    return { type: 'daily', set, questions: [] };
  }

  const flagKeys = refs.map((ref) => keys.answered(userId, ref.setId, ref.index));
  const values = await redis.mGet(flagKeys);
  const pending = refs.filter((_, i) => (values[i] ?? null) === null);
  if (pending.length === 0) {
    return { type: 'daily', set, questions: [] };
  }

  const hidden = await getHiddenTargets();
  const visible = pending.filter(
    (ref) =>
      !hidden.has(setTarget(ref.setId)) &&
      !hidden.has(questionTarget(ref.setId, ref.index))
  );
  if (visible.length === 0) {
    return { type: 'daily', set, questions: [] };
  }

  const neededSetIds = new Set<number>();
  for (const ref of visible) neededSetIds.add(ref.setId);

  const bySet = new Map<number, Map<number, Question>>();
  await Promise.all(
    [...neededSetIds].map(async (setId) => {
      const questions = await getQuestions(setId);
      const indexMap = new Map<number, Question>();
      for (const question of questions) indexMap.set(question.set_index, question);
      bySet.set(setId, indexMap);
    })
  );

  const questions: QuestionPayload[] = [];
  for (const ref of visible) {
    const question = bySet.get(ref.setId)?.get(ref.index);
    if (!question) continue;
    const decoded = decodeAnswer(question.answer);
    if (decoded === null) continue;
    const { answer: _answer, ...rest } = question;
    questions.push({ ...rest, set_id: ref.setId, options: decoded.options });
  }

  return { type: 'daily', set, questions };
};
