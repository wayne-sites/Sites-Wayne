import assert from "node:assert/strict";
import test from "node:test";
import { readJsonBody } from "../lib/server/request-body.ts";
import { normalizeRequestId } from "../lib/server/request-id.ts";

test("readJsonBody aceita JSON válido sem Content-Length", async () => {
  const request = new Request("https://sites-wayne.test/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "user@example.com" }),
  });

  assert.deepEqual(await readJsonBody(request, 1_024), {
    ok: true,
    value: { email: "user@example.com" },
  });
});

test("readJsonBody limita bytes reais mesmo sem Content-Length", async () => {
  const request = new Request("https://sites-wayne.test/api/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ description: "x".repeat(200) }),
  });

  assert.deepEqual(await readJsonBody(request, 64), {
    ok: false,
    reason: "too_large",
  });
});

test("readJsonBody detecta payload maior que o limite apesar de Content-Length baixo", async () => {
  const request = new Request("https://sites-wayne.test/api/checkout", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "1" },
    body: JSON.stringify({ description: "x".repeat(200) }),
  });

  assert.deepEqual(await readJsonBody(request, 64), {
    ok: false,
    reason: "too_large",
  });
});

test("readJsonBody rejeita JSON malformado e body vazio", async () => {
  const invalid = new Request("https://sites-wayne.test/api", { method: "POST", body: "{" });
  const empty = new Request("https://sites-wayne.test/api", { method: "POST" });

  assert.deepEqual(await readJsonBody(invalid, 64), { ok: false, reason: "invalid_json" });
  assert.deepEqual(await readJsonBody(empty, 64), { ok: false, reason: "invalid_json" });
});

test("normalizeRequestId preserva IDs curtos e seguros", () => {
  assert.equal(normalizeRequestId("trace-01.abc:42", () => "generated"), "trace-01.abc:42");
});

test("normalizeRequestId substitui valores inválidos e excessivamente longos", () => {
  assert.equal(normalizeRequestId("bad id", () => "generated"), "generated");
  assert.equal(normalizeRequestId("a".repeat(200), () => "generated"), "generated");
  assert.equal(normalizeRequestId(null, () => "generated"), "generated");
});

test("same-origin validation exige Origin ou Referer da mesma origem", async () => {
  const { isSameOriginRequest } = await import("../lib/server/origin.ts");
  assert.equal(isSameOriginRequest("https://sites-wayne.test", null, "https://sites-wayne.test"), true);
  assert.equal(isSameOriginRequest("https://evil.test", null, "https://sites-wayne.test"), false);
  assert.equal(isSameOriginRequest("http://sites-wayne.test", null, "https://sites-wayne.test"), false);
  assert.equal(isSameOriginRequest(null, "https://sites-wayne.test/dashboard", "https://sites-wayne.test"), true);
  assert.equal(isSameOriginRequest(null, "https://evil.test/page", "https://sites-wayne.test"), false);
  assert.equal(isSameOriginRequest(null, null, "https://sites-wayne.test"), false);
  assert.equal(isSameOriginRequest("null", "https://sites-wayne.test/", "https://sites-wayne.test"), false);
});
