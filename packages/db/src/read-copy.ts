import { PrismaClient } from '@prisma/client';
import { prismaClient } from '@repo/db/client';

/**
 * What may be read from the copy: drawings, and nothing that says who may see or do something. So getRoomAccess and the
 * other checks do not compile with it. Never add a table that one of them reads, see docs/decisions/047.
 */
export type ReadCopy = Pick<PrismaClient, 'chat' | '$queryRaw'>;

/** The copy is usually milliseconds behind. Waiting longer than this is slower than asking the main database. */
const CATCH_UP_MS = 1_500;
const LOOK_AGAIN_MS = 50;
const READ_MS = 20_000;
/** After a failure, so that not every request waits for a copy that is away. */
const REST_MS = 30_000;

let copy: PrismaClient | undefined;
let restUntil = 0;

/** Not when this file is loaded: the servers read their .env file later. */
function openCopy(): PrismaClient | undefined {
    const datasourceUrl = process.env.DATABASE_READ_URL;
    return datasourceUrl ? copy ??= new PrismaClient({ datasourceUrl }) : undefined;
}

async function within<T>(ms: number, work: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, refuse) => { timer = setTimeout(() => refuse(new Error('no answer in time')), ms); });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * Returns when the copy has everything that was saved until now. Positions in the log are compared and not times: a copy
 * of a quiet database looks minutes behind and misses nothing.
 */
async function catchUp(from: ReadCopy): Promise<void> {
    const until = Date.now() + CATCH_UP_MS;
    const [main] = await prismaClient.$queryRaw<{ at: string }[]>`SELECT pg_current_wal_lsn()::text AS "at"`;
    while (Date.now() < until) {
        // Not true either when this is no copy at all, or no longer one
        const [row] = await from.$queryRaw<{ isThere: boolean | null }[]>`
            SELECT pg_is_in_recovery() AND pg_last_wal_replay_lsn() >= ${main!.at}::text::pg_lsn AS "isThere"`;
        if (row?.isThere) return;
        await new Promise(resolve => setTimeout(resolve, LOOK_AGAIN_MS));
    }
    throw new Error('too far behind');
}

/**
 * For heavy reads that decide nothing. `read` gets the read-only copy at DATABASE_READ_URL, once that has everything
 * that was saved before this call. Without the setting, or when the copy fails, `read` runs on the main database, so it
 * can run twice and must only read.
 */
export async function fromCopy<T>(read: (db: ReadCopy) => Promise<T>): Promise<T> {
    const from = Date.now() < restUntil ? undefined : openCopy();
    if (from) {
        try {
            await within(CATCH_UP_MS, catchUp(from));
            return await within(READ_MS, read(from));
        } catch (e) {
            restUntil = Date.now() + REST_MS;
            // A code when there is one: the message of Prisma repeats what was asked
            const { code, errorCode, message } = e as { code?: string; errorCode?: string; message?: string };
            console.warn('The copy of the database is left alone for 30 seconds:', code ?? errorCode ?? message);
        }
    }
    return read(prismaClient);
}
