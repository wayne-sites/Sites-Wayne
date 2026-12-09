import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const smokeUrl = new URL("../scripts/nexus-worker-pairing-preview-smoke.mjs", import.meta.url);

test("worker lifecycle smoke roda somente em Vercel Preview", async () => {
  const source = await readFile(smokeUrl, "utf8");
  assert.match(source, /process\.env\.VERCEL_ENV !== "preview"/);
  assert.match(source, /NEXUS_WORKER_LIFECYCLE_PREVIEW_SMOKE_SKIPPED/);
  assert.doesNotMatch(source, /VERCEL_ENV === "production"/);
});

test("worker lifecycle smoke valida pareamento, heartbeat, fila, claim e finish", async () => {
  const source = await readFile(smokeUrl, "utf8");
  assert.match(source, /gatewayJson\(gateway, "", "pair"/);
  assert.match(source, /gatewayJson\(gateway, token, "heartbeat"/);
  assert.match(source, /gatewayJson\(gateway, token, "claim"/);
  assert.match(source, /gatewayJson\(gateway, token, "finish"/);
  assert.match(source, /reuse\.response\.status !== 401/);
  assert.match(source, /pairing_invalid/);
  assert.match(source, /replay\.response\.status !== 409/);
  assert.match(source, /job_lease_invalid/);
  assert.match(source, /pair=201 heartbeat=200 enqueue=queued claim=200 finish=200/);
});

test("worker lifecycle smoke confere runtime, lineage e trilha de auditoria", async () => {
  const source = await readFile(smokeUrl, "utf8");
  assert.match(source, /executeWorkerCapability\(claimed\.capability, claimed\.input\)/);
  assert.match(source, /data\.json\.validate/);
  assert.match(source, /tool_run_id/);
  assert.match(source, /artifact_id/);
  assert.match(source, /worker\.job\.queued/);
  assert.match(source, /worker\.job\.claimed/);
  assert.match(source, /worker\.job\.finished/);
  assert.match(source, /runtime=real/);
});

test("worker lifecycle smoke nao imprime segredos e limpa todos os dados temporarios", async () => {
  const source = await readFile(smokeUrl, "utf8");
  assert.doesNotMatch(source, /console\.(?:log|error)\([^\n]*(?:pairingCode|token)/);
  assert.match(source, /method: "DELETE"/);
  assert.match(source, /nexus_workspaces/);
  assert.match(source, /nexus_worker_pairings/);
  assert.match(source, /\/auth\/v1\/admin\/users\//);
  assert.match(source, /finally \{/);
  assert.match(source, /token = ""/);
  assert.match(source, /NEXUS_WORKER_LIFECYCLE_PREVIEW_SMOKE_CLEANUP_OK/);
});

test("worker lifecycle smoke usa TTL curto e service-role apenas no servidor", async () => {
  const source = await readFile(smokeUrl, "utf8");
  assert.match(source, /p_ttl_seconds: 120/);
  assert.match(source, /SUPABASE_SECRET_KEY/);
  assert.match(source, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(source, /NEXT_PUBLIC_SUPABASE_(?:SECRET|SERVICE_ROLE)/);
});
