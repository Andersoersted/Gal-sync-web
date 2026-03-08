# Operator Runbook

## Core services

- `postgres`
- `supertokens-core`
- `api`
- `worker`
- `web`
- `radicale`

## Deployment sequence

1. Populate `.env` with the production domains, database URLs, Microsoft credentials, and SuperTokens settings.
2. Run `bun run db:migrate` with `DATABASE_ADMIN_URL` pointing at the Postgres admin role.
3. Deploy the compose stack in Dokploy.
4. Attach the app to `dokploy-network`.
5. Route Cloudflare Tunnel traffic to `dokploy-traefik:80`.

## Runtime checks

- `portal.<domain>/healthz` should return `200`.
- `ops.<domain>/healthz` should return `200`.
- `contacts.<domain>` should challenge with Basic auth when hit without credentials.
- The worker log should show periodic sync passes without `worker_pass_failed`.

## Recovery actions

- If CardDAV auth fails, rotate the affected principal credential in the portal.
- If sync stalls, request a tenant sync from the portal and inspect worker logs.
- If tenant access looks incorrect, verify the session user, membership rows, and RLS context before changing data manually.

## Backups

- Back up the Postgres volume.
- Back up the Radicale collections volume.
- Keep both backups aligned to avoid tenant metadata and address-book drift.
