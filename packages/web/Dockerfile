ARG BUN_VERSION=1.5.0

FROM oven/bun:${BUN_VERSION} AS dependencies
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/web/package.json ./packages/web/
COPY packages/backend/package.json ./packages/backend/
COPY packages/contracts/package.json ./packages/contracts/
RUN bun install --frozen-lockfile --ignore-scripts

FROM dependencies AS migration-build
COPY tsconfig.json ./
COPY packages/backend ./packages/backend
RUN bun build packages/backend/src/scripts/migrate.ts --target=bun --outfile=migrate/migrate.mjs \
    && cp -R packages/backend/drizzle migrate/drizzle

FROM oven/bun:${BUN_VERSION} AS migrate
WORKDIR /app
COPY --from=migration-build --chown=bun:bun /app/migrate ./migrate
ENV NODE_ENV=production
USER bun
CMD ["bun", "/app/migrate/migrate.mjs"]

FROM dependencies AS build
COPY . .

ARG VITE_SITE_URL=http://localhost:3000
ENV NODE_ENV=production
ENV VITE_SITE_URL=${VITE_SITE_URL}

RUN bun run build:web

FROM oven/bun:${BUN_VERSION} AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY --from=build --chown=bun:bun /app/packages/web/dist/index.mjs ./index.mjs
COPY --from=build --chown=bun:bun /app/packages/web/dist/client ./client
COPY --from=migration-build --chown=bun:bun /app/migrate ./migrate

USER bun
EXPOSE 3000
CMD ["bun", "index.mjs"]
