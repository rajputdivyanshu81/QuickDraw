"""Do the experiments in infra/chaos hit what they should, only in our namespace, and end by themselves?

    chaos.py <folder from render.py, of staging>
"""
import pathlib
import sys

import yaml

folder, repo = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[3]
wrong = []


def items(path):
    return [d for d in yaml.safe_load_all(path.read_text(encoding='utf8')) if d]


servers = {d['metadata']['name']: d['spec']['template']['metadata']['labels'] for d in items(folder / 'quickdraw.yaml') if d['kind'] in ('Deployment', 'Rollout')}
network = yaml.safe_load((repo / 'infra/helm/quickdraw/values-staging.yaml').read_text(encoding='utf8'))['network']
where = {'redis-away': network['redisCidrs'], 'database-away': network['databaseCidrs'], 'database-slow': network['databaseCidrs']}


def fits(selector, labels):
    return all(labels.get(k) == v for k, v in selector.get('labelSelectors', {}).items()) \
        and all(e['operator'] == 'In' and labels.get(e['key']) in e['values'] for e in selector.get('expressionSelectors', []))


files = sorted((repo / 'infra/chaos').glob('*.yaml'))
for file in files:
    experiment, = items(file)
    spec, name = experiment['spec'], file.stem
    hit = [server for server, labels in servers.items() if fits(spec['selector'], labels)]
    print(f'{name}: {spec["action"]} {", ".join(hit)}')
    if not hit:
        wrong.append(f'{name} hits nobody')
    if experiment['metadata'] != {'name': name, 'namespace': 'quickdraw'} or spec['selector']['namespaces'] != ['quickdraw']:
        wrong.append(f'{name} is not only for the namespace quickdraw')
    if experiment['kind'] != 'PodChaos' and 'duration' not in spec:
        wrong.append(f'{name} never ends')
    if spec.get('externalTargets') != where.get(name):
        wrong.append(f'{name} is for {spec.get("externalTargets")}, and values-staging.yaml says {where.get(name)}')
    if 'HAS TO STAY TRUE' not in file.read_text(encoding='utf8'):
        wrong.append(f'{name} does not say what has to stay true')
# Argo CD would start them all at once
for app in items(folder / 'apps-later.yaml'):
    for source in app['spec'].get('sources', []):
        if source.get('path', '').startswith('infra/chaos'):
            wrong.append(f'{app["metadata"]["name"]} would start the experiments')

for problem in wrong:
    print('FAILED: ' + problem)
sys.exit(bool(wrong) or not files)
