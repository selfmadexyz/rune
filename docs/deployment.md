# Deployment

Run one Bun service for TanStack Start and Elysia, PostgreSQL and a one-shot migration job. Keep pages, API, auth and callbacks on the same public origin.

## Images and configuration

`packages/web/Dockerfile` provides two targets:

| Image | Purpose |
| --- | --- |
| `elysium-web` | Bun web/API server, non-root user, port 3000 |
| `elysium-migrate` | Non-root Drizzle migration runner |

After all five validation jobs pass, CI builds and smoke-tests both images on pull requests, manual runs and pushes to `main`. Only the web build receives the repository variable `PUBLIC_APP_URL` as `VITE_SITE_URL`. Without it, the web build uses the Dockerfile default of `http://localhost:3000` for testing.

To enable GHCR publication, set `PUBLIC_APP_URL` to the canonical production origin, for example `https://app.example.com`. On pushes to `main` without this variable, CI skips release archives and publication and explains why in the web job summary. With the variable set, each successful smoke test saves its image on pushes to `main`. Publication waits for both tests to pass and uses those exact archives. Publishing images does not deploy the application.

Canonical and social URLs are compiled into the web artifact:

```env
VITE_SITE_URL=https://app.example.com
```

Rebuild when this origin changes. Public-page builds need no database or auth secrets. Supply these values to the **web runtime**:

```env
NODE_ENV=production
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

## Runtime boundary

Run `bun index.mjs` from the directory containing the matching `client/` folder. The Docker image uses `/app`. Outside Docker copy `packages/web/dist/index.mjs` and `packages/web/dist/client/` together and explicitly set `NODE_ENV=production` with the other runtime variables above. The bundle runs on Bun without workspace packages. Serve only files from the client directory. The listener limits request bodies to 1 MiB.

Terminate HTTPS at a trusted ingress, restrict direct access to Bun and replace client-supplied forwarding headers. Preserve the public host and scheme. Set `APP_URL` and `BETTER_AUTH_URL` to that HTTPS origin and use the same origin for `VITE_SITE_URL` at build time. Keep session cookies host-only and preserve their path, security attributes and separate `Set-Cookie` fields. Forward the request cookie on protected document and API requests. Disable shared caching for authenticated traffic.

## Release sequence

1. Build immutable images from a reviewed commit and record their digests.
2. Verify the database backup and review migration compatibility.
3. Run the migration image once with `DATABASE_URL`. Stop the release on any migration failure.
4. Deploy the matching web image and route HTTPS traffic to port 3000.
5. Check public HTML/metadata, `/api/health`, session persistence/renewal, logout, a protected read and mutation, and the real OAuth callback if enabled.

Migrations belong to one release job, not every application replica. Use managed secrets, database TLS and least-privilege roles. Configure restore testing, log redaction, monitoring, resource limits and a rollback or forward-fix procedure for your platform. Verify secure cookies and trusted origins through the actual HTTPS proxy.

## Rollback

Save the `repository@sha256:…` references from both publication job summaries with the commit and migration state. Keep the previous pair available. Verify the deployed digest before changing traffic. If the previous version can read and write the current schema, restore its web image and matching assets, leave the journal in place and repeat the release checks. Keep old fingerprinted assets available while existing pages still reference them.

If the previous code cannot safely use the migrated schema, stop the rollout and ship a compatible forward fix. Avoid replaying an older migration job or deleting journal entries. Data restoration requires a separate reviewed recovery plan.

[Rehearsal #91](https://github.com/selfmadexyz/rune/issues/91) tracks switching between two compatible image digests on one disposable database. The image smoke checks below validate each image independently. They do not rehearse a switch.

```bash
docker build -f packages/web/Dockerfile --target runtime -t elysium-web:local .
bun run image:migrate
IMAGE=elysium-migrate:local IMAGE_KIND=migrate bash scripts/smoke-image.sh
IMAGE=elysium-web:local IMAGE_KIND=web bash scripts/smoke-image.sh
```

Both checks migrate a fresh PostgreSQL database twice and compare journal counts. The web check also exercises generated pages, SSR, assets, sign-in and renewal. `/api/health` reports process liveness. Verify database access separately before sending traffic.

## Existing posts and migration 0002

`0002_add_post_ownership.sql` deliberately stops if existing posts have no owner. It does not infer ownership or delete data.

Before applying it to a database containing posts:

1. take and verify a backup;
2. add nullable `author_id` if the column is absent;
3. review a mapping to real authentication users and backfill every post;
4. rerun the committed migration to install the foreign key, index and `NOT NULL` constraint.

Fresh or empty databases migrate directly. Never rewrite an applied migration or run `db:push` against a shared database.

Treat this ownership rollout as forward-only unless a rollback is reviewed with the data owner. Old code cannot insert posts after `author_id` becomes required; restoring its shared-post authorization exposes data across users. Prefer a compatible forward fix. Otherwise coordinate compatible code with a reviewed inverse migration or restore a verified backup; reverting code alone is insufficient.

## Running the migration image

For local Compose PostgreSQL:

```bash
bun run image:migrate
bun run image:migrate:run
```

The second command starts local PostgreSQL and runs migrations on the Compose network using hostname `postgres`. It targets local `myapp`, does not load production credentials, and accepts `POSTGRES_PORT=<port>` for the published host port.

For a managed database, set `MIGRATION_IMAGE` to the release image reference including its digest. Supply a migration environment containing only `DATABASE_URL` reachable from the container.

```bash
docker run --rm --env-file /secure/path/migration.env "${MIGRATION_IMAGE:?Set the reviewed image digest}"
```

The web runtime image also carries the migrations: `bun /app/migrate/migrate.mjs` applies them with Drizzle's migrator, which shares the `drizzle.__drizzle_migrations` journal with `bun run db:migrate`. Use it as the release or pre-deploy command on platforms that run one in the new image before switching traffic, so no separate migration image is needed. It needs only `DATABASE_URL` and exits non-zero on failure, which should stop the rollout.

## Rate limits and migration 0003

`0003_add_rate_limit.sql` adds the `rate_limit` table; it is additive and safe to apply before the matching web image. Better Auth stores one counter per client IP and auth path there, so limits survive restarts and are shared by every replica. Defaults: 100 auth requests per minute per client, the stricter Better Auth rules for sign-in/sign-up, and three password-reset, verification-email or account-deletion requests per minute.

The client IP comes from `X-Forwarded-For`. Deploy behind a proxy that overwrites that header, or set `advanced.ipAddress.ipAddressHeaders`/`trustedProxies` in `packages/backend/src/modules/auth/auth.ts` for your platform; otherwise clients can spoof it to bypass limits. Keep the table during application rollback. Removing it requires a reviewed migration after all deployed versions stop using it.

No cleanup job is needed: when a client calls a rate-limited `/api/auth/*` route again after its window has expired, Better Auth deletes every row idle for longer than the longest window in `rateLimit` (60 s). Server-side session reads (`auth.api.getSession`) skip the rate limiter and never prune. Rows from first-time clients only go away at the next such request, and the delete scans `last_request` without an index. `packages/backend/test/rate-limit.integration.test.ts` fails if a Better Auth upgrade drops that pruning or widens its cutoff.

## HTTP and caching

Bun serves public files and passes other requests to the shared entry. Elysia owns `/api` and `/api/*`, including authentication and unknown API paths. Start handles the remaining routes. Development `/api/swagger` documentation is disabled in production.

| Response | Cache policy |
| --- | --- |
| Generated and dynamic HTML, `/api` and `/api/*` | `no-store` |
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
