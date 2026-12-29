/**
 * Pure helpers for locally authored content (installation-scoped Redis
 * overlay; see Repo/authoring.ts and Repo/authored.ts).
 */

/**
 * Local ids start above this range so authored rows never collide with
 * ids assigned by the external content service.
 */
export const LOCAL_ID_FLOOR = 1_000_000;

export const nextIdFrom = (
  fields: string[],
  baseline: number[],
  floor = 0
): number => {
  let max = baseline.reduce((acc, id) => Math.max(acc, id), floor);
  for (const field of fields) {
    const value = Number.parseInt(field, 10);
    if (Number.isFinite(value)) max = Math.max(max, value);
  }
  return max + 1;
};

/** Merges base rows with the authored overlay; authored rows win on conflict. */
export const mergeById = <T>(
  base: T[],
  overlay: T[],
  idOf: (item: T) => number
): T[] => {
  const byId = new Map<number, T>();
  for (const item of base) byId.set(idOf(item), item);
  for (const item of overlay) byId.set(idOf(item), item);
  return [...byId.values()];
};
