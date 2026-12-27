"""Starts a real Envoy with the settings that the gateway would give it, and sends it a login and an AI key.

    envoy_run.py <envoy> <output of egctl translate -o yaml> <certificate> <key>

Linux only. Nothing leaves this machine: small servers here play the API and the drawing server.
"""
import base64
import hashlib
import json
import os
import socket
import socketserver
import ssl
import subprocess
import sys
import tempfile
import threading
import time

import yaml

envoy, settings, certificate, key = sys.argv[1:5]
API, WS, GATE, ADMIN = 13001, 18080, 10443, 19000
MESSAGE = 32 * 1024 * 1024
LOGIN, AI_KEY, HEADER = 'SECRET-LOGIN-TOKEN', 'SECRET-AI-KEY', 'SECRET-HEADER'
received, hosts = {}, {}


class Server(socketserver.StreamRequestHandler):
    """Counts the body of a request, and answers a WebSocket after a while, like the login does."""

    def handle(self):
        while line := self.rfile.readline():
            headers = {}
            while (h := self.rfile.readline().strip()):
                name, _, value = h.decode().partition(':')
                headers[name.lower()] = value.strip()
            path = line.split()[1].decode()
            if headers.get('upgrade') == 'websocket':
                time.sleep(2)
                accept = base64.b64encode(hashlib.sha1((headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest())
                self.wfile.write(b'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + b'\r\n\r\n')
                self.wfile.write(self.rfile.read(MESSAGE)) # all of it, and then back
                return
            size, left = 0, int(headers.get('content-length', 0))
            while left and (data := self.rfile.read1(min(left, 65536))):
                size, left = size + len(data), left - len(data)
            if path != '/health':
                received[path] = {'size': size, 'ip': headers.get('cf-connecting-ip')}
            self.wfile.write(b'HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok')


class Threads(socketserver.ThreadingTCPServer):
    allow_reuse_address = daemon_threads = True


def static_settings():
    """The same settings, but complete: a real Envoy asks the gateway for the parts that are written in here."""
    config = next(iter(yaml.safe_load(open(settings, encoding='utf8'))['xds'].values()))['configs']
    parts = {c['@type'].split('.')[-1]: c for c in config}
    listener = next(entry['activeState']['listener'] for entry in parts['ListenersConfigDump']['dynamicListeners']
                    if entry['activeState']['listener']['name'].endswith('/https'))
    routes = parts['RoutesConfigDump']['dynamicRouteConfigs'][0]['routeConfig']
    routes.pop('@type')
    for virtual_host in routes['virtualHosts']:
        hosts['api' if 'http-backend' in json.dumps(virtual_host['routes']) else 'ws'] = virtual_host['domains'][0]
    listener.pop('@type')
    for chain in listener['filterChains']:
        for item in chain['filters']:
            item['typedConfig'].pop('rds')
            item['typedConfig']['routeConfig'] = routes
        tls = chain['transportSocket']['typedConfig']['commonTlsContext']
        tls.pop('tlsCertificateSdsSecretConfigs')
        tls.pop('validationContextSdsSecretConfig')
        tls['tlsCertificates'] = [{'certificateChain': {'filename': certificate}, 'privateKey': {'filename': key}}]
        tls['validationContext'] = {'trustedCa': {'filename': certificate}}
    clusters = []
    for entry in parts['ClustersConfigDump']['dynamicActiveClusters']:
        cluster = entry['cluster']
        cluster.pop('@type')
        cluster.pop('edsClusterConfig')
        cluster['type'] = 'STATIC'
        port = API if 'http-backend' in cluster['name'] else WS
        cluster['loadAssignment'] = {'clusterName': cluster['name'], 'endpoints': [{'loadBalancingWeight': 1, 'lbEndpoints': [
            {'endpoint': {'address': {'socketAddress': {'address': '127.0.0.1', 'portValue': port}}}}]}]}
        clusters.append(cluster)
    return {'admin': {'address': {'socketAddress': {'address': '127.0.0.1', 'portValue': ADMIN}}},
            'staticResources': {'listeners': [listener], 'clusters': clusters}}


def connect(host, with_certificate=True):
    context = ssl.create_default_context(cafile=certificate)
    context.check_hostname = False
    if with_certificate:
        context.load_cert_chain(certificate, key)
    return context.wrap_socket(socket.create_connection(('127.0.0.1', GATE), timeout=30), server_hostname=host)


def ask(method, path, host, headers='', body=b'', ip='203.0.113.7'):
    with connect(host=host) as s:
        client = f'CF-Connecting-IP: {ip}\r\n' if ip else ''
        s.sendall(f'{method} {path} HTTP/1.1\r\nHost: {host}\r\n{client}{headers}Content-Length: {len(body)}\r\nConnection: close\r\n\r\n'.encode())
        s.sendall(body)
        answer = b''
        while data := s.recv(65536):
            answer += data
        return int(answer.split()[1])


def ask_often(times, host, ip):
    """Over one connection, because opening hundreds takes a minute."""
    answers = []
    with connect(host=host) as s, s.makefile('rb') as reader:
        for _ in range(times):
            s.sendall(f'GET /health HTTP/1.1\r\nHost: {host}\r\nCF-Connecting-IP: {ip}\r\n\r\n'.encode())
            answers.append(int(reader.readline().split()[1]))
            size = 0
            while line := reader.readline().strip():
                if line.lower().startswith(b'content-length:'):
                    size = int(line.split(b':')[1])
            reader.read(size)
    return answers


def check(what, ok):
    print(('ok: ' if ok else 'FAILED: ') + what, flush=True)
    if not ok:
        raise SystemExit(1)


for port in (API, WS):
    threading.Thread(target=Threads(('127.0.0.1', port), Server).serve_forever, daemon=True).start()
with tempfile.TemporaryDirectory() as folder:
    path, log_path = os.path.join(folder, 'envoy.json'), os.path.join(folder, 'log')
    json.dump(static_settings(), open(path, 'w'))
    API_HOST, WS_HOST = hosts['api'], hosts['ws']
    with open(log_path, 'wb') as log:
        process = subprocess.Popen([envoy, '-c', path, '--log-level', 'warn', '--use-dynamic-base-id', '--concurrency', '1'], stdout=log, stderr=log)
    try:
        for _ in range(100):
            try:
                if ask('GET', '/health', API_HOST) == 200:
                    break
            except OSError:
                pass
            if process.poll() is not None:
                break
            time.sleep(0.2)
        else:
            print(open(log_path).read()[-3000:])
        check('Envoy takes these settings', process.poll() is None)

        try:
            with connect(API_HOST, with_certificate=False) as s:
                s.sendall(f'GET /health HTTP/1.1\r\nHost: {API_HOST}\r\nCF-Connecting-IP: 203.0.113.7\r\n\r\n'.encode())
                let_in = bool(s.recv(100))
        except OSError:
            let_in = False
        check('without the certificate of Cloudflare nobody gets in', not let_in)
        check('without the address of the visitor neither', ask('GET', '/health', API_HOST, ip='') == 403)

        big = b'{"ai":{"key":"' + AI_KEY.encode() + b'"},"x":"' + b'x' * (49 * 1024 * 1024) + b'"}'
        status = ask('POST', f'/ai-chat?key={AI_KEY}', API_HOST, f'Authorization: Bearer {HEADER}\r\nCookie: a={HEADER}\r\n', big)
        check('49 MB get to the API', status == 200 and received[f'/ai-chat?key={AI_KEY}']['size'] == len(big))
        # Amazon SNS calls this from the internet, with JSON that it calls text
        status = ask('POST', '/email-events', API_HOST, 'Content-Type: text/plain; charset=UTF-8\r\n', b'x' * 300 * 1024, ip='15.206.0.1')
        check('a report of SES gets to the API', status == 200 and received['/email-events']['size'] == 300 * 1024)
        check('a board name with %2F stays as it is', ask('GET', '/room/a%2Fb', API_HOST) == 200 and '/room/a%2Fb' in received)
        check('other hosts find nothing', ask('GET', '/', 'evil.example.com') == 404)

        with connect(host=WS_HOST) as s:
            s.sendall(f'GET /?token={LOGIN} HTTP/1.1\r\nHost: {WS_HOST}\r\nCF-Connecting-IP: 2001:db8::1\r\nUpgrade: websocket\r\n'
                      'Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n'.encode())
            check('a WebSocket opens, also when the login takes a while', b' 101 ' in s.recv(4096).split(b'\r\n')[0] + b' ')
            back = 0
            s.sendall(b'm' * MESSAGE)
            while back < MESSAGE and (data := s.recv(65536)):
                back += len(data)
            check('32 MB go through it, there and back', back == MESSAGE)

        answers = ask_often(620, WS_HOST, '2001:db8::2')
        check('the rate limit counts IPv6 as well', answers.count(200) in range(600, 615) and 429 in answers)
        check('and each visitor alone', ask('GET', '/health', WS_HOST, ip='2001:db8::3') == 200)
        time.sleep(1.5)
    finally:
        process.terminate()
        process.wait(20)
    text = open(log_path).read()
    lines = [json.loads(line) for line in text.splitlines() if line.startswith('{')]
    check('the log holds no login, no key and no query', not any(word in text for word in ('SECRET', 'token=', 'key=', '?')))
    check('the requests are in the log', {'/', '/ai-chat', '/health'} <= {line.get('path') for line in lines})
    check('with the real address of the visitor', any(line.get('client_ip') == '2001:db8::1' for line in lines))
    print('one line of it: ' + json.dumps(next(line for line in lines if line.get('path') == '/')))
