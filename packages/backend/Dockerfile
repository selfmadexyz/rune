ARG BUN_VERSION=1.5.0

FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
COPY packages/backend/package.json ./packages/backend/
COPY packages/contracts/package.json ./packages/contracts/
RUN bun install --frozen-lockfile --ignore-scripts --filter @elysium/backend --filter @elysium/contracts

COPY packages/backend/src ./packages/backend/src
COPY packages/backend/tsconfig.json ./packages/backend/
COPY packages/contracts/src ./packages/contracts/src
RUN bun build packages/backend/src/scripts/migrate.ts --target=bun --outfile=migrate/migrate.mjs

FROM oven/bun:${BUN_VERSION} AS migrate
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/migrate ./migrate
COPY packages/backend/drizzle ./migrate/drizzle
USER bun
CMD ["bun", "/app/migrate/migrate.mjs"]

FROM build AS server
RUN bun build packages/backend/src/index.ts --target=bun --outfile=server.mjs

FROM migrate AS runtime
COPY --from=server /app/server.mjs ./
ENV PORT=3001
EXPOSE 3001
CMD ["bun", "/app/server.mjs"]
