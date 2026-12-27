import type { Prisma, PrismaClient } from '@prisma/client';

/** `name` is null when the login token has none, which is usual with Clerk. */
interface SyncedUser { id: string; email: string; name: string | null }
type LookUpName = (id: string) => Promise<{ fullName: string | null; username: string | null }>;

export const NO_NAME = 'User';

const FRESH_MS = 10 * 60_000;
/** A login does not wait longer than this for a name. */
const NAME_MS = 3_000;
const NAME_AGAIN_MS = 60_000;
const MAX_USERS = 10_000;
const synced = new Map<string, { details: string; at: number; known: Promise<string | null | undefined>; done: Promise<string> }>();

/**
 * In the unused password field of an account that was deleted. Its row stays, without a name and an
 * address, for the drawings on boards of others. It also stops a login token, which lives a little
 * longer than the login, from bringing the account back.
 */
export const DELETED_ACCOUNT = 'deleted-account';

export class AccountDeletedError extends Error {
    constructor() {
        super('This account was deleted');
    }
}

const errorCode = (e: unknown) => (e as { code?: unknown } | null)?.code;

async function save(db: Pick<PrismaClient, 'user'>, { id, email, name }: SyncedUser, attempt = 1): Promise<string> {
    try {
        const row = await db.user.upsert({
            where: { id, password: { not: DELETED_ACCOUNT } },
            update: { email, ...(name && { name }) },
            // The password is not used with Clerk
            create: { id, email, name: name || NO_NAME, password: '' }
        });
        return name || row?.name || NO_NAME;
    } catch (e) {
        if (errorCode(e) !== 'P2002') throw e;
        // The row is there: it belongs to a deleted account, or the other server made it at the same moment
        const row = await db.user.findUnique({ where: { id }, select: { password: true } });
        if (row?.password === DELETED_ACCOUNT) throw new AccountDeletedError();
        if (!row || attempt === 3) throw e;
        return save(db, { id, email, name }, attempt + 1);
    }
}

/**
 * Copies a signed-in user from Clerk into our database. Each server process does this
 * once every 10 minutes per user, or when the details change, because every request needs it.
 * Gives back the name that others see. `fresh` asks the database in any case, but not again for the name.
 * Throws AccountDeletedError for an account that was deleted.
 */
export async function syncUser(db: Pick<PrismaClient, 'user'>, { id, email, name }: SyncedUser, lookUpName?: LookUpName, fresh = false): Promise<string> {
    const details = JSON.stringify([email, name]);
    let entry = synced.get(id);
    const old = entry && entry.details === details && Date.now() - entry.at <= FRESH_MS ? entry : undefined;
    if (!entry || !old || fresh) {
        // The newest goes to the end, so the first is the oldest. Not all of them, or Clerk would be asked for everyone at once.
        synced.delete(id);
        if (synced.size >= MAX_USERS) synced.delete(synced.keys().next().value!);
        const known = old?.known ?? (name ? Promise.resolve(name) : askName(id, lookUpName));
        const next = { details, at: old?.at ?? Date.now(), known, done: Promise.resolve(NO_NAME) };
        next.done = (async () => {
            const found = await known;
            // A newer login brought other details meanwhile, and those stay
            const newer = synced.get(id);
            if (name === null && newer && newer.details !== details) return newer.done;
            // Without an answer the name we already have stays, and we ask again soon
            if (found === undefined && !old) next.at = Date.now() - FRESH_MS + NAME_AGAIN_MS;
            return save(db, { id, email, name: found ?? null });
        })();
        entry = next;
        synced.set(id, entry);
    }
    try {
        return await entry.done; // requests that arrive together share one write
    } catch (e) {
        if (synced.get(id) === entry) synced.delete(id);
        throw e;
    }
}

/** null: this person has no name. undefined: there was no answer. */
async function askName(id: string, lookUpName: LookUpName | undefined): Promise<string | null | undefined> {
    if (!lookUpName) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const { fullName, username } = await Promise.race([
            lookUpName(id),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), NAME_MS); })
        ]);
        return (fullName?.trim() || username?.trim() || '').slice(0, 100) || null;
    } catch (e) {
        console.warn('Could not look up the name of a user:', e instanceof Error ? e.message : e);
        return undefined;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * First in a transaction that saves something of this person. A deletion at the same moment waits until it is
 * saved, and then finds it. When the deletion was first, this throws AccountDeletedError.
 *
 * `oneAtATime` also makes two requests of the same person wait for each other. For a limit on how many they can have.
 */
export async function holdAccount(tx: Pick<Prisma.TransactionClient, '$queryRaw'>, id: string, oneAtATime = false): Promise<void> {
    const rows = oneAtATime
        ? await tx.$queryRaw<{ password: string }[]>`SELECT "password" FROM "User" WHERE "id" = ${id} FOR NO KEY UPDATE`
        : await tx.$queryRaw<{ password: string }[]>`SELECT "password" FROM "User" WHERE "id" = ${id} FOR SHARE`;
    if (rows?.[0]?.password === DELETED_ACCOUNT) throw new AccountDeletedError();
}

/** Call this when an account was deleted, so that this process asks the database about it again. */
export const forgetUser = (id: string) => { synced.delete(id); };
