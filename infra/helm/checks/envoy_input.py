"""Joins what the charts make into one file for egctl, which translates it like the real gateway does.

    envoy_input.py <certificate> <key> <rendered file>...

The secrets come from AWS later. Here they are a throwaway certificate that the caller made.
"""
import base64
import sys

import yaml

certificate, key = (open(path, encoding='utf8').read() for path in sys.argv[1:3])
GROUPS = ('gateway.networking.k8s.io/', 'gateway.envoyproxy.io/')

found = []
for path in sys.argv[3:]:
    for item in yaml.safe_load_all(open(path, encoding='utf8')):
        if not item:
            continue
        if item['apiVersion'].startswith(GROUPS) or item['kind'] == 'Service':
            # `helm template` leaves out the namespace, and routes find the gateway by it
            if item['kind'] != 'GatewayClass':
                item['metadata'].setdefault('namespace', 'quickdraw' if 'quickdraw' in path.replace('\\', '/').split('/')[-1] else 'envoy-gateway-system')
            if item['kind'] == 'Service':
                item['spec']['clusterIP'] = '10.0.0.1' # a cluster would give it one
            if item['kind'] == 'Gateway':
                # egctl forgets the labels of namespaces, so it cannot follow this rule. Kubernetes can.
                for listener in item['spec']['listeners']:
                    assert listener['allowedRoutes']['namespaces']['from'] == 'Selector', 'any namespace may add routes'
                    listener['allowedRoutes']['namespaces'] = {'from': 'All'}
            found.append(item)

names = {'quickdraw', 'envoy-gateway-system'}
found += [{'apiVersion': 'v1', 'kind': 'Namespace', 'metadata': {'name': n, 'labels': {'kubernetes.io/metadata.name': n}}} for n in sorted(names)]
for name, kind, data in (
    ('gateway-tls', 'kubernetes.io/tls', {'tls.crt': certificate, 'tls.key': key}),
    ('gateway-client-ca', 'Opaque', {'ca.crt': certificate}),
):
    found.append({'apiVersion': 'v1', 'kind': 'Secret', 'type': kind,
                  'data': {k: base64.b64encode(v.encode()).decode() for k, v in data.items()},
                  'metadata': {'name': name, 'namespace': 'envoy-gateway-system'}})
print(yaml.safe_dump_all(found, sort_keys=False))
