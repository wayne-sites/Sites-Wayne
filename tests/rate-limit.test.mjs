import assert from "node:assert/strict";
import test from "node:test";
import { createRateLimiter } from "../lib/server/rate-limit.ts";

test("fixed window allows the configured number of calls and then blocks", () => {
  const limiter = createRateLimiter({ now: () => 1_000 });

  assert.deepEqual(limiter("user:1", 2, 60_000), {
    allowed: true,
    remaining: 1,
    retryAfterSeconds: 60,
  });
  assert.deepEqual(limiter("user:1", 2, 60_000), {
    allowed: true,
    remaining: 0,
    retryAfterSeconds: 60,
  });
  assert.deepEqual(limiter("user:1", 2, 60_000), {
    allowed: false,
    remaining: 0,
    retryAfterSeconds: 60,
  });
});

test("expired windows reset their counters", () => {
  let now = 1_000;
  const limiter = createRateLimiter({ now: () => now });

  assert.equal(limiter("user:1", 1, 1_000).allowed, true);
  assert.equal(limiter("user:1", 1, 1_000).allowed, false);

  now = 2_000;
  assert.deepEqual(limiter("user:1", 1, 1_000), {
    allowed: true,
    remaining: 0,
    retryAfterSeconds: 1,
  });
});

test("capacity stays bounded and least recently used keys are evicted", () => {
  const limiter = createRateLimiter({ maxEntries: 2, pruneEvery: 100, now: () => 1_000 });

  assert.equal(limiter("a", 1, 60_000).allowed, true);
  assert.equal(limiter("b", 1, 60_000).allowed, true);
  // Touch a so b becomes the least recently used entry.
  assert.equal(limiter("a", 1, 60_000).allowed, false);

  // A new key evicts b, not the recently used a.
  assert.equal(limiter("c", 1, 60_000).allowed, true);
  assert.equal(limiter("a", 1, 60_000).allowed, false);
  assert.equal(limiter("b", 1, 60_000).allowed, true);
});

test("expired entries are pruned before a full limiter evicts an active key", () => {
  let now = 1_000;
  const limiter = createRateLimiter({ maxEntries: 2, pruneEvery: 100, now: () => now });

  limiter("expired", 1, 100);
  limiter("active", 1, 10_000);
  now = 1_100;

  assert.equal(limiter("new", 1, 10_000).allowed, true);
  // Active key survives because an expired entry made room.
  assert.equal(limiter("active", 1, 10_000).allowed, false);
});

test("invalid limiter capacity and sweep intervals are rejected", () => {
  assert.throws(() => createRateLimiter({ maxEntries: 0 }), /invalid_rate_limit_max_entries/);
  assert.throws(() => createRateLimiter({ pruneEvery: 0 }), /invalid_rate_limit_prune_interval/);
});
