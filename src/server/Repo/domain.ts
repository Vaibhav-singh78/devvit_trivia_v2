import { redis } from '@devvit/web/server';
import type { Domain } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { getAuthoredDomains } from './authored';
import { mergeById } from './authoringRules';
import { getHiddenTargets } from './moderation';
import { domainTarget } from './moderationRules';
import { toDomain } from './parse';
import { rdbms, RdbmsUnavailableError, getAPIparticulars } from './source';

/**
 * Base content comes from the `domains` collection hash (cache-aside, no TTL
 * — small and stable) and is merged with this installation's authored
 * domains, minus moderator-hidden rows. `parentId` 0 = roots; deeper levels
 * filter the same hash by `parent_id` and fall back to
 * `GET /domains?domain={parentId}` on a miss. No children on a child query
 * is a normal empty result; empty roots (base + authored, after hiding)
 * means there is nothing to serve and fails init loudly.
 */

const resolveParentId = async (parentId: number | undefined): Promise<number> => {
  if (parentId !== undefined) return parentId;
  const raw = await getAPIparticulars(true);
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new RdbmsUnavailableError(`appDomainId is not a valid domain id: ${raw}`);
  }
  return parsed;
};

export const getDomains = async (parentId?: number): Promise<Domain[]> => {
  const targetParentId = await resolveParentId(parentId);
  const key = keys.domains();
  const hidden = await getHiddenTargets();
  const isVisible = (domain: Domain): boolean => !hidden.has(domainTarget(domain.id));

  const cached = await redis.hGetAll(key);
  let base = Object.keys(cached)
    .map((field) => toDomain(cached[field] ?? ''))
    .filter((domain): domain is Domain => domain !== null)
    .filter((domain) => domain.parent_id === targetParentId);

  if (base.length === 0) {
    const domains = await rdbms.fetchDomains(targetParentId);
    if (domains.length > 0) {
      const backfill: Record<string, string> = {};
      for (const domain of domains) {
        backfill[String(domain.id)] = JSON.stringify(domain);
      }
      await redis.hSet(key, backfill);
      base = domains;
    }
  }

  const authored = (await getAuthoredDomains()).filter(
    (domain) => domain.parent_id === targetParentId
  );
  const merged = mergeById(base, authored, (domain) => domain.id).filter(isVisible);
  if (merged.length === 0 && targetParentId === 0) {
    throw new RdbmsUnavailableError('No domains available');
  }
  return merged.sort((a, b) => a.id - b.id);
};

/** Full domain tree (breadth-first from the roots), sorted by id. */
export const getAllDomains = async (): Promise<Domain[]> => {
  const all = new Map<number, Domain>();
  let frontier = await getDomains(0);
  while (frontier.length > 0) {
    const next: Domain[] = [];
    for (const domain of frontier) {
      if (all.has(domain.id)) continue;
      all.set(domain.id, domain);
      const children = await getDomains(domain.id);
      for (const child of children) {
        if (!all.has(child.id)) next.push(child);
      }
    }
    frontier = next;
  }
  return [...all.values()].sort((a, b) => a.id - b.id);
};
