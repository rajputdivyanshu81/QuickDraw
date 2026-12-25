import type { PrismaClient } from '@prisma/client';

/** `name` is null when the login token has none, which is usual with Clerk. */
interface SyncedUser { id: string; email: string; name: string | null }
type LookUpName = (id: string) => Promise<{ fullName: string | null; username: string | null }>;

export const NO_NAME = 'User';

const FRESH_MS = 10 * 60_000;
/** A login does not wait longer than this for a name. */
const NAME_MS = 3_000;
const NAME_AGAIN_MS = 60_000;
const MAX_USERS = 10_000;
const synced = new Map<string, { details: string; at: number; done: Promise<string> }>();

/**
 * Copies a signed-in user from Clerk into our database. Each server process does this
 * once every 10 minutes per user, or when the details change, because every request needs it.
 * Gives back the name that others see.
 */
export async function syncUser(db: Pick<PrismaClient, 'user'>, { id, email, name }: SyncedUser, lookUpName?: LookUpName): Promise<string> {
    const details = JSON.stringify([email, name]);
    let entry = synced.get(id);
    if (!entry || entry.details !== details || Date.now() - entry.at > FRESH_MS) {
        if (synced.size >= MAX_USERS) synced.clear();
        const next = { details, at: Date.now(), done: Promise.resolve(NO_NAME) };
        next.done = (async () => {
            const known = name ?? await askName(id, lookUpName);
            // A newer login brought other details meanwhile, and those stay
            const newer = synced.get(id);
            if (name === null && newer && newer !== next) return newer.done;
            // Without an answer the name we already have stays, and we ask again soon
            if (known === undefined) next.at = Date.now() - FRESH_MS + NAME_AGAIN_MS;
            const row = await db.user.upsert({
                where: { id },
                update: { email, ...(known && { name: known }) },
                // The password is not used with Clerk
                create: { id, email, name: known || NO_NAME, password: '' }
            });
            return known || row?.name || NO_NAME;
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
