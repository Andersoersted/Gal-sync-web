# GalSync

Multitenant iPhone GAL-to-CardDAV SaaS scaffold built with Bun, Hono, TanStack Router, Tailwind v4.2, PostgreSQL, SuperTokens, Radicale, and Dokploy/Traefik.

## What is in this repo

- `apps/api`: Microsoft OIDC login, SuperTokens session management, tenant-aware admin APIs, and the Traefik CardDAV auth endpoint.
- `apps/worker`: Microsoft Graph delta sync worker and Radicale filesystem materialiser.
- `apps/web`: customer admin and ops portals built with TanStack Router, Query, Form, and Table.
- `packages/db`: shared PostgreSQL client, migration runner, tenant queries, and RLS-aware helpers.
- `infra/radicale`: open-source CardDAV server configuration.
- `docker-compose.yml`: Dokploy-oriented compose stack with manual Traefik labels.

## Local setup

1. Copy `.env.example` to `.env` and fill in the real values.
2. Run the SQL migration with the admin connection string:
   - `bun run db:migrate`
   - The migration runner provisions the `app_runtime`, `worker_runtime`, and `ops_runtime` login roles from `APP_DATABASE_URL`, `WORKER_DATABASE_URL`, and `OPS_DATABASE_URL`.
3. Start the web app:
   - `bun run dev:web`
4. Start the API:
   - `bun run dev:api`
5. Start the worker:
   - `bun run dev:worker`

## Notes

- This repo assumes Cloudflare Tunnel routes into Dokploy's Traefik instance.
- Traefik is the only reverse proxy in the runtime design.
- CardDAV auth is dynamic and handled via Traefik `ForwardAuth` to the API, not static Traefik `basicauth.users`.
- PostgreSQL RLS is enabled with `FORCE ROW LEVEL SECURITY` on tenant-scoped tables. Customer access requires both tenant context and verified membership.
- The worker materialises Radicale storage on disk. Radicale documents that direct storage manipulation by scripts is supported for migrations and automation.

## Docs

- `docs/intune-deployment.md`
- `docs/entra-permissions.md`
- `docs/operator-runbook.md`
