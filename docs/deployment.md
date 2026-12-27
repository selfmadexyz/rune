# Deployment

Run one TanStack Start/Nitro web service with its embedded Elysia `/api/*` handler, PostgreSQL and one separate migration job. Keep pages, API, auth and callbacks on the same public origin.

## Images and configuration

Build the web image from `packages/web/Dockerfile` and the API and migration targets from `packages/backend/Dockerfile`.

| Image | Purpose |
| --- | --- |
| `elysium-web` | Bun web/API server, non-root user, port 3000 |
| `elysium-backend` | Standalone Elysia API, non-root user, port 3001, smoke only until cutover |
| `elysium-migrate` | One-shot Drizzle migration runner |

After all five validation jobs pass, CI builds and smoke-tests all three images on pull requests, manual runs and pushes to `main`. Only the web build receives the repository variable `PUBLIC_APP_URL` as `VITE_SITE_URL`. Without it, the web build uses the Dockerfile default of `http://localhost:3000` for testing.

To enable GHCR publication, set `PUBLIC_APP_URL` to the canonical production origin, for example `https://app.example.com`. On pushes to `main` without this variable, CI skips release archives and publication and explains why in the web job summary. With the variable set, the web and migration smoke tests save their images on pushes to `main`. Publication waits for all three tests to pass and uses those exact archives. Publishing images does not deploy the application.

Canonical and social URLs are compiled into the web artifact:

```env
VITE_SITE_URL=https://app.example.com
```

Rebuild when this origin changes. Public-page builds need no database or auth secrets. Supply these values to the **web runtime**:

```env
DATABASE_URL=postgresql://...
BETTER_AUTH_SECRET=<unique value with at least 32 characters>
BETTER_AUTH_URL=https://app.example.com
APP_URL=https://app.example.com
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
EMAIL_FROM=App <no-reply@app.example.com>
SMTP_URL=smtps://user:password@smtp.example.com:465
# Optional: export logs and errors to any OTLP/HTTP backend or collector
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp.example.com
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Bearer%20...
```

`EMAIL_FROM` must use a domain verified with your SMTP provider. Set `EMAIL_TRANSPORT=console` only for disposable smoke environments that must not send mail.

The web image sets `HOST=0.0.0.0`, `PORT=3000` and `NODE_ENV=production`. Backend secrets must never enter `VITE_*` variables, build arguments or browser imports. Register the exact Google callback `https://app.example.com/api/auth/callback/google`; automated email/password fixtures do not verify real OAuth.

## Release sequence

1. Build immutable images from a reviewed commit and record their digests.
2. Verify the database backup and review migration compatibility.
3. Run the migration image once with production backend environment values.
4. Deploy the matching web image and route HTTPS traffic to port 3000.
5. Check public HTML/metadata, `/api/health`, session persistence/renewal, logout, a protected read and mutation, and the real OAuth callback if enabled.

Migrations belong to one release job, not every application replica. Use managed secrets, database TLS and least-privilege roles. Configure restore testing, log redaction, monitoring, resource limits and a rollback or forward-fix procedure for your platform. Verify secure cookies and trusted origins through the actual HTTPS proxy.

## Existing posts and migration 0002

`0002_add_post_ownership.sql` deliberately stops if existing posts have no owner. It does not infer ownership or delete data.

Before applying it to a database containing posts:

1. take and verify a backup;
2. add nullable `author_id` if the column is absent;
3. review a mapping to real authentication users and backfill every post;
4. rerun the committed migration to install the foreign key, index and `NOT NULL` constraint.

Fresh or empty databases migrate directly. Never rewrite an applied migration or run `db:push` against a shared database.

Treat this ownership rollout as forward-only unless a rollback is reviewed with the data owner. Old code cannot insert posts after `author_id` becomes required; restoring its shared-post authorization exposes data across users. Prefer a compatible forward fix. Otherwise coordinate compatible code with a reviewed inverse migration or restore a verified backup; reverting code alone is insufficient.

## Testing the standalone API

Run `bun run image:api` then `IMAGE_KIND=backend IMAGE=elysium-backend:local bash scripts/smoke-image.sh`. This creates a disposable network and database. It exercises the API pre-deploy command twice, checks the migration journal and tests health, anonymous access and unknown routes on a non-default port. Use `IMAGE_KIND=migrate IMAGE=elysium-migrate:local` for the one-shot target.

The API image accepts backend configuration at runtime, including `DATABASE_URL`, auth and mail settings. It listens on `PORT` (default 3001) and never migrates on startup. It needs no web build, Nitro assets or `VITE_SITE_URL`. Keep the embedded service serving production traffic until the split routing and session checks land. For web builds with #76, set the server-only `API_INTERNAL_URL=http://127.0.0.1:3000` for a combined local service or use a trusted backend address such as `http://backend:3001` for separate services.

## Running the migration image

For local Compose PostgreSQL:

```bash
bun run image:migrate
bun run image:migrate:run
```

The second command starts local PostgreSQL and runs migrations on the Compose network using hostname `postgres`. It targets local `myapp`, does not load production credentials, and accepts `POSTGRES_PORT=<port>` for the published host port.

For a managed production database, run the same release image with a reviewed environment whose database URL is reachable from the container:

```bash
docker run --rm --env-file /secure/path/production.env elysium-migrate:<release>
```

Both the standalone API and legacy web runtime images also carry the migrations: `bun /app/migrate/migrate.mjs` applies them with Drizzle's migrator, which shares the `drizzle.__drizzle_migrations` journal with `bun run db:migrate`. Use it as the release or pre-deploy command on platforms that run one in the new image before switching traffic, so no separate migration image is needed. It needs only `DATABASE_URL` and exits non-zero on failure, which should stop the rollout.

## Rate limits and migration 0003

`0003_add_rate_limit.sql` adds the `rate_limit` table; it is additive and safe to apply before the matching web image. Better Auth stores one counter per client IP and auth path there, so limits survive restarts and are shared by every replica. Defaults: 100 auth requests per minute per client, the stricter Better Auth rules for sign-in/sign-up, and three password-reset, verification-email or account-deletion requests per minute.

The client IP comes from `X-Forwarded-For`. Deploy behind a proxy that overwrites that header, or set `advanced.ipAddress.ipAddressHeaders`/`trustedProxies` in `packages/backend/src/modules/auth/auth.ts` for your platform; otherwise clients can spoof it to bypass limits. To roll back, deploy code using `storage: 'memory'` first, then drop the table.

No cleanup job is needed: when a client calls a rate-limited `/api/auth/*` route again after its window has expired, Better Auth deletes every row idle for longer than the longest window in `rateLimit` (60 s). Server-side session reads (`auth.api.getSession`) skip the rate limiter and never prune. Rows from first-time clients only go away at the next such request, and the delete scans `last_request` without an index. `packages/backend/test/rate-limit.integration.test.ts` fails if a Better Auth upgrade drops that pruning or widens its cutoff.

## HTTP and caching

The web server handles generated pages, SSR, assets and API forwarding. Elysia handles API/auth; it does not serve a generic SPA fallback. Development `/api/swagger` documentation is disabled in production.

| Response | Cache policy |
| --- | --- |
| SSR HTML and `/api/*` | `no-store` |
| Fingerprinted `/assets/*` | Public, one year, immutable |
| Manifest, `robots.txt`, `sitemap.xml` | Public, one hour; stale for one day while revalidating |
| Icons | Public, one day; stale for one week while revalidating |

Keep personalized HTML and API responses out of shared caches. Longer caching for a public server-rendered route needs an explicit invalidation policy. Build-generated public pages remain at their build version until rebuilt; see [rendering](rendering.md).

## GitHub setup

These settings live on GitHub, not in the checkout, so no file here proves they exist.

- Branch ruleset on `main`: require PRs, the five validation jobs (`lint`, `audit`, `test-backend`, `test-web`, `test-e2e`), the image jobs, resolved conversations and human approvals as appropriate. Run the workflow once first so GitHub discovers the exact check names, including the reusable workflow's nested image jobs; there is no aggregate gate job. Add CODEOWNERS only once maintainers are known.
- Reviewers: Copilot code review or a Claude reviewer integration is not enabled by these files and no API key is committed. Give each one `REVIEW.md` as its checklist.
- Dependabot (`.github/dependabot.yml`) opens Bun and GitHub Actions updates; they need review and passing checks, and auto-merge is not enabled.
- Pull requests and manual runs only validate images. Only pushes to `main` with `PUBLIC_APP_URL` configured can log in and publish.
