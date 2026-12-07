import { createHash, randomBytes } from "node:crypto";
import { executeWorkerCapability } from "../workers/nexus-worker/runtime.mjs";

const TOKEN_PATTERN = /^nxw1_[A-Za-z0-9_-]{43}$/;
const PAIRING_PATTERN = /^nxp1_[A-Za-z0-9_-]{16}$/;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function secretHeaders(key) {
  return {
    apikey: key,
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
    accept: "application/json",
  };
}

async function requireOk(response, label) {
  if (!response.ok) throw new Error(`${label}_${response.status}`);
  return response;
}

async function restJson(url, key, path, options = {}) {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...secretHeaders(key),
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  await requireOk(response, options.label || "nexus_preview_smoke_rest");
  if (response.status === 204) return null;
  return response.json();
}

async function gatewayJson(gateway, token, action, payload) {
  const response = await fetch(gateway, {
    method: "POST",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ action, ...(payload === undefined ? {} : { payload }) }),
  });
  return { response, body: await response.json().catch(() => ({})) };
}

async function cleanup(url, key, ownerUserId, workspaceId, authUserId) {
  const headers = { ...secretHeaders(key), prefer: "return=minimal" };
  let workspaceClean = true;
  let pairingClean = true;
  let authUserClean = true;

  if (!workspaceId && ownerUserId) {
    const query = new URL(`${url}/rest/v1/nexus_workspaces`);
    query.searchParams.set("select", "id");
    query.searchParams.set("owner_user_id", `eq.${ownerUserId}`);
    query.searchParams.set("slug", "eq.default");
    query.searchParams.set("limit", "1");
    const lookup = await fetch(query, { headers, cache: "no-store" });
    if (!lookup.ok) throw new Error(`lifecycle_smoke_cleanup_workspace_lookup_${lookup.status}`);
    const rows = await lookup.json();
    workspaceId = Array.isArray(rows) ? rows[0]?.id || "" : "";
  }

  if (workspaceId) {
    const workspaceUrl = new URL(`${url}/rest/v1/nexus_workspaces`);
    workspaceUrl.searchParams.set("id", `eq.${workspaceId}`);
    const response = await fetch(workspaceUrl, { method: "DELETE", headers });
    workspaceClean = response.ok;
  }

  if (ownerUserId) {
    const pairingUrl = new URL(`${url}/rest/v1/nexus_worker_pairings`);
    pairingUrl.searchParams.set("owner_user_id", `eq.${ownerUserId}`);
    const response = await fetch(pairingUrl, { method: "DELETE", headers });
    pairingClean = response.ok;
  }

  if (authUserId) {
    const response = await fetch(`${url}/auth/v1/admin/users/${authUserId}`, {
      method: "DELETE",
      headers,
    });
    authUserClean = response.ok;
  }

  if (!workspaceClean || !pairingClean || !authUserClean) {
    throw new Error("nexus_worker_lifecycle_preview_smoke_cleanup_failed");
  }
}

async function run() {
  if (process.env.VERCEL_ENV !== "preview") {
    console.log("NEXUS_WORKER_LIFECYCLE_PREVIEW_SMOKE_SKIPPED");
    return;
  }

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new Error("nexus_worker_lifecycle_preview_smoke_supabase_not_configured");

  const gateway = `${url}/functions/v1/nexus-worker-gateway`;
  const commit = (process.env.VERCEL_GIT_COMMIT_SHA || "preview").slice(0, 8);
  const suffix = randomBytes(4).toString("hex");
  let ownerUserId = "";
  let authUserId = "";
  const workerName = `Nexus E2E ${commit}-${suffix}`;
  const pairingCode = `nxp1_${randomBytes(12).toString("base64url")}`;
  const projectSlug = `nexus-e2e-${commit}-${suffix}`;

  if (!PAIRING_PATTERN.test(pairingCode)) throw new Error("nexus_worker_lifecycle_pairing_code_invalid");

  let workspaceId = "";
  let projectId = "";
  let jobId = "";
  let token = "";
  let failure = null;

  try {
    const temporaryEmail = `nexus-e2e-${suffix}@invalid.example`;
    const temporaryPassword = randomBytes(32).toString("base64url");
    const authCreate = await fetch(`${url}/auth/v1/admin/users`, {
      method: "POST",
      headers: secretHeaders(key),
      body: JSON.stringify({
        email: temporaryEmail,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: { source: "nexus-worker-lifecycle-preview-smoke" },
      }),
    });
    await requireOk(authCreate, "nexus_worker_lifecycle_create_temporary_user");
    const createdUser = await authCreate.json();
    authUserId = typeof createdUser?.id === "string" ? createdUser.id : "";
    ownerUserId = authUserId;
    if (!ownerUserId) throw new Error("nexus_worker_lifecycle_temporary_user_id_missing");

    const createPairing = await restJson(
      url,
      key,
      "rpc/nexus_create_worker_pairing",
      {
        method: "POST",
        body: JSON.stringify({
          p_owner_user_id: ownerUserId,
          p_name: workerName,
          p_platform: "other",
          p_code_hash: sha256(pairingCode),
          p_ttl_seconds: 120,
        }),
        label: "nexus_worker_lifecycle_create_pairing",
      },
    );
    if (typeof createPairing?.pairing_id !== "string") {
      throw new Error("nexus_worker_lifecycle_pairing_id_missing");
    }

    const pair = await gatewayJson(gateway, "", "pair", { code: pairingCode });
    if (pair.response.status !== 201) {
      throw new Error(`nexus_worker_lifecycle_pair_status_${pair.response.status}`);
    }
    token = typeof pair.body?.credential?.token === "string" ? pair.body.credential.token : "";
    if (!TOKEN_PATTERN.test(token)) throw new Error("nexus_worker_lifecycle_token_invalid");

    const workerId = typeof pair.body?.worker?.worker_id === "string" ? pair.body.worker.worker_id : "";
    workspaceId = typeof pair.body?.worker?.workspace_id === "string" ? pair.body.worker.workspace_id : "";
    if (!workerId || !workspaceId) throw new Error("nexus_worker_lifecycle_worker_context_missing");

    const heartbeat = await gatewayJson(gateway, token, "heartbeat", {
      protocolVersion: "1",
      name: workerName,
      platform: "other",
      tools: ["nexus-json"],
      capabilities: ["data.json.validate"],
      resources: { cpuCores: 1, ramMb: 128, gpu: false, gpuName: null },
    });
    if (heartbeat.response.status !== 200) {
      throw new Error(`nexus_worker_lifecycle_heartbeat_status_${heartbeat.response.status}`);
    }

    const reuse = await gatewayJson(gateway, "", "pair", { code: pairingCode });
    if (reuse.response.status !== 401 || reuse.body?.error !== "pairing_invalid") {
      throw new Error(`nexus_worker_lifecycle_pair_reuse_not_blocked_${reuse.response.status}`);
    }


    const projectRows = await restJson(
      url,
      key,
      "nexus_projects?select=id",
      {
        method: "POST",
        headers: { prefer: "return=representation" },
        body: JSON.stringify([{
          workspace_id: workspaceId,
          name: `Nexus Preview E2E ${suffix}`,
          slug: projectSlug,
          description: "Disposable project used only by the isolated Nexus Preview lifecycle smoke test.",
          project_type: "software",
          status: "draft",
          stack: [],
          metadata: { source: "nexus-worker-lifecycle-preview-smoke", commit },
        }]),
        label: "nexus_worker_lifecycle_create_project",
      },
    );
    projectId = Array.isArray(projectRows) && typeof projectRows[0]?.id === "string" ? projectRows[0].id : "";
    if (!projectId) throw new Error("nexus_worker_lifecycle_project_id_missing");

    const enqueue = await restJson(
      url,
      key,
      "rpc/nexus_enqueue_worker_job",
      {
        method: "POST",
        body: JSON.stringify({
          p_owner_user_id: ownerUserId,
          p_project_id: projectId,
          p_capability: "data.json.validate",
          p_input: { text: JSON.stringify({ nexus: true, preview: true }) },
          p_zero_cost_mode: true,
        }),
        label: "nexus_worker_lifecycle_enqueue",
      },
    );
    jobId = typeof enqueue?.job_id === "string" ? enqueue.job_id : "";
    if (!jobId || enqueue?.status !== "queued" || enqueue?.tool_id !== "nexus-json") {
      throw new Error("nexus_worker_lifecycle_enqueue_invalid");
    }

    const claim = await gatewayJson(gateway, token, "claim");
    if (claim.response.status !== 200 || claim.body?.job?.job_id !== jobId) {
      throw new Error(`nexus_worker_lifecycle_claim_mismatch_${claim.response.status}`);
    }

    const claimed = claim.body.job;
    const output = executeWorkerCapability(claimed.capability, claimed.input);
    if (!output.valid || output.rootType !== "object") {
      throw new Error("nexus_worker_lifecycle_runtime_output_invalid");
    }

    const finishPayload = {
      jobId: claimed.job_id,
      leaseId: claimed.lease_id,
      status: "succeeded",
      output,
    };
    const finish = await gatewayJson(gateway, token, "finish", finishPayload);
    if (finish.response.status !== 200 || finish.body?.job?.status !== "succeeded") {
      throw new Error(`nexus_worker_lifecycle_finish_status_${finish.response.status}`);
    }

    const toolRunId = typeof finish.body?.job?.tool_run_id === "string" ? finish.body.job.tool_run_id : "";
    const artifactId = typeof finish.body?.job?.artifact_id === "string" ? finish.body.job.artifact_id : "";
    if (!toolRunId || !artifactId) throw new Error("nexus_worker_lifecycle_lineage_missing");

    const replay = await gatewayJson(gateway, token, "finish", finishPayload);
    if (replay.response.status !== 409 || replay.body?.error !== "job_lease_invalid") {
      throw new Error(`nexus_worker_lifecycle_replay_not_blocked_${replay.response.status}`);
    }

    const [jobs, toolRuns, artifacts, audit] = await Promise.all([
      restJson(url, key, `nexus_jobs?select=id,status,tool_run_id,artifact_id,output&id=eq.${jobId}`),
      restJson(url, key, `nexus_tool_runs?select=id,status,tool_id,input,output&id=eq.${toolRunId}`),
      restJson(url, key, `nexus_artifacts?select=id,kind,path,content_json,metadata&id=eq.${artifactId}`),
      restJson(url, key, `nexus_audit_logs?select=action,status,metadata&project_id=eq.${projectId}&order=created_at.asc`),
    ]);

    if (!Array.isArray(jobs) || jobs.length !== 1
      || jobs[0].status !== "succeeded"
      || jobs[0].tool_run_id !== toolRunId
      || jobs[0].artifact_id !== artifactId
      || jobs[0].output?.valid !== true) {
      throw new Error("nexus_worker_lifecycle_job_persistence_invalid");
    }
    if (!Array.isArray(toolRuns) || toolRuns.length !== 1
      || toolRuns[0].status !== "succeeded"
      || toolRuns[0].tool_id !== "nexus-json"
      || toolRuns[0].output?.valid !== true) {
      throw new Error("nexus_worker_lifecycle_tool_run_invalid");
    }
    if (!Array.isArray(artifacts) || artifacts.length !== 1
      || artifacts[0].kind !== "dataset"
      || artifacts[0].metadata?.runtime !== "worker"
      || artifacts[0].metadata?.job_id !== jobId
      || artifacts[0].content_json?.valid !== true) {
      throw new Error("nexus_worker_lifecycle_artifact_invalid");
    }
    const auditActions = new Set(Array.isArray(audit) ? audit.map((entry) => entry.action) : []);
    for (const action of ["worker.job.queued", "worker.job.claimed", "worker.job.finished"]) {
      if (!auditActions.has(action)) throw new Error(`nexus_worker_lifecycle_audit_missing_${action}`);
    }

    console.log("NEXUS_WORKER_LIFECYCLE_PREVIEW_SMOKE_OK pair=201 heartbeat=200 enqueue=queued claim=200 finish=200 lineage=tool_run+artifact audit=3 replay=409 runtime=real cleanup=pending");
  } catch (error) {
    failure = error instanceof Error ? error : new Error("nexus_worker_lifecycle_preview_smoke_failed");
  } finally {
    token = "";
    try {
      await cleanup(url, key, ownerUserId, workspaceId, authUserId);
    } catch (error) {
      const cleanupError = error instanceof Error ? error : new Error("nexus_worker_lifecycle_cleanup_failed");
      failure = failure ? new Error(`${failure.message}; ${cleanupError.message}`) : cleanupError;
    }
  }

  if (failure) throw failure;
  console.log("NEXUS_WORKER_LIFECYCLE_PREVIEW_SMOKE_CLEANUP_OK");
}

await run();
