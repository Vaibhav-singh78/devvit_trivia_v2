export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export type RateLimiter = {
  check(key: string, now?: number): RateLimitResult;
  reset(): void;
};

/** In-memory sliding-window limiter; per serverless instance only. */
export const createRateLimiter = (maxRequests: number, windowMs: number): RateLimiter => {
  const hits = new Map<string, number[]>();

  const fresh = (key: string, now: number): number[] =>
    (hits.get(key) ?? []).filter((timestamp) => now - timestamp < windowMs);

  const sweep = (now: number): void => {
    for (const key of hits.keys()) {
      const recent = fresh(key, now);
      if (recent.length === 0) hits.delete(key);
      else hits.set(key, recent);
    }
  };

  return {
    check(key: string, now: number = Date.now()): RateLimitResult {
      sweep(now);
      const recent = fresh(key, now);
      if (recent.length >= maxRequests) {
        const oldest = recent[0] ?? now;
        return {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((oldest + windowMs - now) / 1000)
          ),
        };
      }
      recent.push(now);
      hits.set(key, recent);
      return { allowed: true, retryAfterSeconds: 0 };
    },
    reset(): void {
      hits.clear();
    },
  };
};
