import test from "node:test";
import assert from "node:assert/strict";

import { BLOCKED_PATTERNS, containsBlockedContent, isUuid, parseMarketplaceCart } from "../lib/validation.ts";

test("blocked command patterns compile and match dangerous command forms", () => {
  assert.ok(BLOCKED_PATTERNS.every((pattern) => pattern instanceof RegExp));
  assert.equal(containsBlockedContent("rm -rf /tmp/example"), true);
  assert.equal(containsBlockedContent("shutdown now"), true);
  assert.equal(containsBlockedContent("reg delete HKCU\\\\Software\\\\Example"), true);
  assert.equal(containsBlockedContent("del /s folder"), true);
  assert.equal(containsBlockedContent("del /q file.txt"), true);
  assert.equal(containsBlockedContent("powershell -Command Get-Process"), true);
  assert.equal(containsBlockedContent("cmd.exe /c echo test"), true);
  assert.equal(containsBlockedContent("create a new landing page"), false);
});

test("UUID validation rejects malformed identifiers", () => {
  assert.equal(isUuid("123e4567-e89b-42d3-a456-426614174000"), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(isUuid(null), false);
});

test("marketplace cart validation enforces unique products and bounded quantities", () => {
  const validId = "123e4567-e89b-42d3-a456-426614174000";
  assert.deepEqual(parseMarketplaceCart([{ productId: validId, quantity: 2 }]), {
    ok: true,
    items: [{ product_id: validId, quantity: 2 }],
  });
  assert.deepEqual(parseMarketplaceCart([
    { productId: validId, quantity: 2 },
    { productId: validId, quantity: 1 },
  ]), { ok: false });
  assert.deepEqual(parseMarketplaceCart([{ productId: validId, quantity: 11 }]), { ok: false });
});
