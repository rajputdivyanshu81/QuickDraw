"""Runs the real OpenTelemetry collector (Linux) with our rules, sends logs and traces with logins in them, and looks
for the logins in what comes out.

    collector.py <otelcol-k8s> <opentelemetry-collector.yaml from render.py>
"""
import json
import os
import pathlib
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

import yaml

program, rendered = sys.argv[1:]
config = next(yaml.safe_load(d['data']['relay']) for d in yaml.safe_load_all(open(rendered, encoding='utf8')) if d and d['kind'] == 'ConfigMap')
folder = pathlib.Path(tempfile.mkdtemp())
env = {**os.environ, **{n: '127.0.0.1' for n in ('MY_POD_IP', 'K8S_NODE_NAME', 'OTEL_K8S_NODE_NAME', 'OTEL_K8S_NAMESPACE', 'OTEL_K8S_NODE_IP', 'OTEL_K8S_POD_IP', 'OTEL_K8S_POD_NAME')}}


def write(name, content):
    (folder / name).write_text(yaml.safe_dump(content), encoding='utf8')
    return f'--config={folder / name}'


# 1. The whole file. A percentage of the memory cannot be found out everywhere, so a number stands in for it.
whole = {**config, 'processors': {**config['processors'], 'memory_limiter': {'check_interval': '5s', 'limit_mib': 200}}}
subprocess.run([program, 'validate', write('whole.yaml', whole)], env=env, check=True)

for name, pipeline in config['service']['pipelines'].items():
    assert 'transform/no-logins' in pipeline['processors'], f'the pipeline {name} does not remove logins'

# 2. Only the rules, between a door for us and the screen
with socket.socket() as s:
    s.bind(('127.0.0.1', 0))
    port = s.getsockname()[1]
pipeline = {'receivers': ['otlp'], 'processors': ['transform/no-logins'], 'exporters': ['debug']}
small = {
    'receivers': {'otlp': {'protocols': {'http': {'endpoint': f'127.0.0.1:{port}'}}}},
    'processors': {'transform/no-logins': config['processors']['transform/no-logins']},
    'exporters': {'debug': {'verbosity': 'detailed'}},
    'service': {'telemetry': {'metrics': {'level': 'none'}}, 'pipelines': {'logs': pipeline, 'traces': pipeline}},
}
output = folder / 'output'
collector = subprocess.Popen([program, write('small.yaml', small)], stdout=output.open('wb'), stderr=subprocess.STDOUT)


def send(what, content):
    request = urllib.request.Request(f'http://127.0.0.1:{port}/v1/{what}', json.dumps(content).encode(), {'content-type': 'application/json'})
    for _ in range(60):
        try:
            return urllib.request.urlopen(request, timeout=5).read()
        except OSError:
            if collector.poll() is not None:
                sys.exit('the collector stopped:\n' + output.read_text(encoding='utf8')[-2000:])
            time.sleep(0.5)
    sys.exit('the collector does not answer')


def text(key, value):
    return {'key': key, 'value': {'stringValue': value}}


try:
    send('logs', {'resourceLogs': [{'scopeLogs': [{'logRecords': [{'body': {'stringValue': body}} for body in (
        'GET /?token=SECRET1&x=1 Authorization: Bearer SECRET2.a.b log-is-kept',
        '{"url":"wss://h/?a=1&token=SECRET3","m":"json-is-kept"}',
        'key sk-SECRET4-aaaaaaaaaaaaaaaaaa gsk_SECRET5aaaaaaaaaaaaaaaaaaa AIzaSECRET6aaaaaaaaaaaaaaaaaaaaa key-is-kept',
    )]}]}]})
    send('traces', {'resourceSpans': [{'scopeSpans': [{'spans': [{
        'traceId': '5b8efff798038103d269b633813fc60c', 'spanId': 'eee19b7ec3c1b174', 'kind': 2, 'startTimeUnixNano': '1', 'endTimeUnixNano': '2',
        'name': 'GET /name-is-kept?token=SECRET7',
        'attributes': [
            text('url.full', 'wss://h/x?token=SECRET8'), text('url.query', 'token=SECRET9'), text('http.target', '/x?token=SECRET10'),
            text('http.request.header.authorization', 'Bearer SECRET11'), text('http.route', '/route-is-kept'),
        ],
        'events': [{'name': 'e', 'attributes': [text('m', 'at wss://h/?token=SECRET12 event-is-kept')]}],
    }]}]}]})
    time.sleep(2)
finally:
    collector.terminate()
    collector.wait(20)
seen = output.read_text(encoding='utf8')
for kept in ('log', 'json', 'key', 'name', 'route', 'event'):
    assert f'{kept}-is-kept' in seen, f'{kept} got lost, so this test proves nothing:\n{seen[-3000:]}'
assert 'SECRET' not in seen, 'a login came through:\n' + '\n'.join(line for line in seen.splitlines() if 'SECRET' in line)
print('ok: the collector takes the config, and no login or key comes out of it')
