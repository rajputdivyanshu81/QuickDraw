import { Agent, createServer, get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ $disconnect: vi.fn(async () => {}) }));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));

let server: Server;
/** Answers after the milliseconds in the address. */
async function start(): Promise<string> {
    server = createServer((req, res) => { setTimeout(() => res.end('done'), Number(req.url!.slice(1))); });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const agent = new Agent({ keepAlive: true });
const ask = (url: string) => new Promise<string>((resolve, reject) => {
    get(url, { agent }, res => { let text = ''; res.on('data', d => { text += d; }); res.on('end', () => resolve(text)); }).on('error', reject);
});
const pause = (ms: number) => new Promise(done => setTimeout(done, ms));

afterEach(() => { server.closeAllConnections(); server.close(); vi.restoreAllMocks(); vi.resetModules(); });

it('finishes what is running, takes nothing new, and then lets go of the database', async () => {
    const url = await start();
    await ask(`${url}/1`); // its connection stays open
    const { shutdown } = await import('./stop.js');
    const running = ask(`${url}/600`);
    await pause(100);
    const from = performance.now();
    const stopped = shutdown(server);
    await pause(100);
    await expect(fetch(`${url}/1`)).rejects.toThrow();
    expect(db.$disconnect).not.toHaveBeenCalled();
    await expect(running).resolves.toBe('done');
    await stopped;
    expect(db.$disconnect).toHaveBeenCalledOnce();
    expect(performance.now() - from).toBeLessThan(2_500);
});

it('cuts off what takes too long', async () => {
    const url = await start();
    const { finishRequests } = await import('./stop.js');
    const running = ask(`${url}/60000`).catch(() => 'cut off');
    await pause(100);
    await finishRequests(server, 300);
    await expect(running).resolves.toBe('cut off');
});

it('ends the process after SIGTERM', async () => {
    await start();
    const { stopOnSignal } = await import('./stop.js');
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    // The test runner may listen to it too, and must not hear this one
    const others = process.listeners('SIGTERM');
    others.forEach(l => process.off('SIGTERM', l));
    stopOnSignal(server);
    process.emit('SIGTERM', 'SIGTERM');
    others.forEach(l => process.on('SIGTERM', l));
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0), 5_000);
    expect(server.listening).toBe(false);
});
