/** SERVER ONLY. Asks Clerk which email addresses really belong to someone. */
import { createClerkClient } from '@clerk/backend';

const FRESH_MS = 10 * 60_000;
const TIMEOUT_MS = 4_000;
const MAX_USERS = 10_000;
/** Clerk takes 100 addresses and gives 500 people at most. Fewer addresses keep the request short. */
const EMAILS_AT_ONCE = 50;
const MAX_FOUND = 500;
const known = new Map<string, { at: number; emails: string[] }>();

let client: ReturnType<typeof createClerkClient> | undefined;
const clerk = () => client ??= createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

/** null when Clerk did not answer. */
async function ask<T>(work: () => Promise<T>): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            work(),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), TIMEOUT_MS); })
        ]);
    } catch (e) {
        console.error('Could not look up the email addresses of a user:', e instanceof Error ? e.message : e);
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * In small letters, the main one first. Our own copy of the address is not enough: a login token may not have
 * one, and nothing says it was confirmed. null when Clerk did not answer.
 */
export async function verifiedEmails(userId: string): Promise<string[] | null> {
    const saved = known.get(userId);
    if (saved && Date.now() - saved.at < FRESH_MS) return saved.emails;
    const user = await ask(() => clerk().users.getUser(userId));
    if (!user) return null;
    const emails = [...user.emailAddresses]
        .sort((a, b) => Number(b.id === user.primaryEmailAddressId) - Number(a.id === user.primaryEmailAddressId))
        .filter(({ verification }) => verification?.status === 'verified')
        .map(({ emailAddress }) => emailAddress.toLowerCase());
    // As in user-sync.ts: only the oldest
    known.delete(userId);
    if (known.size >= MAX_USERS) known.delete(known.keys().next().value!);
    known.set(userId, { at: Date.now(), emails });
    return emails;
}

/**
 * Who has confirmed each of these addresses, given in small letters. An address of nobody has an empty list. null
 * when Clerk did not answer, or not with everyone.
 */
export async function usersWithEmails(emails: string[]): Promise<Map<string, string[]> | null> {
    const users = new Map<string, string[]>(emails.map(email => [email, []]));
    for (let i = 0; i < emails.length; i += EMAILS_AT_ONCE) {
        const found = await ask(() => clerk().users.getUserList({ emailAddress: emails.slice(i, i + EMAILS_AT_ONCE), limit: MAX_FOUND }));
        if (!found || found.data.length >= MAX_FOUND) return null;
        for (const { id, emailAddresses } of found.data) {
            for (const { emailAddress, verification } of emailAddresses) {
                if (verification?.status === 'verified') users.get(emailAddress.toLowerCase())?.push(id);
            }
        }
    }
    return users;
}

/** Who has confirmed this address. null when Clerk did not answer. */
export const usersWithEmail = async (email: string): Promise<string[] | null> => (await usersWithEmails([email]))?.get(email) ?? null;
