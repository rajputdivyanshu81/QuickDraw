"""Does what Argo CD would do, without a cluster: takes our applications, fetches each chart in its fixed version,
and fills in our values.

    render.py <environment> <new folder>

Then it checks that every project allows what its applications make. Argo CD would only say so during the update.
In the folder: one file for each application, quickdraw-all.yaml with the settings that are off today, schemas/ made from
the CRDs of exactly these versions, and each part once more that is there or looks different
- for 10,000 people (values-10000.yaml): <part>-10000.yaml
- with Linkerd, and in staging with Chaos Mesh: <part>-later.yaml
"""
import copy
import json
import os
import pathlib
import subprocess
import sys

import yaml

try:
    Loader = yaml.CSafeLoader  # the CRDs are large
except AttributeError:
    Loader = yaml.SafeLoader

# Prometheus has a list with a plain `=` in it, which PyYAML takes for something special
Loader.add_constructor('tag:yaml.org,2002:value', lambda loader, node: node.value)

environment, out = sys.argv[1], pathlib.Path(sys.argv[2])
repo = pathlib.Path(__file__).resolve().parents[3]
charts = pathlib.Path(os.environ.get('CHART_CACHE', out / 'charts'))
KUBERNETES = os.environ.get('KUBERNETES_VERSION', '1.36.0')
wrong = []


def helm(*args):
    done = subprocess.run(['helm', *map(str, args)], capture_output=True, encoding='utf8')
    if done.returncode:
        sys.exit(f'helm {" ".join(map(str, args[:3]))}: {done.stderr.strip()[-3000:]}')
    return done.stdout


def complaint(*args):
    """What helm says when it refuses, or nothing."""
    done = subprocess.run(['helm', *map(str, args)], capture_output=True, encoding='utf8')
    return done.stderr if done.returncode else ''


def documents(text):
    return [d for d in yaml.load_all(text, Loader=Loader) if d]


def chart_of(source):
    """The folder of a chart: in this repository, or fetched once."""
    if 'path' in source:
        return repo / source['path']
    folder = charts / f'{source["chart"]}-{source["targetRevision"]}'
    if not folder.exists():
        where = [source['chart'], '--repo', source['repoURL']] if source['repoURL'].startswith('https://') \
            else [f'oci://{source["repoURL"]}/{source["chart"]}']
        helm('pull', *where, '--version', source['targetRevision'], '--untar', '--untardir', folder)
    return folder / source['chart']


def render(app, *more, run=helm):
    sources = app['spec']['sources']
    source = next(s for s in sources if 'ref' not in s)
    options = source['helm']
    chart = chart_of(source)
    args = ['template', options['releaseName'], chart, '--namespace', app['spec']['destination']['namespace'],
            '--kube-version', KUBERNETES]
    if not options.get('skipCrds'):
        args.append('--include-crds')
    # Argo CD tells the charts what the cluster knows. These are ours.
    for api in ('monitoring.coreos.com/v1', 'monitoring.coreos.com/v1/ServiceMonitor', 'monitoring.coreos.com/v1/PodMonitor', 'policy/v1',
                *(['cert-manager.io/v1'] if 'cert-manager.io' in crds else [])):
        args += ['--api-versions', api]
    found = 0
    for name in options['valueFiles']:
        path = repo / name.removeprefix('$repo/') if name.startswith('$repo/') else chart / name
        if path.exists():
            found += 1
            args += ['--values', path]
    if not found and 'chart' in source:
        wrong.append(f'{app["metadata"]["name"]}: none of its value files exist')
    if 'valuesObject' in options:
        path = out / f'{options["releaseName"]}.values'
        path.write_text(yaml.safe_dump(options['valuesObject']), encoding='utf8')
        args += ['--values', path]
    return run(*args, *more)


def allowed(rules, item):
    group = item['apiVersion'].rpartition('/')[0]
    return any(r['group'] in ('*', group) and r['kind'] in ('*', item['kind']) for r in rules)


def check(app, items, projects, cluster_kinds):
    name = app['metadata']['name']
    project = projects[app['spec']['project']]['spec']
    for source in app['spec']['sources']:
        if source['repoURL'] not in project['sourceRepos']:
            wrong.append(f'{name}: the project does not allow {source["repoURL"]}')
    namespaces = {d['namespace'] for d in project['destinations']}
    seen = set()
    for item in items:
        what = (item['kind'], item['metadata']['name'], item['metadata'].get('namespace'))
        if what in seen:
            wrong.append(f'{name}: {what} is there twice')
        seen.add(what)
        if item['kind'] in cluster_kinds:
            if not allowed(project.get('clusterResourceWhitelist', []), item):
                wrong.append(f'{name}: the project does not allow {item["kind"]} ({item["apiVersion"]})')
        else:
            namespace = item['metadata'].get('namespace') or app['spec']['destination']['namespace']
            if namespace not in namespaces:
                wrong.append(f'{name}: the project does not allow the namespace {namespace}')
            if 'namespaceResourceWhitelist' in project and not allowed(project['namespaceResourceWhitelist'], item):
                wrong.append(f'{name}: the project does not allow {item["kind"]} ({item["apiVersion"]})')


def strict(schema):
    """A schema for kubeconform. A field that does not exist is an error, like a typing mistake."""
    if isinstance(schema, list):
        return [strict(s) for s in schema]
    if not isinstance(schema, dict):
        return schema
    # The names below `properties` are fields and not rules: one of them can itself be called "properties"
    schema = {k: v if k in ('default', 'enum') else {name: strict(field) for name, field in v.items()} if k == 'properties' else strict(v)
              for k, v in schema.items()}
    if schema.get('x-kubernetes-int-or-string'):
        schema.pop('type', None)
        schema['oneOf'] = [{'type': 'string'}, {'type': 'integer'}]
    if isinstance(schema.get('properties'), dict) and 'additionalProperties' not in schema and not schema.get('x-kubernetes-preserve-unknown-fields'):
        schema['additionalProperties'] = False
    return schema


def write_schemas(crd):
    for version in crd['spec']['versions']:
        schema = strict(copy.deepcopy(version['schema']['openAPIV3Schema']))
        schema.setdefault('properties', {}).update(apiVersion={'type': 'string'}, kind={'type': 'string'}, metadata={'type': 'object'})
        path = out / 'schemas' / crd['spec']['group'] / f'{crd["spec"]["names"]["kind"].lower()}_{version["name"]}.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(schema), encoding='utf8')


out.mkdir(parents=True)
root = documents((repo / f'infra/argocd/bootstrap/root-{environment}.yaml').read_text(encoding='utf8'))[0]['spec']
mine = {'ACCOUNT_ID': '000000000000', 'DATABASE_HOST': 'quickdraw.example.ap-south-1.rds.amazonaws.com'}
args = []
for name in root['source']['helm']['valueFiles']:
    args += ['--values', repo / root['source']['path'] / name]
for p in root['source']['helm']['parameters']:
    args += ['--set-string', f'{p["name"]}={mine[p["value"]]}']
as_root = ['template', 'root', repo / root['source']['path'], '--namespace', root['destination']['namespace'], *args]


def root_objects(name, *more):
    own = documents(helm(*as_root, *more))
    (out / f'{name}.yaml').write_text(yaml.safe_dump_all(own), encoding='utf8')
    apps = sorted((a for a in own if a['kind'] == 'Application'), key=lambda a: int(a['metadata']['annotations']['argocd.argoproj.io/sync-wave']))
    return apps, {p['metadata']['name']: p for p in own if p['kind'] == 'AppProject'}


apps, projects = root_objects('apps')

# Kinds that belong to no namespace
cluster_kinds = {'Namespace', 'ClusterRole', 'ClusterRoleBinding', 'CustomResourceDefinition', 'PriorityClass', 'StorageClass', 'APIService',
                 'IngressClass', 'MutatingWebhookConfiguration', 'ValidatingWebhookConfiguration', 'ValidatingAdmissionPolicy',
                 'ValidatingAdmissionPolicyBinding', 'MutatingAdmissionPolicy', 'MutatingAdmissionPolicyBinding', 'PersistentVolume', 'CSIDriver'}
crds = set()  # the groups that somebody brings
made = []


def fill_in(app, projects, suffix=''):
    name = app['metadata']['name'] + suffix
    text = render(app)
    (out / f'{name}.yaml').write_text(text, encoding='utf8')
    items = documents(text)
    for item in items:
        if item['kind'] == 'CustomResourceDefinition':
            write_schemas(item)
            crds.add(item['spec']['group'])
            if item['spec']['scope'] == 'Cluster':
                cluster_kinds.add(item['spec']['names']['kind'])
    made.append((app, items, projects))
    print(f'{app["metadata"]["annotations"]["argocd.argoproj.io/sync-wave"]:>3} {name}: {len(items)} objects', flush=True)


for app in apps:
    fill_in(app, projects)
today = {a['metadata']['name']: a for a in apps}
later = ['--set', 'linkerd=true', *(['--set', 'chaosMesh=true'] if environment == 'staging' else [])]
for suffix, more in (('-10000', ['--values', repo / root['source']['path'] / 'values-10000.yaml']), ('-later', later)):
    changed, its_projects = root_objects('apps' + suffix, *more)
    for app in changed:
        if app != today.get(app['metadata']['name']):
            fill_in(app, its_projects, suffix)
if environment != 'staging' and 'only for staging' not in complaint(*as_root, '--set', 'chaosMesh=true'):
    wrong.append('Chaos Mesh can be turned on outside of staging')
# Our own chart once more with everything turned on, so that a part that is off today works on the day when we need it
app = next(a for a in apps if a['metadata']['name'] == 'quickdraw')
chart = yaml.safe_load((chart_of(app['spec']['sources'][0]) / 'values.yaml').read_text(encoding='utf8'))
path = out / 'quickdraw-all.values'
load_test = {'environment': 'staging', 'database': {'name': 'load_check'}, 'loadTest': {'publicKey': '{"kty":"RSA","n":"made-up","e":"AQAB"}'}}
path.write_text(yaml.safe_dump({
    'config': {server: {name: value or 'turned-on' for name, value in settings.items()} for server, settings in chart['config'].items()},
    'aiInterviewerAgent': {'enabled': True}, 'worker': {'enabled': True}, 'linkerd': {'enabled': True},
    'network': {'rabbitmqCidrs': ['10.0.0.0/24'], 'kafkaCidrs': ['10.0.0.0/24']},
    **(load_test if environment == 'staging' else {}),
    'database': {**(load_test['database'] if environment == 'staging' else {}), 'copyHost': 'copy.example.com'},
}), encoding='utf8')
text = render(app, '--values', path)
(out / 'quickdraw-all.yaml').write_text(text, encoding='utf8')
made.append((app, documents(text), projects))
print(f'  - quickdraw-all: {len(made[-1][1])} objects', flush=True)

# With the key of the load tests somebody can log in as anybody, so the chart has to refuse it everywhere else
path = out / 'refused.values'
for where, change, reason in (
    ('in production', {'environment': 'production'}, 'only for staging'),
    ('beside a real database', {'database': {'name': 'quickdraw'}}, 'start with load'),
    ('when it is the private one', {'loadTest': {'publicKey': '{"kty":"RSA","n":"made-up","e":"AQAB","d":"made-up"}'}}, 'public-key.json'),
):
    path.write_text(yaml.safe_dump({**load_test, **change}), encoding='utf8')
    if reason not in render(app, '--values', path, run=complaint):
        wrong.append(f'quickdraw takes the key of the load tests {where}')

for app, items, its_projects in made:
    check(app, items, its_projects, cluster_kinds)
for problem in sorted(set(wrong)):
    print('FAILED: ' + problem)
sys.exit(bool(wrong))
