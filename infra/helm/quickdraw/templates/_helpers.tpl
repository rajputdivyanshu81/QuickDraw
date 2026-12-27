{{/* Labels that never change. `app` is the name of one server. Call with (dict "root" $ "app" "ws-backend") */}}
{{- define "qd.selector" -}}
app.kubernetes.io/name: {{ .app }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
{{- end }}

{{- define "qd.labels" -}}
{{ include "qd.selector" . }}
app.kubernetes.io/part-of: quickdraw
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
quickdraw/environment: {{ .root.Values.environment }}
{{- end }}

{{- define "qd.image" -}}
{{ required "image.registry is missing" .root.Values.image.registry }}/{{ .repository }}:{{ required "image.tag is missing" .root.Values.image.tag }}
{{- end }}

{{/* The settings of one server that are not secret. Their names are in .env.example of each app. */}}
{{- define "qd.settings" -}}
{{- $v := .root.Values }}
# In staging too: in development a login that ran out still works for 10 minutes
NODE_ENV: production
PORT: {{ get (dict "http-backend" "3001" "ws-backend" "8080" "ai-interviewer-agent" "8090" "worker" "8081") .app | quote }}
{{- /* The voice interviewer has none of these */}}
{{- if ne .app "ai-interviewer-agent" }}
METRICS_PORT: "9464"
LOG_FORMAT: json
{{- with $v.monitoring.tracesUrl }}
OTEL_EXPORTER_OTLP_ENDPOINT: {{ . }}
{{- end }}
# Only used when there is a SENTRY_DSN among the secrets
SENTRY_ENVIRONMENT: {{ $v.environment }}
SENTRY_RELEASE: {{ $v.image.tag | quote }}
{{- end }}
{{- if and $v.loadTest.publicKey (has .app (list "http-backend" "ws-backend")) }}
NODE_OPTIONS: --import=/load-test/test-key.mjs
LOAD_TEST_PUBLIC_KEY_FILE: /load-test/public-key.json
{{- end }}
{{- $own := index $v.config .app }}
{{- if eq .app "worker" }}
{{- /* It writes the same emails as the API, so these come from there and cannot differ */}}
{{- $own = merge (dict) $own (pick (index $v.config "http-backend") "SITE_URL" "EMAIL_FROM" "EMAIL_PROVIDER" "AWS_REGION" "SES_CONFIGURATION_SET") }}
{{- end }}
{{- range $name, $value := $own }}
{{- if $value }}
{{ $name }}: {{ $value | quote }}
{{- end }}
{{- end }}
{{- end }}

{{/* New pods when the settings changed, or when somebody says that a secret did */}}
{{- define "qd.revision" -}}
quickdraw/config: {{ include "qd.settings" . | sha256sum | trunc 16 }}
quickdraw/secrets: {{ .root.Values.secretsRevision | quote }}
{{- if and .root.Values.loadTest.publicKey (has .app (list "http-backend" "ws-backend")) }}
quickdraw/load-test: {{ sha256sum .root.Values.loadTest.publicKey | trunc 16 | quote }}
{{- end }}
{{- if and .root.Values.linkerd.enabled (ne .app "ai-interviewer-agent") }}
{{ include "qd.meshed" "9464" }}
# Only the way to PgBouncer needs the proxy. Everything else has its own encryption and goes past it, so that Redis or
# the internet do not depend on it. A new address outside is right without a change here. 20001 is in no list of ports to
# skip: Linkerd tests itself with it before a server may start.
config.linkerd.io/skip-outbound-ports: "1-6431,6433-20000,20002-65535"
{{- end }}
{{- end }}

{{/* Call it with the port for Prometheus, which has no proxy and does not need one here */}}
{{- define "qd.meshed" -}}
linkerd.io/inject: enabled
config.linkerd.io/skip-inbound-ports: {{ . | quote }}
{{- end }}

{{- define "qd.podSecurity" -}}
securityContext:
  runAsNonRoot: true
  runAsUser: {{ .uid | default 1000 }}
  runAsGroup: {{ .uid | default 1000 }}
  fsGroup: {{ .uid | default 1000 }}
  seccompProfile: { type: RuntimeDefault }
{{- end }}

{{- define "qd.containerSecurity" -}}
securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities: { drop: [ALL] }
{{- end }}

{{/* `hash` is the label that tells the versions apart, so that each version is spread by itself */}}
{{- define "qd.placement" -}}
{{- $capacityType := .capacityType | default .root.Values.placement.capacityType }}
nodeSelector:
  karpenter.sh/capacity-type: {{ $capacityType }}
affinity:
  nodeAffinity:
    requiredDuringSchedulingIgnoredDuringExecution:
      nodeSelectorTerms:
        - matchExpressions:
            - key: kubernetes.io/arch
              operator: In
              values: {{ toJson (.architectures | default .root.Values.image.architectures) }}
{{- if eq $capacityType "spot" }}
tolerations:
  - { key: quickdraw/spot, operator: Exists, effect: NoSchedule }
{{- end }}
topologySpreadConstraints:
  - topologyKey: topology.kubernetes.io/zone
    maxSkew: 1
    whenUnsatisfiable: {{ .root.Values.placement.zoneSpread }}
    labelSelector:
      matchLabels: {{- include "qd.selector" . | nindent 8 }}
    matchLabelKeys: [{{ .hash }}]
  - topologyKey: kubernetes.io/hostname
    maxSkew: 1
    whenUnsatisfiable: ScheduleAnyway
    labelSelector:
      matchLabels: {{- include "qd.selector" . | nindent 8 }}
    matchLabelKeys: [{{ .hash }}]
{{- end }}

{{/* Only ask if the server itself answers. Without PostgreSQL or Redis it goes on, and a restart would not help. */}}
{{- define "qd.probes" -}}
startupProbe:
  httpGet: { path: {{ .path }}, port: http }
  periodSeconds: 2
  failureThreshold: 45
readinessProbe:
  httpGet: { path: {{ .path }}, port: http }
  periodSeconds: 5
  timeoutSeconds: 3
  failureThreshold: 3
livenessProbe:
  httpGet: { path: {{ .path }}, port: http }
  periodSeconds: 20
  timeoutSeconds: 5
  failureThreshold: 6
{{- end }}

{{/* Only for load tests, see load-test.yaml */}}
{{- define "qd.loadTestMount" -}}
{{- if .Values.loadTest.publicKey }}
- { name: load-test, mountPath: /load-test, readOnly: true }
{{- end }}
{{- end }}
{{- define "qd.loadTestVolume" -}}
{{- if .Values.loadTest.publicKey }}
- name: load-test
  configMap: { name: load-test }
{{- end }}
{{- end }}

{{- define "qd.env" -}}
envFrom:
  - configMapRef: { name: {{ .app }} }
  - secretRef: { name: {{ .app }} }
{{- end }}
