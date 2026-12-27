"""Finds what Kubernetes would accept and what would then not work with Linkerd. The most important one: the proxy has to
stop after the server beside it, or the last drawings do not reach the database.

    mesh.py <folder from render.py>
"""
import pathlib
import sys

import yaml

folder = pathlib.Path(sys.argv[1])
wrong = []


def items(name, *kinds):
    return [d for d in yaml.safe_load_all((folder / name).read_text(encoding='utf8')) if d and (not kinds or d['kind'] in kinds)]


def numbers(text):
    """'1-3,5' -> {1, 2, 3, 5}"""
    pairs = (part.partition('-') for part in text.split(',') if part)
    return {n for first, _, last in pairs for n in range(int(first), int(last or first) + 1)}


def expect(what, found, wanted):
    if found != wanted:
        wrong.append(f'{what}: {str(found)[:200]} and not {str(wanted)[:200]}')


control, certificates = items('linkerd-control-plane-later.yaml'), items('linkerd-certificates-later.yaml')
linkerd = yaml.safe_load(next(d['data']['values'] for d in control if d['kind'] == 'ConfigMap' and d['metadata']['name'] == 'linkerd-config'))
quickdraw = items('quickdraw-all.yaml')
services = {d['metadata']['name']: d for d in quickdraw if d['kind'] == 'Service'}
servers = {d['metadata']['name']: d['spec']['template'] for d in quickdraw if d['kind'] in ('Deployment', 'Rollout', 'Job')}
envoy = items('gateway-later.yaml', 'EnvoyProxy')[0]['spec']['provider']['kubernetes']['envoyDeployment']['pod']


def port(server):
    return services[server]['spec']['ports'][0]['port']


# ---- 1. The proxy starts before the server and stops after it ----
expect('proxy.nativeSidecar', linkerd['proxy']['nativeSidecar'], True)
expect('cniEnabled', linkerd['cniEnabled'], True)
# The servers get their proxy only in a cluster. The ones of Linkerd itself show how this version makes them. Not the one
# of linkerd-identity: it gets its certificate from the program beside it, so there the chart starts both together.
before = {d['metadata']['name']: d['spec']['template']['spec'].get('initContainers', []) for d in control if d['kind'] == 'Deployment'}
for name in ('linkerd-destination', 'linkerd-proxy-injector'):
    expect(f'the proxy of {name} starts first and runs until the end',
           [c.get('restartPolicy') for c in before[name] if c['name'] == 'linkerd-proxy'], ['Always'])
wave = {a['metadata']['name']: int(a['metadata']['annotations']['argocd.argoproj.io/sync-wave']) for a in items('apps-later.yaml', 'Application')}
for part in ('gateway', 'quickdraw'):
    if wave[part] <= wave['linkerd-control-plane']:
        wrong.append(f'{part} starts before Linkerd, so it gets no proxy')

# ---- 2. Who has one, and what goes through it ----
with_proxy = {name: s['metadata'].get('annotations', {}) for name, s in servers.items()}
with_proxy = {name: a for name, a in with_proxy.items() if a.get('linkerd.io/inject') == 'enabled'}
expect('with a proxy', sorted(with_proxy), ['http-backend', 'pgbouncer', 'worker', 'ws-backend'])
through = {**{name: {port('pgbouncer')} for name in with_proxy}, 'pgbouncer': set(), 'envoy': {port('http-backend'), port('ws-backend')}}
# Before a server starts, Linkerd calls this address and expects its own answer. When the port goes past the proxy, there
# is none, and the server never starts.
test = next(c for c in before['linkerd-destination'] if c['name'] == 'linkerd-network-validator')['args']
test = int(test[test.index('--connect-addr') + 1].rpartition(':')[2])
for name, notes in {**with_proxy, 'envoy': envoy['annotations']}.items():
    expect(f'{name}: linkerd.io/inject', notes['linkerd.io/inject'], 'enabled')
    expect(f'{name}: what goes out through the proxy', numbers('1-65535') - numbers(notes.get('config.linkerd.io/skip-outbound-ports', '')), through[name] | {test})
    if any('native-sidecar' in key for key in notes):
        wrong.append(f'{name} has its own setting for the order in which it stops')
for name, notes in with_proxy.items():
    metrics = {p['containerPort'] for c in servers[name]['spec']['containers'] for p in c.get('ports', []) if p['name'] == 'metrics'}
    expect(f'{name}: what comes in past the proxy', numbers(notes.get('config.linkerd.io/skip-inbound-ports', '')), metrics)
for name, notes in (('server', with_proxy['pgbouncer']), ('service', services['pgbouncer']['metadata']['annotations'])):
    expect(f'the {name} pgbouncer: not HTTP', notes.get('config.linkerd.io/opaque-ports'), str(port('pgbouncer')))
webhook = next(d for d in control if d['kind'] == 'MutatingWebhookConfiguration')['webhooks'][0]
expect('the namespaces that Linkerd looks at', [e['values'] for e in webhook['namespaceSelector']['matchExpressions']], [['quickdraw', 'envoy-gateway-system']])

# ---- 3. The network rules let the proxies through ----
asks = {p['port'] for d in control if d['kind'] == 'Service' for p in d['spec']['ports'] if p['port'] != 443}
for rule in quickdraw:
    name = rule['metadata']['name']
    if rule['kind'] != 'NetworkPolicy' or name not in with_proxy:
        continue
    out = {p['port'] for e in rule['spec']['egress'] if any(
        to.get('namespaceSelector') == {'matchLabels': {'kubernetes.io/metadata.name': 'linkerd'}} for to in e['to']) for p in e['ports']}
    expect(f'{name} reaches Linkerd at', out, asks)
    inbound = linkerd['proxy']['ports']['inbound']
    for e in rule['spec'].get('ingress', []):
        found = {p['port'] for p in e['ports']}
        if found != {'metrics'} and inbound not in found:
            wrong.append(f'{name} does not let in the other proxies')
    for e in rule['spec']['egress']:
        if any(set(to) == {'podSelector'} for to in e['to']) and inbound not in {p['port'] for p in e['ports']}:
            wrong.append(f'{name} does not get out to the proxy of another server')

# ---- 4. Every key comes from cert-manager and renews itself ----
made = {(d['metadata']['namespace'], d['spec']['secretName']): d for d in certificates if d['kind'] == 'Certificate'}
for (namespace, name), d in made.items():
    if not 0 < int(d['spec']['renewBefore'].removesuffix('h')) < int(d['spec']['duration'].removesuffix('h')):
        wrong.append(f'{name} does not renew itself')
for d in control:
    if d['kind'] == 'Secret' and d['type'] == 'kubernetes.io/tls':
        wrong.append(f'the chart makes the key {d["metadata"]["name"]} itself, a new one each time')
    if d['kind'] == 'Deployment':
        for volume in d['spec']['template']['spec']['volumes']:
            if 'secret' in volume and ('linkerd', volume['secret']['secretName']) not in made:
                wrong.append(f'nobody makes the secret {volume["secret"]["secretName"]}')
    source = d['metadata'].get('annotations', {}).get('cert-manager.io/inject-ca-from')
    if source and source not in {f'{c["metadata"]["namespace"]}/{c["metadata"]["name"]}' for c in made.values()}:
        wrong.append(f'{d["metadata"]["name"]} trusts {source}, which does not exist')
bundle = next(d for d in certificates if d['kind'] == 'Bundle')
expect('the root that everybody trusts', (bundle['metadata']['name'], bundle['spec']['target']['configMap']['key']), ('linkerd-identity-trust-roots', 'ca-bundle.crt'))
expect('where it comes from', ('cert-manager', bundle['spec']['sources'][0]['secret']['name']) in made, True)

for problem in wrong:
    print('FAILED: ' + problem)
if wrong:
    sys.exit(1)
print(f'{len(with_proxy)} servers and Envoy get a proxy, and it stops after them')
