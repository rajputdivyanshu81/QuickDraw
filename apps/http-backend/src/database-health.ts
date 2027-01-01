import type { Request, Response } from 'express';
import { prismaClient } from '@repo/db/client';

const TIMEOUT_MS = 3_000;
/** Everybody may ask, so the database is asked at most once in this time. */
const KEEP_MS = 10_000;

let query: Promise<boolean> | undefined;
let known: { up: boolean; at: number } | undefined;

/** One question at a time, however many people ask. One that hangs is waited for, and not sent again. */
function askDatabase(): Promise<boolean> {
    return query ??= Promise.resolve()
        .then(() => prismaClient.$queryRaw`SELECT 1`)
        .then(() => true, () => false)
        .finally(() => { query = undefined; });
}

async function isDatabaseUp(): Promise<boolean> {
    if (known && Date.now() - known.at < KEEP_MS) return known.up;
    let timer: NodeJS.Timeout | undefined;
    const tooLate = new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), TIMEOUT_MS); });
    const up = await Promise.race([askDatabase(), tooLate]);
    clearTimeout(timer);
    known = { up, at: Date.now() };
    return up;
}

/** For the status site. Not for Kubernetes: a restart of this server does not bring the database back. */
export async function databaseHealth(_req: Request, res: Response) {
    const up = await isDatabaseUp();
    res.set('Cache-Control', 'no-store').status(up ? 200 : 503).json({ status: up ? 'ok' : 'down' });
}
