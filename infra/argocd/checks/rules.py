"""Collects every question that we ask Prometheus, as rules that promtool can check: the alerts, the checks of an
update, the autoscaler of the drawing server, and the dashboard.

    rules.py <folder from render.py>      writes rules.yaml into it
"""
import json
import pathlib
import re
import sys

import yaml

folder = pathlib.Path(sys.argv[1])


def items(name):
    return [d for d in yaml.safe_load_all((folder / name).read_text(encoding='utf8')) if d]


def group(name, questions):
    """A question that is no alert becomes a rule with a name, so that a test can ask for its answer."""
    return {'name': name, 'rules': [{'record': re.sub(r'\W', '_', f'{name}:{n}').replace('_', ':', 1), 'expr': q} for n, q in questions.items()]}


groups, updates, scaling, dashboard = [], {}, {}, {}
for d in items('monitoring-config.yaml') + items('linkerd-certificates-later.yaml'):
    if d['kind'] == 'PrometheusRule':
        groups += d['spec']['groups']
    if d['kind'] == 'ConfigMap' and 'quickdraw.json' in d['data']:
        for number, panel in enumerate(json.loads(d['data']['quickdraw.json'])['panels']):
            for i, target in enumerate(panel['targets']):
                dashboard[f'panel_{number}_{i}'] = target['expr']
for d in items('quickdraw.yaml'):
    if d['kind'] == 'AnalysisTemplate':
        for metric in d['spec']['metrics']:
            # Argo Rollouts puts the label of the new version here
            updates[f'{d["metadata"]["name"]}_{metric["name"]}'] = metric['provider']['prometheus']['query'].replace('{{args.version}}', 'new')
    if d['kind'] == 'ScaledObject':
        scaling[d['metadata']['name']] = d['spec']['triggers'][0]['metadata']['query']
assert groups and updates and scaling and dashboard
groups += [group('update', updates), group('scaling', scaling), group('dashboard', dashboard)]
(folder / 'rules.yaml').write_text(yaml.safe_dump({'groups': groups}, sort_keys=False, width=200), encoding='utf8')
print(f'{len(groups)} groups, {sum(len(g["rules"]) for g in groups)} questions to Prometheus')
