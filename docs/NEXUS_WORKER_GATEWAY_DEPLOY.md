# Nexus Worker Gateway — production operations runbook

Updated: 13 Dec 2026

## Production state

The controlled v4 rollout is complete for Sites Wayne production.

- Supabase project: `eeqrqfmamfvffihbpijn` (`sites-wayne-production`, `sa-east-1`).
- Migration `20261213000825_nexus_worker_gateway_rate_limit`: applied.
- Migration `20261213002134_nexus_worker_rate_limit_returning_fix`: applied.
- Edge Function `nexus-worker-gateway`: `ACTIVE`, version `4`.
- Edge Function `nexus-builder-worker`: `ACTIVE`, version `1`.
- Vercel project `sites-wayne`: production deployment `READY` from `main`, commit `ade5262d7bc68c8b439ab5a386d43a8e74f53894`.
- Production variable `NEXUS_WORKER_PAIRING_V1=1`: configured.
- The production Nexus site responds over HTTPS; the worker-presence API requires an authenticated session.
- CI for the gateway quota correction passed. The quota smoke allowed the first request and rejected the request above the limit.

Production pairing is enabled. The first physical worker has **not** yet been certified; no real-machine proof/heartbeat has been recorded in this release handoff.

## Pairing and worker security

- Pairing v1 uses short-lived, single-use `nxp1_` codes. The database stores only the SHA-256 hash.
- The gateway exchanges a pairing code for an `nxw1_` worker credential and stores only its hash.
- A pairing code expires within 10 minutes and is rate limited to 12 code requests per user per hour.
- Worker credentials are entered interactively and kept in memory by the worker process. They are not written to the package or local configuration.
- Heartbeat, claim and finish operations require the worker bearer credential and apply operation-specific limits.
- The runtime remains allowlisted to JSON and Markdown capabilities. Shell, arbitrary Python, Docker, eval and browser automation are blocked.
- Unattended autostart stays disabled until secure OS credential storage is implemented.

## First physical worker acceptance

Run this only when the target computer is available.

1. Sign in to the production Nexus site and open **Nexus Studio**.
2. In the worker enrollment panel, choose a name and platform, then generate a pairing code. Generate it immediately before the installation because it is single-use and short-lived.
3. Download the portable Nexus Worker ZIP from the release artifact and extract it.
4. On Windows, open PowerShell in the extracted folder and run:
   ```powershell
   .\prove.ps1
   ```
   On Linux/macOS, run:
   ```bash
   ./prove.sh
   ```
5. Enter the pairing code when prompted. Do not paste it into chat, a terminal command line, GitHub, or logs.
6. Accept the proof only when the script reports an integrity check, a real heartbeat with HTTP 200, and a sanitized proof UUID. Verify the worker is visible in Nexus Studio afterward.
7. Keep the proof UUID and timestamp for the release record. Do not enable autostart or unattended job execution as part of this first proof.

The proof script deliberately does not claim a job automatically. A separate controlled job test must be performed after the first heartbeat is verified.

## Deploying future gateway changes

For any future gateway release, preserve this order:

1. Confirm the target project ref is `eeqrqfmamfvffihbpijn`.
2. Inspect remote migration history. Apply only migrations intended for this release.
3. Apply the required database migration before deploying the Edge Function.
4. Verify table RLS, grants, helper RPC execution privileges, and rate-limit behavior.
5. Deploy `nexus-worker-gateway` to the same project.
6. Confirm the Edge Function state/version and required server-side Supabase secrets without printing values.
7. Run the isolated Preview lifecycle smoke and review its cleanup result.
8. Deploy the matching Vercel application and verify production pairing remains gated by the explicit environment flag.
9. Certify a physical worker separately. A passing CI or Preview smoke is not evidence that a real workstation is online.

## Application health and external dependencies

The production `/api/health` endpoint currently reports the application and Supabase configuration as available, but overall status is `limited` because Mercado Pago is not configured. Both `MERCADO_PAGO_ACCESS_TOKEN` and `MERCADO_PAGO_WEBHOOK_SECRET` are required before payment flows can be treated as operational.

The health endpoint's AI status reports **configuration readiness only**. It does not validate the provider credential with a live request. Use the production AI smoke workflow to certify a real response; an HTTP 200 from `/api/health` is not that proof.

## Safety boundaries

- Never deploy an Edge Function before its required database migration is applied.
- Never expose pairing codes, worker credentials, Supabase service-role keys, or provider keys in source, issues, chat, or logs.
- Do not persist worker credentials in plaintext.
- Do not enable unattended autostart before OS-backed secret storage is implemented.
- A successful CI run, package checksum, or Preview smoke does not replace the first physical-worker proof.
- Keep payment, AI, marketplace and StarkIA readiness separate; one integration being configured does not certify the others.

## Relevant files

- Rate-limit migration: `supabase/migrations/20261213000825_nexus_worker_gateway_rate_limit.sql`
- Quota correction migration: `supabase/migrations/20261213002134_nexus_worker_rate_limit_returning_fix.sql`
- Gateway: `supabase/functions/nexus-worker-gateway/index.ts`
- Pairing route: `app/api/nexus/workers/pairings/route.ts`
- Preview lifecycle smoke: `scripts/nexus-worker-pairing-preview-smoke.mjs`
- Worker install/proof: `workers/nexus-worker/README.md`
