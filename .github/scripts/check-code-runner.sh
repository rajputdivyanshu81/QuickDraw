#!/usr/bin/env bash
# Starts the image of the code runner and tries on it what a stranger could try (apps/code-runner/test/attacks.test.ts).
# It needs Linux, port 8080, Node 22, and the packages of apps/code-runner.
#
#   .github/scripts/check-code-runner.sh <image>
set -euo pipefail

image=$1
name=code-runner-check-$$
# Made up. The attacks look for it, so the container and the tests need the same one.
export CODE_RUNNER_SECRET=only-for-this-check ATTACK_URL=http://localhost:8080/run

clean() {
  local code=$?
  if [ $code != 0 ]; then echo "--- What the code runner wrote:"; docker logs "$name" 2>&1 | tail -50 || true; fi
  docker rm -fv "$name" >/dev/null 2>&1 || true
  exit $code
}
trap clean EXIT

# The same limits and rights as in docs/decisions/040-own-code-runner.md: more than other containers get, because it
# builds walls of its own. Not with --rm as there, or the log would be gone when it does not start.
# exec: Docker starts nothing from a --tmpfs otherwise, and there the finished C++ program lies.
docker run -d --pull never --name "$name" -p 8080:8080 -e CODE_RUNNER_SECRET \
  -m 2g --memory-swap 2g --pids-limit 1024 --read-only --tmpfs /tmp:exec,size=512m \
  --cap-drop ALL --cap-add SYS_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SETPCAP --cap-add CHOWN --cap-add DAC_OVERRIDE \
  --security-opt seccomp=unconfined --security-opt apparmor=unconfined "$image" >/dev/null

# It answers only after it has run a program in both languages behind its walls
for _ in $(seq 90); do
  curl -fs -m 2 http://localhost:8080/health >/dev/null && ready=yes && break
  [ "$(docker inspect -f '{{.State.Running}}' "$name")" = true ] || break
  sleep 1
done
[ "${ready:-}" = yes ] || { echo "FAILED: it did not start" >&2; exit 1; }
echo "ok: it is up, and its walls stand"

failed=0
pnpm --filter code-runner test attacks || failed=1

# Every program leaves two dead processes, and tini has to clear them away. Otherwise the list of processes fills up.
sleep 2
states=$(docker exec "$name" sh -c 'grep -hs ^State: /proc/[0-9]*/status || true')
all=$(grep -c State <<<"$states") || { echo "FAILED: cannot see its processes" >&2; exit 1; }
dead=$(grep -c 'State:.Z' <<<"$states" || true)
echo "$all processes in the container, $dead of them dead"
[ "$dead" = 0 ] || { echo "FAILED: dead processes stay behind" >&2; failed=1; }
exit $failed
