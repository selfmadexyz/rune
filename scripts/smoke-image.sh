#!/usr/bin/env bash
set -euo pipefail

: "${IMAGE:?Set the image to smoke}"
: "${IMAGE_KIND:?Set web or migrate}"

case "$IMAGE_KIND" in
    web|migrate) ;;
    *) echo "Unsupported image kind: $IMAGE_KIND" >&2; exit 1 ;;
esac

name="elysium-smoke-${IMAGE_KIND}-${RANDOM}"
network="${name}-net"
database="${name}-db"
work=$(mktemp -d)
cleanup() {
    rm -rf "$work"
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

sql() {
    docker exec "$database" psql -v ON_ERROR_STOP=1 -U postgres -d elysium_test -Atc "$1"
}

docker run --rm --entrypoint bun "$IMAGE" -e 'if (!process.getuid() || require("node:fs").existsSync("/app/node_modules")) process.exit(1)'
command=()
if [[ "$IMAGE_KIND" == web ]]; then
    command=(bun /app/migrate/migrate.mjs)
fi
for pass in 1 2; do
    docker run --rm --name "$name" --network "$network" \
        --env DATABASE_URL="postgresql://postgres:postgres@${database}:5432/elysium_test" "$IMAGE" "${command[@]}"
    sql "SELECT to_regclass('public.posts') IS NOT NULL AND to_regclass('public.rate_limit') IS NOT NULL" | grep -qx t
    count=$(sql 'SELECT count(*) FROM drizzle.__drizzle_migrations')
    [[ "$count" -gt 0 ]]
    if [[ "$pass" == 1 ]]; then
        initial=$count
    else
        [[ "$count" == "$initial" ]]
    fi
done
if [[ "$IMAGE_KIND" == migrate ]]; then
    exit 0
fi

docker run --detach --name "$name" --network "$network" \
    --publish "127.0.0.1::3000" \
    --env PORT=3000 \
    --env DATABASE_URL="postgresql://postgres:postgres@${database}:5432/elysium_test" \
    --env BETTER_AUTH_SECRET=smoke-only-secret-at-least-32-characters \
    --env BETTER_AUTH_URL=http://localhost --env APP_URL=http://localhost \
    --env GOOGLE_CLIENT_ID=smoke-client --env GOOGLE_CLIENT_SECRET=smoke-secret \
    --env EMAIL_TRANSPORT=console "$IMAGE" >/dev/null
address=$(docker port "$name" 3000/tcp)
for attempt in {1..30}; do
    if curl --fail --silent --connect-timeout 1 --max-time 3 "http://${address}/api/health" | grep -q '"status":"healthy"'; then
        break
    fi
    sleep 1
done

http() {
    curl --fail --silent --show-error --max-time 10 --header 'Host: localhost' "http://${address}$1" "${@:2}"
}

http /api/health > "$work/health" || { docker logs "$name" >&2; exit 1; }
grep -q '"status":"healthy"' "$work/health"
for path in / /get-started; do
    docker cp "$name:/app/client${path%/}/index.html" "$work/generated"
    http "$path" > "$work/served"
    cmp "$work/generated" "$work/served"
done
http /sign-in > "$work/sign-in"
grep -q 'Sign in — Rune' "$work/sign-in"
asset=$(grep -oE '/assets/[A-Za-z0-9._-]+[.]js' "$work/served" | sed -n '1p')
[[ -n "$asset" ]]
http "$asset" -D "$work/headers" > "$work/asset"
test -s "$work/asset"
grep -qi '^cache-control: .*immutable' "$work/headers"

credentials='{"email":"smoke@example.invalid","password":"Smoke-test-only-123!","name":"Smoke"}'
http /api/auth/sign-up/email --json "$credentials" > /dev/null
sql "UPDATE \"user\" SET email_verified = true WHERE email = 'smoke@example.invalid'" | grep -qx 'UPDATE 1'
http /api/auth/sign-in/email --json "$credentials" -c "$work/cookies" > /dev/null
grep -q session_token "$work/cookies"
sql "UPDATE session SET expires_at = NOW() + INTERVAL '3 days'" | grep -qx 'UPDATE 1'
http /posts -b "$work/cookies" -D "$work/session" > "$work/private"
grep -qi '^set-cookie: .*session_token' "$work/session"
grep -q 'smoke@example.invalid' "$work/private"
sql "SELECT expires_at > NOW() + INTERVAL '6 days' FROM session" | grep -qx t
