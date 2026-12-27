#!/usr/bin/env bash
# Checks everything in infra/helm and infra/argocd for one environment, without a cluster and without AWS.
#
#   infra/argocd/checks/check.sh staging|production
#
# Needs python with PyYAML, openssl, and the programs of tools.sh in PATH. Envoy and the collector run only on
# Linux. On another computer they are left out, and the script says so.
set -euo pipefail
cd "$(dirname "$0")/../../.."
environment=$1
# Whatever happens, no program here can reach a real cluster
export KUBECONFIG=/nowhere KUBERNETES_VERSION=${KUBERNETES_VERSION:-1.36.0}
PYTHON=${PYTHON:-python3}

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
all=$out/all
step() { printf '\n== %s\n' "$*"; }
real() { # real <program>: can it run here?
  if command -v "$1" >/dev/null && [ "$(uname -s)" = Linux ]; then return; fi
  if [ -n "${CI:-}" ]; then echo "FAILED: $1 is missing"; exit 1; fi
  echo "LEFT OUT: needs Linux and $1"
  return 1
}

step "Our charts by themselves"
for chart in infra/helm/quickdraw infra/helm/gateway infra/argocd/apps infra/argocd/platform/*; do
  values=()
  if [ -f "$chart/values-$environment.yaml" ]; then values=(--values "$chart/values-$environment.yaml"); fi
  # The number is needed to find names, everything else that is missing here comes from infra/argocd/apps
  helm lint "$chart" ${values[@]+"${values[@]}"} --set-string accountId=000000000000 --quiet
done

step "All charts, filled in like Argo CD does it"
"$PYTHON" infra/argocd/checks/render.py "$environment" "$all"

step "Do all fields exist, with the right types?"
# The root file with the two values in it, put there like infra/README.md says
sed 's/ACCOUNT_ID/000000000000/; s/DATABASE_HOST/database.example.com/' "infra/argocd/bootstrap/root-$environment.yaml" > "$out/root.yaml"
experiments=()
if [ "$environment" = staging ]; then experiments=(infra/chaos/*.yaml); fi
# Without the CRDs themselves: they are made by others, and nobody publishes a schema for them
kubeconform -strict -summary -n 16 -skip CustomResourceDefinition -kubernetes-version "$KUBERNETES_VERSION" -schema-location default \
  -schema-location "$all/schemas/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json" "$all"/*.yaml \
  infra/argocd/bootstrap/project.yaml "$out/root.yaml" ${experiments[@]+"${experiments[@]}"}

step "Do the servers get what they need?"
"$PYTHON" infra/helm/checks/quickdraw.py "$all/quickdraw.yaml"
"$PYTHON" infra/helm/checks/quickdraw.py "$all/quickdraw-all.yaml"
"$PYTHON" infra/helm/checks/quickdraw.py "$all/quickdraw-10000.yaml" infra/argocd/apps/values-10000.yaml

step "With Linkerd: does the proxy wait for the last drawings, and does everything find its way?"
"$PYTHON" infra/argocd/checks/mesh.py "$all"

if [ "$environment" = staging ]; then
  step "The experiments of Chaos Mesh"
  "$PYTHON" infra/argocd/checks/chaos.py "$all"
fi

step "Is anything unsafe in our own parts?"
mkdir "$out/own"
for part in base karpenter-nodes monitoring-config gateway quickdraw quickdraw-all; do
  # Trivy does not know a Rollout, but it holds the same as a Deployment
  sed -e 's#^apiVersion: argoproj.io/v1alpha1#apiVersion: apps/v1#' -e 's#^kind: Rollout#kind: Deployment#' "$all/$part.yaml" > "$out/own/$part.yaml"
done
trivy config --quiet --severity MEDIUM,HIGH,CRITICAL --exit-code 1 --ignorefile infra/argocd/checks/trivyignore "$out/own"

step "Alerts, the checks of an update, the autoscaler and the dashboard"
"$PYTHON" infra/argocd/checks/rules.py "$all"
cp infra/argocd/checks/alerts.test.yaml "$all/"
promtool check rules --lint=all "$all/rules.yaml"
promtool test rules "$all/alerts.test.yaml"

step "What Envoy Gateway makes of it for Envoy"
# Only for this check, and gone afterwards
(cd "$out" && MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=check \
  -addext 'subjectAltName=DNS:*.example.com' -keyout key.pem -out cert.pem 2>/dev/null)
"$PYTHON" infra/helm/checks/envoy_input.py "$out/cert.pem" "$out/key.pem" "$all/quickdraw.yaml" "$all/gateway.yaml" > "$out/input.yaml"
egctl x translate --from gateway-api --to gateway-api,xds --file "$out/input.yaml" --output yaml > "$out/envoy.yaml"
# It ends without an error also when a route or a policy does not fit
if grep -B 6 'status: "False"' "$out/envoy.yaml"; then echo 'FAILED: Envoy Gateway refuses something'; exit 1; fi
if [ "$(grep -c 'type: Accepted' "$out/envoy.yaml")" -lt 5 ]; then echo 'FAILED: Envoy Gateway did not look at our routes'; exit 1; fi

step "PRIVACY: no login and no AI key in the logs of Envoy"
"$PYTHON" infra/helm/checks/access_log.py "$out/envoy.yaml"
if real envoy; then "$PYTHON" infra/helm/checks/envoy_run.py "$(command -v envoy)" "$out/envoy.yaml" "$out/cert.pem" "$out/key.pem"; fi

step "PRIVACY: nor in what the collector passes on"
if real otelcol-k8s; then "$PYTHON" infra/argocd/checks/collector.py "$(command -v otelcol-k8s)" "$all/opentelemetry-collector.yaml"; fi

printf '\nAll checks for %s are fine.\n' "$environment"
