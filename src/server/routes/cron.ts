import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { redis } from '@devvit/web/server';
import type { Domain, QuestionSet } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { rdbms, RdbmsUnavailableError } from '../Repo/source';

export const cron = new Hono();

const syncCollection = async <T>(
  key: string,
  rows: T[],
  idOf: (row: T) => number
): Promise<number> => {
  const backfill: Record<string, string> = {};
  for (const row of rows) {
    backfill[String(idOf(row))] = JSON.stringify(row);
  }
  await redis.hSet(key, backfill);
  const existing = await redis.hKeys(key);
  const stale = existing.filter((field) => !(field in backfill));
  if (stale.length > 0) {
    await redis.hDel(key, stale);
  }
  return Object.keys(backfill).length;
};

/**
 * Breadth-first walk of the domain tree from the roots (`?domain=0`, then
 * each returned id), collecting every domain and every domain's sets.
 * Cycles are guarded by a visited-id set.
 */
const collectTree = async (): Promise<{ domains: Domain[]; sets: QuestionSet[] }> => {
  const roots = await rdbms.fetchDomains(0);
  if (roots.length === 0) {
    throw new RdbmsUnavailableError('No domains available');
  }

  const domains: Domain[] = [];
  const sets: QuestionSet[] = [];
  const seen = new Set<number>();
  let frontier = roots;

  while (frontier.length > 0) {
    domains.push(...frontier);
    const next: Domain[] = [];
    const perDomain = await Promise.all(
      frontier.map(async (domain) => {
        const [children, domainSets] = await Promise.all([
          rdbms.fetchDomains(domain.id),
          rdbms.fetchQuestionSets(domain.id),
        ]);
        return { children, domainSets };
      })
    );
    for (const { children, domainSets } of perDomain) {
      sets.push(...domainSets);
      for (const child of children) {
        if (!seen.has(child.id)) {
          seen.add(child.id);
          next.push(child);
        }
      }
    }
    frontier = next;
  }

  return { domains, sets };
};

/**
 * 12 h metadata sync (scheduler task `content-sync`): refreshes the no-TTL
 * collection hashes — every domain level and every domain's sets — from the
 * RDBMS and drops rows deleted service-side. Questions stay lazy (24 h
 * cache-aside). Zero sets is a warning, not a failure: domains still sync.
 */
const syncMetadata = async (): Promise<{ domains: number; sets: number }> => {
  const { domains, sets } = await collectTree();
  if (sets.length === 0) {
    console.warn('content-sync: domain tree has no question sets');
  }
  const [domainCount, setCount] = await Promise.all([
    syncCollection(keys.domains(), domains, (domain) => domain.id),
    syncCollection(keys.qsets(), sets, (set) => set.set_id),
  ]);
  return { domains: domainCount, sets: setCount };
};

cron.post('/content-sync', async (c) => {
  try {
    const { domains, sets } = await syncMetadata();
    return c.json<TriggerResponse>(
      { status: 'success', message: `Synced ${domains} domains and ${sets} question sets` },
      200
    );
  } catch (error) {
    console.error('Content sync error:', error);
    const message =
      error instanceof RdbmsUnavailableError ? error.message : 'Content sync failed';
    return c.json<TriggerResponse>({ status: 'error', message }, 400);
  }
});
