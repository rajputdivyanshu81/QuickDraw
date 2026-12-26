#!/usr/bin/env bash
# Fetches the programs that check.sh needs (Linux, about 450 MB) into a new folder, and checks that each is the real one.
#
#   infra/argocd/checks/tools.sh <folder>
#
# Versions: helm is the one inside our Argo CD, envoy the one of our Envoy Gateway, promtool, otelcol-k8s and egctl
# those that run in the cluster. When a version in infra/argocd/apps/values.yaml changes, change it here as well.
set -euo pipefail
mkdir -p "$1" && cd "$1"

get() { # get <address> <sha256> [the file inside]
  local file=${1##*/}
  curl -fsSL --retry 5 --retry-all-errors -o "$file" "$1"
  echo "$2  $file" | sha256sum --check --quiet
  if [ $# = 3 ]; then
    tar xzf "$file" --transform 's#.*/##' "$3" && rm "$file"
  fi
}

github=https://github.com
get https://get.helm.sh/helm-v4.3.3-linux-amd64.tar.gz \
  6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656 linux-amd64/helm
get $github/yannh/kubeconform/releases/download/v0.8.0/kubeconform-linux-amd64.tar.gz \
  9bc2bffbf71f261128533edaf912153948b7ff238f9a531ae6d34466ec287883 kubeconform
get $github/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz \
  c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6 trivy
get $github/prometheus/prometheus/releases/download/v3.17.0/prometheus-3.17.0.linux-amd64.tar.gz \
  9a73a05033c76ccec9dba2285eabdd897d347186908fa79417356f915fdb9427 prometheus-3.17.0.linux-amd64/promtool
get $github/envoyproxy/gateway/releases/download/v1.10.1/egctl_v1.10.1_linux_amd64.tar.gz \
  ac462e567f7c46698b1d664bac82627614bcb0d2fc00bb5bf055cc1a04def0c1 bin/linux/amd64/egctl
get $github/open-telemetry/opentelemetry-collector-releases/releases/download/v0.167.0/otelcol-k8s_0.167.0_linux_amd64.tar.gz \
  9eb9c25c902641de23886a7b0e753fb8877af808872747d1e9b110277900718b otelcol-k8s
get $github/envoyproxy/envoy/releases/download/v1.40.2/envoy-1.40.2-linux-x86_64 \
  1d64506e25c1844f146162ddb2ece7010fa4e784faddb40a079021491f1f03cc
mv envoy-1.40.2-linux-x86_64 envoy && chmod +x envoy
