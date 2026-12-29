import { redis } from '@devvit/web/server';
import type { Domain } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { getHiddenTargets } from './moderation';
import { domainTarget } from './moderationRules';
import { toDomain } from './parse';
import { rdbms, RdbmsUnavailableError, getAPIparticulars } from './source';

/**
 * Cache-aside on the `domains` collection hash (no TTL — small and stable).
 * `parentId` 0 = roots; deeper levels filter the same hash by `parent_id`
 * and fall back to `GET /domains?domain={parentId}` on a miss.
 * No children on a child query is a normal empty result; empty roots means
 * the content service has nothing to serve and fails init loudly.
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
  const cachedFields = Object.keys(cached);
  if (cachedFields.length > 0) {
    const parsed = cachedFields
      .map((field) => toDomain(cached[field] ?? ''))
      .filter((domain): domain is Domain => domain !== null)
      .filter((domain) => domain.parent_id === targetParentId);
    if (parsed.length > 0) {
      return parsed
        .filter(isVisible)
        .sort((a, b) => a.id - b.id);
    }
  }

  const domains = await rdbms.fetchDomains(targetParentId);
  if (domains.length === 0) {
    if (targetParentId === 0) {
      throw new RdbmsUnavailableError('No domains available');
    }
    return [];
  }

  const backfill: Record<string, string> = {};
  for (const domain of domains) {
    backfill[String(domain.id)] = JSON.stringify(domain);
  }
  await redis.hSet(key, backfill);

  return domains
    .filter(isVisible)
    .sort((a, b) => a.id - b.id);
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
