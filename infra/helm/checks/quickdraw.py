"""Finds what Kubernetes would accept and what would then not work: settings that nobody gives to the servers, and
network rules that the network of AWS understands in another way.

    quickdraw.py <quickdraw.yaml or quickdraw-all.yaml from render.py>
    quickdraw.py <quickdraw-10000.yaml from render.py> infra/argocd/apps/values-10000.yaml
"""
import functools
import pathlib
import re
import sys

import yaml

repo = pathlib.Path(__file__).resolve().parents[3]
items = [d for d in yaml.safe_load_all(open(sys.argv[1], encoding='utf8')) if d]
config = yaml.safe_load(open(repo / 'infra/helm/quickdraw/values.yaml', encoding='utf8'))['config']
wrong = []

# ---- 1. Every setting in .env.example of an app has to be one of these ----
# In AWS Secrets Manager. infra/README.md tells people to fill these in.
SECRETS = {
    'http-backend': {
        'REDIS_URL', 'CLERK_SECRET_KEY', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'STREAM_API_KEY', 'STREAM_API_SECRET', 'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY', 'BREVO_API_KEY', 'REMINDER_SECRET', 'SENTRY_DSN',
        'RABBITMQ_URL', 'EMAIL_TASK_SECRET', 'CODE_RUNNER_SECRET',
    },
    'ws-backend': {'REDIS_URL', 'CLERK_SECRET_KEY', 'SENTRY_DSN', 'KAFKA_PASSWORD'},
    'ai-interviewer-agent': {'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'DEEPGRAM_API_KEY'},
    'worker': {'CLERK_SECRET_KEY', 'BREVO_API_KEY', 'RABBITMQ_URL', 'EMAIL_TASK_SECRET', 'SENTRY_DSN'},
}
LEFT_OUT = {
    'CLERK_PUBLISHABLE_KEY': 'no server reads it',
    'BREVO_API_URL': 'only for tests',
}


def named(kind, name):
    return next(d for d in items if d['kind'] == kind and d['metadata']['name'] == name)


running = [app for app in SECRETS if any(d['kind'] == 'ConfigMap' and d['metadata']['name'] == app for d in items)]
for app in running:
    secrets = SECRETS[app]
    example = (repo / f'apps/{app}/.env.example').read_text(encoding='utf8')
    known = set(re.findall(r'^([A-Z][A-Z0-9_]*)=', example, re.M))
    template = named('ExternalSecret', app)['spec']['target'].get('template', {}).get('data', {})
    given = set(named('ConfigMap', app)['data']) | set(config[app]) | set(template) | secrets
    for name in sorted(known - given - set(LEFT_OUT)):
        wrong.append(f'{name} is in apps/{app}/.env.example, but {app} does not get it in the cluster. Put it into `config` of '
                     'infra/helm/quickdraw/values.yaml, or if it is secret into the list here and in infra/README.md')

    # What stands in the secret reaches the server only when it is passed on as a whole
    secret = named('ExternalSecret', app)['spec']
    server = next(d for d in items if d['kind'] in ('Rollout', 'Deployment') and d['metadata']['name'] == app)
    container = server['spec']['template']['spec']['containers'][0]
    if secret['target'].get('template', {}).get('mergePolicy') == 'Replace' or 'extract' not in secret['dataFrom'][0] \
            or {'secretRef': {'name': app}} not in container['envFrom']:
        wrong.append(f'{app} does not get everything that is in its secret, such as SENTRY_DSN')

# PgBouncer knows a database only by the names in its settings
databases = re.findall(r'^(\w+) = host=', named('ConfigMap', 'pgbouncer')['data']['pgbouncer.ini'], re.M)
for app in running:
    for name, address in named('ExternalSecret', app)['spec']['target'].get('template', {}).get('data', {}).items():
        asked = re.search(r'@pgbouncer:6432/(\w+)', address)
        if asked and asked[1] not in databases:
            wrong.append(f'{name} of {app} asks PgBouncer for {asked[1]}, which it does not know')

# After `secretsRevision` changed, a secret has to be fetched again before the servers that use it start again
for secret in items:
    server = next((d for d in items if d['kind'] in ('Rollout', 'Deployment') and d['metadata']['name'] == secret['metadata']['name']), None)
    if secret['kind'] == 'ExternalSecret' and server:
        revision = server['spec']['template']['metadata']['annotations'].get('quickdraw/secrets')
        if not revision or secret['metadata']['annotations'].get('quickdraw/secrets') != revision:
            wrong.append(f'secretsRevision does not reach both {secret["metadata"]["name"]} and its secret')

readme = (repo / 'infra/README.md').read_text(encoding='utf8')
for app, secrets in SECRETS.items():
    row = next((line for line in readme.splitlines() if line.startswith(f'| `{app}` |')), '')
    for name in sorted(secrets):
        if f'`{name}`' not in row:
            wrong.append(f'infra/README.md does not say that {name} belongs into the secret of {app}')

# ---- 2. What the network of AWS (VPC CNI) wants, https://docs.aws.amazon.com/eks/latest/userguide/cni-network-policy.html ----
workloads = [d for d in items if d['kind'] in ('Deployment', 'Rollout', 'Job')]
services = [d for d in items if d['kind'] == 'Service']


def labels(workload):
    return workload['spec']['template']['metadata']['labels']


def fits(selector, found):
    assert not selector.get('matchExpressions'), 'this check only knows matchLabels'
    return all(found.get(k) == v for k, v in selector.get('matchLabels', {}).items())


def ports(workload):
    return {p['name']: p['containerPort'] for c in workload['spec']['template']['spec']['containers'] for p in c.get('ports', [])}


for service in services:
    name = service['metadata']['name']
    behind = [w for w in workloads if fits({'matchLabels': service['spec']['selector']}, labels(w))]
    if len(behind) != 1:
        wrong.append(f'the service {name} leads to {len(behind)} kinds of servers')
        continue
    for port in service['spec']['ports']:
        if port['name'] != port['targetPort'] or ports(behind[0]).get(port['name']) != port['port']:
            wrong.append(f'the service {name} needs the same port and the same name of it as its server, or the network rules do not fit')

policies = [d for d in items if d['kind'] == 'NetworkPolicy']
if not any(p['spec']['podSelector'] == {} and set(p['spec']['policyTypes']) == {'Ingress', 'Egress'} and not p['spec'].get('ingress')
           and not p['spec'].get('egress') for p in policies):
    wrong.append('no rule says that nothing is allowed by itself')
for workload in workloads:
    name = workload['metadata']['name']
    own = [p for p in policies if p['spec']['podSelector'] and fits(p['spec']['podSelector'], labels(workload))]
    if len(own) != 1:
        wrong.append(f'{name} has {len(own)} network rules of its own instead of one')
        continue
    allowed = {port['port'] for rule in own[0]['spec'].get('ingress', []) for port in rule['ports']}
    if not any(fits({'matchLabels': s['spec']['selector']}, labels(workload)) for s in services) and allowed - {'metrics'}:
        wrong.append(f'nobody has to reach {name}, but its network rules let somebody in')
    for rule in own[0]['spec'].get('ingress', []):
        for port in rule['ports']:
            if isinstance(port['port'], str) and port['port'] not in ports(workload):
                wrong.append(f'a network rule of {name} names the port {port["port"]}, which it does not have')
    for rule in own[0]['spec'].get('egress', []):
        for to in rule['to']:
            if 'podSelector' in to and 'namespaceSelector' not in to and not any(
                    fits(to['podSelector'], s['spec']['selector']) for s in services):
                wrong.append(f'a network rule of {name} leads to {to["podSelector"]}, and no service has all of these labels')
            if 'ipBlock' in to and to['ipBlock']['cidr'] == '0.0.0.0/0' and '169.254.0.0/16' not in to['ipBlock'].get('except', []):
                wrong.append(f'{name} could ask the machine for its AWS keys')

# ---- 3. The alerts and the dashboard use numbers of the chart, which are written down there a second time ----
parts = yaml.safe_load(open(sys.argv[2], encoding='utf8'))['parts'] if len(sys.argv) > 2 else {}


def values(chart, part):
    """The values of a chart for this environment, as far as this check needs them."""
    def merge(a, b):
        return {**a, **{k: merge(a[k], v) if isinstance(v, dict) and isinstance(a.get(k), dict) else v for k, v in b.items()}}
    environment = named('ConfigMap', 'ws-backend')['data']['SENTRY_ENVIRONMENT']
    files = (yaml.safe_load((chart / name).read_text(encoding='utf8')) for name in ('values.yaml', f'values-{environment}.yaml'))
    return functools.reduce(merge, [*files, parts.get(part, {}).get('values', {})])


chart, monitoring = values(repo / 'infra/helm/quickdraw', 'quickdraw'), repo / 'infra/argocd/platform/monitoring'
api, ws = chart['httpBackend'], chart['wsBackend']
same = {
    'wsConnections': ws['maxConnections'], 'wsMaxServers': ws['maxReplicas'], 'wsMessageP95Seconds': ws['canary']['maxP95MessageSeconds'],
    'apiP95Seconds': api['canary']['maxP95Seconds'], 'slowRoutes': api['canary']['slowRoutes'],
}
limits = values(monitoring, 'monitoring-config')['limits']
for name in sorted(set(same) | set(limits)):
    if same.get(name) != limits.get(name):
        wrong.append(f'limits.{name} of the alerts is {limits.get(name)}, and in infra/helm/quickdraw it is {same.get(name)}')
if api['canary']['slowRoutes'] not in (monitoring / 'files/quickdraw.json').read_text(encoding='utf8'):
    wrong.append('the dashboard leaves out other slow routes than infra/helm/quickdraw')

# ---- 4. The key of the load tests ----
# A chart cannot read files outside of its folder, so this one is there twice
if (repo / 'infra/helm/quickdraw/files/load-test-key.mjs').read_text(encoding='utf8') != (repo / 'apps/load-tests/login/test-key.mjs').read_text(encoding='utf8'):
    wrong.append('copy apps/load-tests/login/test-key.mjs to infra/helm/quickdraw/files/load-test-key.mjs, they have to be the same')
has_key = any(d['kind'] == 'ConfigMap' and d['metadata']['name'] == 'load-test' for d in items)
for app in ('http-backend', 'ws-backend'):
    pod = named('Rollout', app)['spec']['template']['spec']
    parts = {
        'the settings': 'NODE_OPTIONS' in named('ConfigMap', app)['data'],
        'the folder': any(m['mountPath'] == '/load-test' for m in pod['containers'][0]['volumeMounts']),
        'the volume': any(v.get('configMap', {}).get('name') == 'load-test' for v in pod['volumes']),
    }
    for part, there in parts.items():
        if there != has_key:
            wrong.append(f'{app} {"does not have" if has_key else "has"} {part} of the load tests')

if not re.search(r'^unix_socket_dir =\s*$', named('ConfigMap', 'pgbouncer')['data']['pgbouncer.ini'], re.M):
    wrong.append('PgBouncer wants to write a socket, which it may not, and does not start')

for problem in wrong:
    print('FAILED: ' + problem)
if wrong:
    sys.exit(1)
print(f'ok: {", ".join(running)} get all settings of .env.example, and the network rules fit {len(workloads)} kinds of servers')
