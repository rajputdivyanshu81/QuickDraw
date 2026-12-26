#!/usr/bin/env bash
# Starts one image the way Kubernetes will (not root, files read-only, no special rights) and checks that it works.
# Brings its own empty PostgreSQL, Redis or RabbitMQ, and uses no real key.
#
#   .github/scripts/check-image.sh http-backend|ws-backend|worker <image> <migrate image>
#   .github/scripts/check-image.sh ai-interviewer-agent <image>
set -euo pipefail

app=$1 image=$2 migrate=${3:-}
net=quickdraw-check-$$
db="postgresql://postgres:postgres@$net-db:5432/quickdraw"
# "never" because our images are nowhere else, and somebody could publish one with the same name
strict=(--pull never --network "$net" --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges)

clean() {
  local code=$?
  if [ $code != 0 ]; then echo "--- What $app wrote:"; docker logs "$net-app" 2>&1 | tail -50 || true; fi
  docker rm -fv "$net-app" "$net-db" "$net-redis" "$net-rabbit" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
  exit $code
}
trap clean EXIT

fail() { echo "FAILED: $*" >&2; exit 1; }
# Tries a command for up to 60 seconds
wait_for() {
  local what=$1; shift
  for _ in $(seq 60); do "$@" >/dev/null 2>&1 && { echo "ok: $what"; return; }; sleep 1; done
  fail "$what"
}
in_app() { docker exec -i "$net-app" "$@"; }
# Prints the status of a request from inside the container: the images have no curl
status() {
  in_app node -e '
    const [method, port, path, upgrade] = process.argv.slice(1);
    const headers = upgrade ? { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": 13, "Sec-WebSocket-Key": "MDEyMzQ1Njc4OWFiY2RlZg==" } : {};
    const done = code => { console.log(code); process.exit(); };
    require("http").request({ method, port, path, headers }).on("response", r => done(r.statusCode)).on("upgrade", () => done(101)).on("error", e => done(e.message)).end();
  ' "$@"
}
expect() { # expect <status> <what> <method> <port> <path> [upgrade]
  local want=$1 what=$2 got; shift 2
  got=$(status "$@")
  [ "$got" = "$want" ] || fail "$what: expected $want, got $got"
  echo "ok: $what ($got)"
}
is_healthy() { [ "$(docker inspect -f '{{.State.Health.Status}}' "$net-app")" = healthy ]; }
start_app() { docker run -d --name "$net-app" --health-interval 2s "${strict[@]}" "$@" "$image" >/dev/null; }

docker network create "$net" >/dev/null

stops_with=0
if [ "$app" = ai-interviewer-agent ]; then
  # LiveKit says so when it was asked to stop, after the last interview
  stops_with=143
  # Without keys it does not start at all. Nobody answers at this address, so this shows only that the program
  # and its LiveKit parts load, not that it can hold an interview.
  start_app -e LIVEKIT_URL=ws://127.0.0.1:9 -e LIVEKIT_API_KEY=check -e LIVEKIT_API_SECRET=check -e DEEPGRAM_API_KEY=check
  wait_for "the health check of the image" is_healthy
  in_app node --input-type=module -e 'await import("@livekit/rtc-node").then(async m => { new m.Room(); await m.dispose(); })' || fail "LiveKit does not load"
  echo "ok: LiveKit loads"
else
  docker run -d --name "$net-db" --network "$net" -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=quickdraw postgres:15-alpine >/dev/null
  settings=(-e DATABASE_URL="$db" -e CLERK_SECRET_KEY=sk_test_check)
  if [ "$app" = worker ]; then
    docker run -d --name "$net-rabbit" --network "$net" rabbitmq:4-alpine >/dev/null
    # There is no email to send, and at this address nobody would take one
    settings+=(-e RABBITMQ_URL="amqp://$net-rabbit" -e EMAIL_TASK_SECRET=only-for-this-check-0123456789abcdef
      -e EMAIL_FROM=check@example.com -e BREVO_API_KEY=check -e BREVO_API_URL=http://127.0.0.1:9)
  else
    docker run -d --name "$net-redis" --network "$net" redis:7-alpine >/dev/null
    settings+=(-e REDIS_URL="redis://$net-redis:6379")
  fi
  # Over the network, because the first start of PostgreSQL answers only inside its container
  wait_for "PostgreSQL answers" docker exec "$net-db" pg_isready -h "$net-db" -U postgres
  docker run --rm "${strict[@]}" -e DATABASE_URL="$db" "$migrate" || fail "the migrations"

  start_app "${settings[@]}"
  wait_for "the health check of the image" is_healthy

  # /health does not ask the database, and the engine of Prisma is what breaks first in an image
  rooms=$(in_app node --input-type=module -e '
    const { prismaClient } = await import("@repo/db/client");
    console.log(await prismaClient.room.count());
    process.exit();') || fail "the database"
  [ "$rooms" = 0 ] || fail "the database: expected 0 rooms, got $rooms"
  echo "ok: the database answers"

  # They go on without Redis and RabbitMQ, so it takes a look to know that they found them
  is_in_redis() { docker exec "$net-redis" redis-cli client list | grep -q 'lib-name=ioredis'; }
  is_in_rabbit() { in_app node -e 'fetch("http://127.0.0.1:8081/health").then(r => r.json()).then(h => process.exit(h.rabbitmq === "ok" ? 0 : 1))'; }
  case $app in
    http-backend)
      wait_for "connected to Redis" is_in_redis
      expect 200 "health" GET 3001 /health
      expect 403 "a request without a login is refused" POST 3001 /room;;
    ws-backend)
      wait_for "connected to Redis" is_in_redis
      expect 200 "health" GET 8080 /health
      expect 401 "a WebSocket without a login is refused" GET 8080 "/?token=" upgrade;;
    worker)
      wait_for "waits for emails at RabbitMQ" is_in_rabbit;;
  esac
fi

[ "$(in_app id -u)" != 0 ] || fail "it runs as root"
started=$SECONDS
docker stop -t 30 "$net-app" >/dev/null
code=$(docker inspect -f '{{.State.ExitCode}}' "$net-app")
# 137 means that it did not listen and was killed
[ "$code" = $stops_with ] || fail "it did not stop as it should: exit code $code and not $stops_with"
echo "ok: stopped by itself after $((SECONDS - started)) s (exit code $code)"
