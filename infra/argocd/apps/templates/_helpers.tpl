{{/* Something when a part is turned on. Call with (dict "root" $ "part" $part) */}}
{{- define "apps.enabled" -}}
{{- $on := not .part.onlyWith }}
{{- range .part.onlyWith }}{{ if index $.root.Values . }}{{ $on = true }}{{ end }}{{ end }}
{{- if and $on (ne (toString .part.enabled) "false") }}yes{{ end }}
{{- end }}

{{/*
What only this cluster knows: names that terraform gives out. Everything else is in the values of each part.
`values` of a part go below it (values-10000.yaml).
The names have to be the same as in infra/terraform/modules/platform. The programs of the platform have no roles
here: Pod Identity links them to their service accounts by itself.
*/}}
{{- define "apps.clusterValues" -}}
{{- $v := .root.Values }}
{{- $cluster := printf "quickdraw-%s" $v.environment }}
{{- $account := toString $v.accountId }}
{{- if not (regexMatch "^[0-9]{12}$" $account) }}{{ fail "accountId has to be the 12 numbers of the AWS account, see infra/README.md" }}{{ end }}
{{- $role := printf "arn:aws:iam::%s:role/%s-" $account $cluster }}
{{- $tags := dict "Project" "quickdraw" "Environment" $v.environment "ManagedBy" "kubernetes" }}
{{- $values := dict }}
{{- if eq .name "base" }}
{{- $namespaces := dict }}
{{- if or $v.linkerd $v.chaosMesh }}{{ $_ := set $namespaces "cert-manager" "restricted" }}{{ end }}
{{- if $v.linkerd }}{{ $_ := set $namespaces "linkerd" "restricted" }}{{ $_ := set $namespaces "linkerd-cni" "privileged" }}{{ end }}
{{- if $v.chaosMesh }}{{ $_ := set $namespaces "chaos-mesh" "privileged" }}{{ end }}
{{- if $namespaces }}{{ $_ := set $values "namespaces" $namespaces }}{{ end }}
{{- else if eq .name "aws-load-balancer-controller" }}
{{- /* By its name, because the VPC gets a new number each time it is built again */}}
{{- $values = dict "clusterName" $cluster "region" $v.region "vpcTags" (dict "Name" $cluster) "defaultTags" $tags }}
{{- else if eq .name "karpenter" }}
{{- $values = dict "settings" (dict "clusterName" $cluster "interruptionQueue" (printf "%s-karpenter" $cluster)) }}
{{- else if eq .name "karpenter-nodes" }}
{{- $values = dict "clusterName" $cluster "tags" $tags }}
{{- else if eq .name "loki" }}
{{- $bucket := printf "%s-loki-%s" $cluster $account }}
{{- $values = dict "loki" (dict "storage" (dict "bucketNames" (dict "chunks" $bucket "ruler" $bucket) "s3" (dict "region" $v.region))) }}
{{- else if eq .name "tempo" }}
{{- $s3 := dict "bucket" (printf "%s-tempo-%s" $cluster $account) "region" $v.region "endpoint" (printf "s3.%s.amazonaws.com" $v.region) }}
{{- $values = dict "tempo" (dict "storage" (dict "trace" (dict "s3" $s3))) }}
{{- else if eq .name "monitoring-config" }}
{{- $values = dict "region" $v.region "receiverRoleArn" (ternary (printf "%smonitoring" $role) "" $v.alertMessages) }}
{{- else if eq .name "gateway" }}
{{- $values = dict "secrets" (dict "region" $v.region "roleArn" (printf "%sgateway" $role)) }}
{{- else if eq .name "quickdraw" }}
{{- $roles := dict }}
{{- range $app := list "http-backend" "ws-backend" "ai-interviewer-agent" "worker" "pgbouncer" "migrations" }}
{{- $_ := set $roles $app (printf "%s%s" $role $app) }}
{{- end }}
{{- $values = dict
  "image" (dict "registry" (printf "%s.dkr.ecr.%s.amazonaws.com" $account $v.region))
  "secrets" (dict "region" $v.region "roleArns" $roles)
  "database" (dict "host" (required "databaseHost is missing, see infra/README.md" (trimPrefix "DATABASE_HOST" $v.databaseHost))) }}
{{- with $v.databaseCopyHost }}{{- $_ := set $values.database "copyHost" . }}{{- end }}
{{- end }}
{{- if and $v.linkerd (has .name (list "gateway" "quickdraw")) }}{{ $_ := set $values "linkerd" (dict "enabled" true) }}{{ end }}
{{- toYaml (mergeOverwrite (deepCopy (.part.values | default dict)) $values) }}
{{- end }}
