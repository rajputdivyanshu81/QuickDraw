/** SERVER ONLY. The login of someone who deletes their account. It is kept by Clerk and not by us. */
import { createClerkClient } from '@clerk/backend';
import { HttpError } from './http.js';

const TIMEOUT_MS = 8_000;

let client: ReturnType<typeof createClerkClient> | undefined;
const clerk = () => client ??= createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

/** null when Clerk does not know this login (any more). */
async function ask<T>(work: Promise<T>, message: string): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            work,
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), TIMEOUT_MS); })
        ]);
    } catch (e) {
        if ((e as { status?: unknown } | null)?.status === 404) return null;
        console.error('Clerk did not do what a deletion needs:', e instanceof Error ? e.message : e);
        throw new HttpError(502, message);
    } finally {
        clearTimeout(timer);
    }
}

export interface Person {
    emails: string[];
    names: string[];
    /** Parts of the name. Only for a text that is about this person, because one word alone could be any word. */
    words?: string[];
}

/** The confirmed addresses in small letters, and the full name. Asked for every time, because the login is about to go. */
export async function personOf(userId: string): Promise<Person> {
    const user = await ask(clerk().users.getUser(userId), 'The login service did not answer, so nothing was deleted now. Try again in a moment.');
    return {
        emails: (user?.emailAddresses ?? [])
            .filter(({ verification }) => verification?.status === 'verified')
            .map(({ emailAddress }) => emailAddress.toLowerCase()),
        names: user?.firstName && user.lastName ? [`${user.firstName} ${user.lastName}`] : [],
        words: [user?.firstName, user?.lastName].filter(word => !!word) as string[]
    };
}

export async function deleteLogin(userId: string): Promise<void> {
    await ask(clerk().users.deleteUser(userId), 'Your data is deleted, but your login is not yet. Try again in a moment.');
}
