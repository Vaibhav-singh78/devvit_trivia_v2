import { redis } from '@devvit/web/server';
import type { Domain } from '../../shared/schema';
import { keys } from '../../shared/schema';
import { toDomain } from './parse';
import { rdbms, RdbmsUnavailableError, getAPIparticulars } from './source';

/**
 * Cache-aside on the `domains` collection hash (no TTL — small and stable).
 * `parentId` 0 = roots; deeper levels filter the same hash by `parent_id`
 * and fall back to `GET /domains?domain={parentId}` on a miss.
 * No children on a child query is a normal empty result; empty roots means
 * the content service has nothing to serve and fails init loudly.
 */

const APP_DOMAIN_ID = Number(getAPIparticulars(true));

export const getDomains = async (
  parentId = APP_DOMAIN_ID
): Promise<Domain[]> => {
  const key = keys.domains();

  const cached = await redis.hGetAll(key);
  const cachedFields = Object.keys(cached);
  if (cachedFields.length > 0) {
    const parsed = cachedFields
      .map((field) => toDomain(cached[field] ?? ''))
      .filter((domain): domain is Domain => domain !== null)
      .filter((domain) => domain.parent_id === parentId);
    if (parsed.length > 0) return parsed.sort((a, b) => a.id - b.id);
  }

  const domains = await rdbms.fetchDomains(parentId);
  if (domains.length === 0) {
    if (parentId === 0) {
      throw new RdbmsUnavailableError('No domains available');
    }
    return [];
  }

  const backfill: Record<string, string> = {};
  for (const domain of domains) {
    backfill[String(domain.id)] = JSON.stringify(domain);
  }
  await redis.hSet(key, backfill);

  return domains.sort((a, b) => a.id - b.id);
};
