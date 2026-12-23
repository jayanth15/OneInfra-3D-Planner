# OneInfra Dokploy deployment

Project **OneInfra** → environment **production**.

| Service | Dokploy type | Internal name | Public URL |
| --- | --- | --- | --- |
| oneinfra-3D-frontend | Application (Dockerfile) | `oneinfra-3d-frontend-x4o7bn` | https://3d.oneinfra.in |
| oneinfra-3D-backend | Application (Dockerfile) | `oneinfra-3d-backend-tchfft` | https://oneinfra-3d-backend-tchfft-a36dfc-157-20-172-114.sslip.io |
| OneInfra-3D-Database | PostgreSQL 18 | `oneinfra-3d-db-5z9dyk:5432` | Internal only |

The frontend custom domain `3d.oneinfra.in` resolves to `157.20.172.114` and uses automatic Let's Encrypt TLS on port 3000. The original `sslip.io` frontend hostname remains enabled as an alternate address.

Both applications track `jayanth15/OneInfra-3D-Planner` on `main` and deploy through their own Dockerfile. Frontend proxies `/api/*` and `/mcp` to the backend over the Dokploy network through `API_INTERNAL_URL` (supplied as a build argument because Next bakes rewrites at build time). The backend uses `postgresql+psycopg://` with a pooled SQLAlchemy engine and creates its schema on start.

## Secrets

Secrets are configured in Dokploy environment variables, not committed. A local credential handoff (admin sign-in, MCP bearer token, deployment database password) is stored at `~/.config/oneinfra/deployment.env` with owner-only permissions. Rotate these by updating Dokploy and redeploying; do not paste them into issues or commit them.

Backend environment keys: `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `COOKIE_SECURE=true`, `DATABASE_URL`, `CORS_ORIGINS`, `PUBLIC_APP_URL`, `MCP_API_TOKEN`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `AI_MODEL`.

Frontend build arg: `API_INTERNAL_URL=http://oneinfra-3d-backend-tchfft:8000`. Runtime/build metadata: `PUBLIC_APP_URL` set to the frontend public URL.

## MCP

Remote Streamable HTTP endpoint: `https://oneinfra-3d-frontend-x4o7bn-4c362f-157-20-172-114.sslip.io/mcp` (the backend URL also works). Send `Authorization: Bearer $MCP_API_TOKEN`. The OpenCode remote MCP entry `oneinfra` uses the same URL and token. The existing admin chat and MCP tools write directly to deployed Postgres.

### Pushing local AI-generated projects

The remote MCP writes to deployment storage directly. For projects generated in a local checkout, push over the admin API:

```sh
set -a; source ~/.config/oneinfra/deployment.env; set +a
python scripts/push_to_deployment.py --db backend/data/oneinfra.db
```

Existing slugs update; new slugs are created. Use `--slug my-project` for one project or `--draft` to force draft status on the destination.

## Verification and operations

- `GET /api/health` on frontend/backend checks liveness.
- Logs: Dokploy → application → Logs; deployment history preserves build logs.
- Postgres data lives in Dokploy volume `oneinfra-3d-db-5z9dyk-data`. Configure off-server backups before treating the database as production.
- Roll back by redeploying the previous Git commit in Dokploy. Schema changes currently use additive `create_all`; introduce migrations before destructive schema updates.
- The shared material/GLB database migration is planned in [ASSET_STORAGE_PLAN.md](ASSET_STORAGE_PLAN.md); current static assets remain available in the frontend image.
