#!/usr/bin/env bash
set -euo pipefail

: "${IMAGE:?Set the image to smoke}"
: "${IMAGE_KIND:?Set web, backend or migrate}"

case "$IMAGE_KIND" in
    web|backend|migrate) ;;
    *) echo "Unsupported image kind: $IMAGE_KIND" >&2; exit 1 ;;
esac

name="elysium-smoke-${IMAGE_KIND}-${RANDOM}"
network="${name}-net"
database="${name}-db"
cleanup() {
    docker rm --force --volumes "$name" "$database" >/dev/null 2>&1 || true
    docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$network" >/dev/null
docker run --detach --name "$database" --network "$network" \
    --env POSTGRES_USER=postgres --env POSTGRES_PASSWORD=postgres --env POSTGRES_DB=elysium_test \
    postgres:17-alpine >/dev/null
ready=0
for attempt in {1..30}; do
    if docker exec "$database" pg_isready -h 127.0.0.1 -U postgres -d elysium_test >/dev/null 2>&1; then
        ready=1
        break
    fi
    sleep 1
done
if [[ "$ready" != "1" ]]; then
    echo "Smoke PostgreSQL did not become ready over TCP" >&2
    docker logs "$database" >&2 || true
    exit 1
fi

url="postgresql://postgres:postgres@${database}:5432/elysium_test"
sql() {
    docker exec "$database" psql -v ON_ERROR_STOP=1 -U postgres -d elysium_test -Atc "$1"
}

runner=(bun /app/migrate/migrate.mjs)
if [[ "$IMAGE_KIND" == migrate ]]; then
    runner=()
fi
migrate() {
    docker run --rm --network "$network" --env DATABASE_URL="$1" "$IMAGE" "${runner[@]}"
}

if [[ "$IMAGE_KIND" != web ]]; then
    sql "CREATE ROLE smoke_reader LOGIN PASSWORD 'smoke'"
    if denial=$(migrate "postgresql://smoke_reader:smoke@${database}:5432/elysium_test" 2>&1); then
        echo "Migration unexpectedly succeeded without schema privileges" >&2
        exit 1
    else
        code=$?
        if [[ "$code" -ge 125 ]]; then
            echo "Migration container failed to run (exit $code)" >&2
            exit "$code"
        fi
        if ! grep -Eq '^[[:space:]]*code:[[:space:]]*"42501",?[[:space:]]*$' <<<"$denial"; then
            echo "Expected PostgreSQL insufficient privilege (42501) during migration" >&2
            exit 1
        fi
    fi
fi
migrate "$url"
sql "SELECT to_regclass('public.posts') IS NOT NULL AND to_regclass('public.rate_limit') IS NOT NULL" | grep -qx t

if [[ "$IMAGE_KIND" != web ]]; then
    sql "SELECT is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='posts' AND column_name='author_id'" | grep -qx NO
    count=$(sql "SELECT count(*) FROM drizzle.__drizzle_migrations")
    [[ "$count" -gt 0 ]]
    migrate "$url"
    [[ "$(sql "SELECT count(*) FROM drizzle.__drizzle_migrations")" == "$count" ]]
fi
if [[ "$IMAGE_KIND" == migrate ]]; then
    legacy=$(docker build --quiet --file packages/web/Dockerfile --target migrate .)
    sql "CREATE DATABASE elysium_upgrade"
    upgrade_url="postgresql://postgres:postgres@${database}:5432/elysium_upgrade"
    docker run --rm --network "$network" --env DATABASE_URL="$upgrade_url" "$legacy"
    journal() {
        docker exec "$database" psql -v ON_ERROR_STOP=1 -U postgres -d elysium_upgrade -Atc \
            "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id"
    }
    baseline_b286023=$(cat <<'JOURNAL'
1|0a88a373f92c32039cd7b443ec810d8ae9ac54367e6c70abebf64ed474e4b9a0|1766236321444
2|e7ad9ec67c394969032b575438b00a6e4c25aeae7879a8b93036c55a466b8ed8|1766245687990
3|df3234980b0396a5e5f0a68662f5e87a030eed5cbc642d283429911af26fef55|1789570694292
4|9c9fbbd2e132eb435feff5c06b4ddd54da6c1f5a0d9fb618c37f7406f7f0a58d|1793908361780
JOURNAL
    )
    before=$(journal)
    fresh=$(sql "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id")
    if [[ "$before" != "$baseline_b286023" && "$before" != "$baseline_b286023"$'\n'* ]]; then
        echo "Legacy journal differs from the applied migrations at b286023" >&2
        exit 1
    fi
    if [[ "$fresh" != "$before" ]]; then
        echo "Fresh and legacy migration journals differ" >&2
        exit 1
    fi
    migrate "$upgrade_url"
    after=$(journal)
    if [[ "$before" != "$after" ]]; then
        echo "Migration runner changed the legacy journal" >&2
        exit 1
    fi
    exit 0
fi

port=3000
if [[ "$IMAGE_KIND" == backend ]]; then
    port=3101
fi
docker run --detach --name "$name" --network "$network" \
    --publish "127.0.0.1::$port" \
    --env PORT="$port" \
    --env DATABASE_URL="$url" \
    --env BETTER_AUTH_SECRET=smoke-only-secret-at-least-32-characters \
    --env BETTER_AUTH_URL=http://localhost --env APP_URL=http://localhost \
    --env GOOGLE_CLIENT_ID=smoke-client --env GOOGLE_CLIENT_SECRET=smoke-secret \
    --env EMAIL_TRANSPORT=console "$IMAGE" >/dev/null
address=$(docker port "$name" "$port/tcp")
for attempt in {1..30}; do
    if curl --fail --silent --connect-timeout 1 --max-time 3 "http://${address}/api/health" | grep -q '"status":"healthy"'; then
        if [[ "$IMAGE_KIND" == backend ]]; then
            uid=$(docker exec "$name" id -u)
            [[ "$uid" -gt 0 ]]
            for probe in /:404 /api/posts:401 /api/no-such-route:404; do
                status=$(curl --silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}' "http://${address}${probe%:*}")
                if [[ "$status" != "${probe#*:}" ]]; then
                    echo "Expected $probe, got $status" >&2
                    exit 1
                fi
            done
        fi
        exit 0
    fi
    sleep 1
done
docker logs "$name" >&2
exit 1
