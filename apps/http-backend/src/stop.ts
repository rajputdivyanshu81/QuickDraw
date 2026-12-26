import type { Server } from 'node:http';
import { prismaClient } from '@repo/db/client';
import { stopMonitoring } from '@repo/monitoring';

/** Our hosts wait 30 seconds before they end a process by force. */
const REQUESTS_MS = 15_000;
const DATABASE_MS = 3_000;

async function within(ms: number, work: Promise<unknown>): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([work.catch(() => {}), new Promise(done => { timer = setTimeout(done, ms); })]);
    clearTimeout(timer);
}

/** Takes no new connections, and lets running requests end. Those that take longer than the limit are cut off. */
export async function finishRequests(server: Server, limitMs = REQUESTS_MS): Promise<void> {
    const closed = new Promise<void>(done => server.close(() => done()));
    // A browser keeps its connection open after an answer, and the server is not closed before that ends too
    const idle = setInterval(() => server.closeIdleConnections(), 100);
    await within(limitMs, closed);
    clearInterval(idle);
    server.closeAllConnections();
    await closed;
}

let stopping: Promise<void> | undefined;
export function shutdown(server: Server, limitMs?: number): Promise<void> {
    return stopping ??= (async () => {
        await finishRequests(server, limitMs);
        await within(DATABASE_MS, prismaClient.$disconnect());
        await stopMonitoring();
    })();
}

export function stopOnSignal(server: Server): void {
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
        process.once(signal, () => void shutdown(server).finally(() => process.exit(0)));
    }
}
