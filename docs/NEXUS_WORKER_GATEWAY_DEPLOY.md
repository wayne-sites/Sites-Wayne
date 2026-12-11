# Nexus Worker Gateway — deployment runbook

This runbook describes the controlled production rollout for the worker gateway hardening merged in PR #42.

## Current state (11 Dec 2026)

- The gateway hardening code and migration are in the repository's main branch.
- Supabase migration history currently ends at `20261205220305`.
- Migration `20261211000100_nexus_worker_gateway_rate_limit` is pending and has **not** been applied.
- The deployed `nexus-worker-gateway` Edge Function has not yet been updated to the new code.
- Pairing UI remains Preview-only. Production pairing is intentionally gated.
- Preview lifecycle smoke has passed against the currently deployed gateway; rerun it after the new migration and function are deployed.

## Required rollout order

1. Confirm the target project is `eeqrqfmamfvffihbpijn` (Sites-Wayne production).
2. Inspect remote migration history and confirm `20261211000100` is the only pending migration. Do not apply unrelated migrations as part of this rollout.
3. Apply `supabase/migrations/20261211000100_nexus_worker_gateway_rate_limit.sql` through the tracked migration workflow so the remote migration history is updated.
4. Verify that `nexus_worker_rate_limits` exists, RLS is enabled, and only `service_role` can access the table and execute the two helper RPCs.
5. Deploy the updated Edge Function:
   ```bash
   supabase functions deploy nexus-worker-gateway --project-ref eeqrqfmamfvffihbpijn
   ```
   Replace the space in the project ref with the exact ref shown above when running the command.
6. Verify the deployed function version and confirm the server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` secrets are present. Never put these values in the repository, worker package, or logs.
7. Run the Preview-only lifecycle smoke from a Vercel Preview environment. It requires `VERCEL_ENV=preview`, `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_URL`, and `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`. The script creates temporary test records and removes them in its cleanup phase.
8. Only after the new gateway passes the smoke, separately approve and publish the production pairing UI.
9. Install one physical worker using the package instructions in `workers/nexus-worker/README.md`; use the one-time pairing code and verify a real heartbeat/proof before onboarding additional workers.

## Safety boundaries

- Do not deploy the Edge Function before its migration is applied.
- Do not enable production pairing UI before the gateway version and E2E smoke are verified.
- Do not enable unattended autostart; worker credentials remain memory-only.
- Do not copy credentials into chat, logs, GitHub files, or the worker package.
- A successful Preview smoke does not prove that a physical worker is online. The first real worker proof is a separate acceptance gate.

## Relevant files

- Migration: `supabase/migrations/20261211000100_nexus_worker_gateway_rate_limit.sql`
- Gateway: `supabase/functions/nexus-worker-gateway/index.ts`
- Preview smoke: `scripts/nexus-worker-pairing-preview-smoke.mjs`
- Worker install/proof: `workers/nexus-worker/README.md`
