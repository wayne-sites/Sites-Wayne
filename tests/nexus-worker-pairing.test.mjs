import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { redeemPairingCode } from "../workers/nexus-worker/pair.mjs";

const pairingCode = `nxp1_${"A".repeat(16)}`;
const workerToken = `nxw1_${"B".repeat(43)}`;

test("pairing helper troca codigo one-time sem Authorization", async () => {
  let request = null;
  const token = await redeemPairingCode(
    "https://example.supabase.co/functions/v1/nexus-worker-gateway",
    pairingCode,
    async (url, init) => {
      request = { url, init };
      return new Response(JSON.stringify({ credential: { token: workerToken, displayOnce: true } }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    },
  );
  assert.equal(token, workerToken);
  assert.equal(request.url, "https://example.supabase.co/functions/v1/nexus-worker-gateway");
  assert.equal(request.init.headers.authorization, undefined);
  assert.deepEqual(JSON.parse(request.init.body), { action: "pair", payload: { code: pairingCode } });
});

test("pairing helper rejeita codigo invalido e HTTP remoto", async () => {
  await assert.rejects(() => redeemPairingCode("https://example.supabase.co/functions/v1/nexus-worker-gateway", "nxp1_curto"), /PAIRING_CODE_invalid/);
  await assert.rejects(() => redeemPairingCode("http://example.com/functions/v1/nexus-worker-gateway", pairingCode), /must_use_https/);
});

test("gateway usa quotas compartilhadas por hash e ação antes das RPCs de worker", async () => {
  const [gateway, migration, worker] = await Promise.all([
    readFile(new URL("../supabase/functions/nexus-worker-gateway/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/20261211000100_nexus_worker_gateway_rate_limit.sql", import.meta.url), "utf8"),
    readFile(new URL("../workers/nexus-worker/index.mjs", import.meta.url), "utf8"),
  ]);

  assert.ok(gateway.includes('enforceWorkerRateLimit(tokenHash, "heartbeat", 600, 3600'));
  assert.ok(gateway.includes('enforceWorkerRateLimit(tokenHash, "claim", 2400, 3600'));
  assert.ok(gateway.includes('enforceWorkerRateLimit(tokenHash, "finish", 2400, 3600'));

  const authCheck = gateway.indexOf('rpc("nexus_worker_credential_is_active"');
  const heartbeatLimit = gateway.indexOf('enforceWorkerRateLimit(tokenHash, "heartbeat", 600, 3600');
  const heartbeatRpc = gateway.indexOf('rpc("nexus_worker_heartbeat"');
  const claimLimit = gateway.indexOf('enforceWorkerRateLimit(tokenHash, "claim", 2400, 3600');
  const claimRpc = gateway.indexOf('rpc("nexus_worker_claim_job"');
  const finishLimit = gateway.indexOf('enforceWorkerRateLimit(tokenHash, "finish", 2400, 3600');
  const finishRpc = gateway.indexOf('rpc("nexus_worker_finish_job"');

  assert.ok(authCheck >= 0 && heartbeatLimit > authCheck);
  assert.ok(gateway.includes("if (credentialActive !== true)"));
  assert.ok(heartbeatLimit >= 0 && heartbeatRpc > heartbeatLimit);
  assert.ok(claimLimit >= 0 && claimRpc > claimLimit);
  assert.ok(finishLimit >= 0 && finishRpc > finishLimit);
  assert.match(gateway, /\{ error: "rate_limited", requestId \},\s*429/);
  assert.match(gateway, /"retry-after"/);
  assert.match(worker, /response\.status !== 429/);
  assert.match(worker, /response\.headers\.get\("retry-after"\)/);
  assert.match(worker, /await waitWhileRunning\(retrySeconds \* 1000\)/);
  assert.match(worker, /class WorkerStoppingError extends Error/);
  assert.match(worker, /if \(stopping && !allowDuringShutdown\) throw new WorkerStoppingError\(\)/);
  assert.match(worker, /await waitWhileRunning\(config\.claimIntervalMs\)/);
  assert.match(worker, /error instanceof WorkerStoppingError/);
  assert.match(worker, /allowDuringShutdown = options\.allowDuringShutdown === true/);
  assert.match(worker, /finish\(job, "succeeded", output, null, \{ allowDuringShutdown: true \}\)/);
  assert.match(worker, /if \(allowDuringShutdown\) \{\s*await sleep\(retrySeconds \* 1000\)/);
  assert.ok(gateway.includes("p_credential_hash: credentialHash"));
  assert.ok(!gateway.includes("p_credential_hash: token"));

  assert.match(migration, /enable row level security/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /set search_path = ''/i);
  assert.ok(migration.includes("primary key (credential_hash, action)"));
  assert.ok(migration.includes("on conflict (credential_hash, action) do update"));
  assert.ok(migration.includes("revoke execute on function public.nexus_consume_worker_rate_limit"));
  assert.ok(migration.includes("from public, anon, authenticated;"));
  assert.ok(migration.includes("grant execute on function public.nexus_consume_worker_rate_limit"));
  assert.ok(migration.includes("to service_role;"));
  assert.match(migration, /nexus_worker_credential_is_active/i);
  assert.ok(migration.includes("as $fn$"));
  assert.ok(migration.includes("$fn$;"));
  assert.ok(migration.includes("p_token_hash ~ '^[0-9a-f]{64}$'"));
  assert.match(migration, /credential\.revoked_at is null/i);
  assert.doesNotMatch(migration, /as \$\s/);
  assert.ok(migration.includes("LEAST(current_window.request_count + 1, p_limit + 1)"));
});

test("migration de pairing e invoker-only, one-time e limitada a 10 minutos", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20260909213000_nexus_worker_pairing_v1.sql", import.meta.url), "utf8");
  assert.match(sql, /security invoker/gi);
  assert.match(sql, /for update/i);
  assert.match(sql, /p_ttl_seconds > 600/);
  assert.match(sql, /consumed_at is not null/);
  assert.match(sql, /revoke execute .* from public, anon, authenticated/i);
  assert.match(sql, /grant execute .* to service_role/i);
});

test("gateway processa pair antes de exigir bearer token", async () => {
  const source = await readFile(new URL("../supabase/functions/nexus-worker-gateway/index.ts", import.meta.url), "utf8");
  const pairIndex = source.indexOf('if (action === "pair")');
  const authIndex = source.indexOf("const token = bearerToken(request)");
  assert.ok(pairIndex >= 0 && authIndex > pairIndex);
  assert.doesNotMatch(source, /console\.(?:log|error).*code/i);
  assert.match(source, /createWorkerToken\(\)/);
  assert.match(source, /nexus_redeem_worker_pairing/);
});

test("pairing fica automatico apenas em Preview e Production continua por flag", async () => {
  const [route, page, component] = await Promise.all([
    readFile(new URL("../app/api/nexus/workers/pairings/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/studio/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/nexus-worker-enrollment.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(route, /NEXUS_WORKER_PAIRING_V1 === "1" \|\| process\.env\.VERCEL_ENV === "preview"/);
  assert.match(page, /NEXUS_WORKER_PAIRING_V1 === "1" \|\| process\.env\.VERCEL_ENV === "preview"/);
  assert.doesNotMatch(component, /NEXT_PUBLIC_NEXUS_WORKER_PAIRING_V1/);
  assert.match(component, /pairingEnabled: boolean/);
});

test("launchers aceitam pairing sem persistir codigo", async () => {
  const [shell, powershell, manifest] = await Promise.all([
    readFile(new URL("../workers/nexus-worker/start.sh", import.meta.url), "utf8"),
    readFile(new URL("../workers/nexus-worker/start.ps1", import.meta.url), "utf8"),
    readFile(new URL("../workers/nexus-worker/worker-manifest.json", import.meta.url), "utf8"),
  ]);
  assert.match(shell, /NEXUS_WORKER_PAIRING_CODE/);
  assert.match(shell, /unset NEXUS_WORKER_PAIRING_CODE/);
  assert.match(powershell, /Remove-Item Env:NEXUS_WORKER_PAIRING_CODE/);
  assert.doesNotMatch(shell, /gateway\.url.*PAIRING/i);
  const value = JSON.parse(manifest);
  assert.equal(value.version, "0.3.2-preview");
  assert.ok(value.files.includes("pair.mjs"));
  assert.equal(value.security.pairingCodeStoredByLauncher, false);
  assert.equal(value.security.pairingMaxTtlSeconds, 600);
});

test("migration de pairing e invoker-only, one-time e limitada a 10 minutos", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20260909213000_nexus_worker_pairing_v1.sql", import.meta.url), "utf8");
  assert.match(sql, /security invoker/gi);
  assert.match(sql, /for update/i);
  assert.match(sql, /p_ttl_seconds > 600/);
  assert.match(sql, /consumed_at is not null/);
  assert.match(sql, /revoke execute .* from public, anon, authenticated/i);
  assert.match(sql, /grant execute .* to service_role/i);
});

test("gateway processa pair antes de exigir bearer token", async () => {
  const source = await readFile(new URL("../supabase/functions/nexus-worker-gateway/index.ts", import.meta.url), "utf8");
  const pairIndex = source.indexOf('if (action === "pair")');
  const authIndex = source.indexOf("const token = bearerToken(request)");
  assert.ok(pairIndex >= 0 && authIndex > pairIndex);
  assert.doesNotMatch(source, /console\.(?:log|error).*code/i);
  assert.match(source, /createWorkerToken\(\)/);
  assert.match(source, /nexus_redeem_worker_pairing/);
});

test("pairing fica automatico apenas em Preview e Production continua por flag", async () => {
  const [route, page, component] = await Promise.all([
    readFile(new URL("../app/api/nexus/workers/pairings/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/studio/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/nexus-worker-enrollment.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(route, /NEXUS_WORKER_PAIRING_V1 === "1" \|\| process\.env\.VERCEL_ENV === "preview"/);
  assert.match(page, /NEXUS_WORKER_PAIRING_V1 === "1" \|\| process\.env\.VERCEL_ENV === "preview"/);
  assert.doesNotMatch(component, /NEXT_PUBLIC_NEXUS_WORKER_PAIRING_V1/);
  assert.match(component, /pairingEnabled: boolean/);
});

test("launchers aceitam pairing sem persistir codigo", async () => {
  const [shell, powershell, manifest] = await Promise.all([
    readFile(new URL("../workers/nexus-worker/start.sh", import.meta.url), "utf8"),
    readFile(new URL("../workers/nexus-worker/start.ps1", import.meta.url), "utf8"),
    readFile(new URL("../workers/nexus-worker/worker-manifest.json", import.meta.url), "utf8"),
  ]);
  assert.match(shell, /NEXUS_WORKER_PAIRING_CODE/);
  assert.match(shell, /unset NEXUS_WORKER_PAIRING_CODE/);
  assert.match(powershell, /Remove-Item Env:NEXUS_WORKER_PAIRING_CODE/);
  assert.doesNotMatch(shell, /gateway\.url.*PAIRING/i);
  const value = JSON.parse(manifest);
  assert.equal(value.version, "0.3.2-preview");
  assert.ok(value.files.includes("pair.mjs"));
  assert.equal(value.security.pairingCodeStoredByLauncher, false);
  assert.equal(value.security.pairingMaxTtlSeconds, 600);
});
