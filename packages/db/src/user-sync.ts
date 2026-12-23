import type { PrismaClient } from '@prisma/client';

interface SyncedUser { id: string; email: string; name: string }

const FRESH_MS = 10 * 60_000;
const MAX_USERS = 10_000;
const synced = new Map<string, { details: string; at: number; done: Promise<unknown> }>();

/**
 * Copies a signed-in user from Clerk into our database. Each server process does this
 * once every 10 minutes per user, or when the details change, because every request needs it.
 */
export async function syncUser(db: Pick<PrismaClient, 'user'>, { id, email, name }: SyncedUser): Promise<void> {
    const details = JSON.stringify([email, name]);
    let entry = synced.get(id);
    if (!entry || entry.details !== details || Date.now() - entry.at > FRESH_MS) {
        if (synced.size >= MAX_USERS) synced.clear();
        entry = {
            details,
            at: Date.now(),
            // The password is not used with Clerk
            done: Promise.resolve(db.user.upsert({ where: { id }, update: { email, name }, create: { id, email, name, password: '' } }))
        };
        synced.set(id, entry);
    }
    try {
        await entry.done; // requests that arrive together share one write
    } catch (e) {
        if (synced.get(id) === entry) synced.delete(id);
        throw e;
    }
}
