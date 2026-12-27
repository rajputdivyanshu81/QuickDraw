/** ONLY FOR TESTS. Stands in for Sentry and for the collector of the traces, and keeps everything it is sent. */
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';

export async function pretendReceivers() {
    const got: { url: string; headers: IncomingHttpHeaders; body: string }[] = [];
    const server = createServer((req, res) => {
        const parts: Buffer[] = [];
        req.on('data', part => parts.push(part));
        req.on('end', () => {
            const raw = Buffer.concat(parts);
            // The traces are in a binary form, but every text in it stands there as it is
            got.push({ url: req.url!, headers: req.headers, body: (req.headers['content-encoding'] === 'gzip' ? gunzipSync(raw) : raw).toString('utf8') });
            res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
        });
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    return {
        got,
        dsn: `http://public@127.0.0.1:${port}/1`,
        collector: `http://127.0.0.1:${port}`,
        reports: () => got.filter(g => g.url.startsWith('/api/1/envelope/')).map(g => JSON.parse(g.body.split('\n')[2]!)),
        spans: () => got.filter(g => g.url === '/v1/traces').map(g => g.body).join('\n'),
        everything: () => got.map(g => `${g.url}\n${JSON.stringify(g.headers)}\n${g.body}`).join('\n'),
        close: () => new Promise(done => { server.close(done); server.closeAllConnections(); })
    };
}

/** A port that nobody uses at the moment. */
export async function freePort(): Promise<number> {
    const server = createServer();
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    await new Promise(done => server.close(done));
    return port;
}
