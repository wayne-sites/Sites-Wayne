import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { readJsonBody, requestId } from "../lib/server/http.ts";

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

test("requestId preserva IDs curtos e seguros", () => {
  const request = new NextRequest("https://sites-wayne.test/api", {
    headers: { "x-request-id": "trace-01.abc:42" },
  });

  assert.equal(requestId(request), "trace-01.abc:42");
});

test("requestId substitui valores inválidos e excessivamente longos", () => {
  const request = new NextRequest("https://sites-wayne.test/api", {
    headers: { "x-request-id": "bad id" },
  });

  assert.match(requestId(request), /^[0-9a-f-]{36}$/i);

  const oversized = new NextRequest("https://sites-wayne.test/api", {
    headers: { "x-request-id": "a".repeat(200) },
  });
  assert.match(requestId(oversized), /^[0-9a-f-]{36}$/i);
});
