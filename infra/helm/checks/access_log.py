"""Proves that the gateway never writes a login or an AI key into its log.

    access_log.py <output of egctl translate -o yaml>

The login of a WebSocket is in its address (?token=), and some requests hold AI keys in the body. This does not
look at our own YAML but at the finished settings for Envoy, at every place that writes a log. Only what is in
ALLOWED may be written, so something new has to be added here on purpose.
"""
import copy
import re
import sys

import yaml

ALLOWED = {
    '%START_TIME%', '%PROTOCOL%', '%DURATION%', '%BYTES_RECEIVED%', '%BYTES_SENT%',
    '%RESPONSE_CODE%', '%RESPONSE_CODE_DETAILS%', '%RESPONSE_FLAGS%',
    '%DOWNSTREAM_REMOTE_ADDRESS_WITHOUT_PORT%', '%UPSTREAM_HOST%', '%ROUTE_NAME%',
    '%REQ(:METHOD)%', '%REQ(:AUTHORITY)%', '%REQ(X-REQUEST-ID)%', '%REQ(CF-RAY)%',
    '%PATH(NQ)%',  # NQ = no query
}
FILE_LOG = 'type.googleapis.com/envoy.extensions.access_loggers.file.v3.FileAccessLog'


def loggers(node, where=''):
    """Every access log in the settings, and whatever records whole requests in another way."""
    if isinstance(node, dict):
        for key, value in node.items():
            place = f'{where}.{key}'
            if key in ('accessLog', 'access_log', 'accessLogs'):
                for log in value if isinstance(value, list) else [value]:
                    yield place, log
            elif key == 'tracing' and value:
                yield place, 'tracing'
            elif key == '@type' and re.search(r'\.(tap|file_system_buffer)\.', str(value)):
                yield place, value
            yield from loggers(value, place)
    elif isinstance(node, list):
        for i, value in enumerate(node):
            yield from loggers(value, f'{where}[{i}]')


def texts(node):
    if isinstance(node, dict):
        for value in node.values():
            yield from texts(value)
    elif isinstance(node, list):
        for value in node:
            yield from texts(value)
    else:
        yield str(node)


def problems(xds):
    found, good = [], 0
    for where, log in loggers(xds):
        if not isinstance(log, dict):
            found.append(f'{where}: {log} records whole requests')
            continue
        config = log.get('typedConfig') or {}
        if config.get('@type') != FILE_LOG:
            found.append(f'{where}: only a plain log is allowed, and this is {config.get("@type")}')
            continue
        if config.get('path') == '/dev/null':
            continue
        fields = (config.get('logFormat') or {}).get('jsonFormat')
        if not fields:
            found.append(f'{where}: no list of fields, so Envoy writes the whole address')
            continue
        bad = [t for t in texts(fields) if t not in ALLOWED]
        found += [f'{where}: {t} is not allowed' for t in bad]
        good += not bad
    if good < 2:
        found.append(f'expected the log of the listener and the log of the requests, found {good}')
    return found


def request_log(xds):
    """The log of the requests, for the tests below."""
    return next(log for where, log in loggers(xds) if 'filterChains' in where and isinstance(log, dict))


def self_test(xds):
    """A check that cannot fail proves nothing, so break the settings in every way we know."""
    def fields(x):
        return request_log(x)['typedConfig']['logFormat']['jsonFormat']

    breaks = {
        'path with the query': lambda x: fields(x).update(path='%PATH%'),
        'the format of Envoy': lambda x: fields(x).update(path='%REQ(X-ENVOY-ORIGINAL-PATH?:PATH)%'),
        'a query parameter': lambda x: fields(x).update(extra='%QUERY_PARAM(token)%'),
        'a header': lambda x: fields(x).update(extra='%REQ(AUTHORIZATION)%'),
        'hidden between others': lambda x: fields(x).update(extra='%PROTOCOL% %REQ(:PATH)%'),
        'one level deeper': lambda x: fields(x).update(extra={'more': ['%REQ(COOKIE)%']}),
        'no format': lambda x: request_log(x)['typedConfig'].pop('logFormat'),
        'another place to write to': lambda x: request_log(x)['typedConfig'].update({'@type': 'http_grpc'}),
        'tracing': lambda x: x.update(tracing={'provider': 'any'}),
        'no log found': lambda x: x.clear(),
    }
    for name, change in breaks.items():
        broken = copy.deepcopy(xds)
        change(broken)
        if not problems(broken):
            sys.exit(f'The check does not notice: {name}')
    print(f'ok: the check notices all {len(breaks)} ways to break it')


if __name__ == '__main__':
    config = yaml.safe_load(open(sys.argv[1], encoding='utf8'))
    xds = config.get('xds') if isinstance(config, dict) else None
    if not xds:
        sys.exit('No settings for Envoy in this file')
    found = problems(xds)
    if found:
        sys.exit('The gateway could write something private:\n  ' + '\n  '.join(found))
    print('ok: the log holds no query, no login and no body')
    self_test(xds)
