type Window = { resetAt: number; count: number };

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export type RateLimiterOptions = {
  /** Maximum active keys retained by this process. */
  maxEntries?: number;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
  /** Sweep expired keys every N operations during normal traffic. */
  pruneEvery?: number;
};

/**
 * Creates a bounded, in-process fixed-window limiter.
 *
 * This is intentionally best-effort per runtime instance, not a distributed
 * quota. Expired entries are swept periodically; at capacity, the least
 * recently used key is evicted so attacker-controlled key churn cannot grow
 * the map without bound.
 */
export function createRateLimiter(options: RateLimiterOptions = {}) {
  const maxEntries = options.maxEntries ?? 5_000;
  const pruneEvery = options.pruneEvery ?? 128;
  const now = options.now ?? Date.now;

  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError("invalid_rate_limit_max_entries");
  }
  if (!Number.isSafeInteger(pruneEvery) || pruneEvery < 1) {
    throw new RangeError("invalid_rate_limit_prune_interval");
  }

  const windows = new Map<string, Window>();
  let operations = 0;

  function pruneExpired(nowMs: number) {
    for (const [entry, value] of windows) {
      if (value.resetAt <= nowMs) windows.delete(entry);
    }
  }

  function makeRoom(nowMs: number) {
    pruneExpired(nowMs);
    while (windows.size >= maxEntries) {
      const oldestKey = windows.keys().next().value as string | undefined;
      if (oldestKey === undefined) break;
      windows.delete(oldestKey);
    }
  }

  return function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
    const nowMs = now();
    operations += 1;

    const current = windows.get(key);
    const next = !current || current.resetAt <= nowMs
      ? { count: 1, resetAt: nowMs + windowMs }
      : { count: current.count + 1, resetAt: current.resetAt };

    // Refresh insertion order so Map iteration acts as a simple LRU queue.
    if (current) windows.delete(key);
    else if (operations % pruneEvery === 0 || windows.size >= maxEntries) {
      if (windows.size >= maxEntries) makeRoom(nowMs);
      else pruneExpired(nowMs);
    }

    windows.set(key, next);

    return {
      allowed: next.count <= limit,
      remaining: Math.max(0, limit - next.count),
      retryAfterSeconds: Math.max(1, Math.ceil((next.resetAt - nowMs) / 1000)),
    };
  };
}

const processRateLimit = createRateLimiter();

export function rateLimit(key: string, limit: number, windowMs: number) {
  return processRateLimit(key, limit, windowMs);
}
