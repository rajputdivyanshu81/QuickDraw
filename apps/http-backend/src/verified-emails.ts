/** SERVER ONLY. Asks Clerk which email addresses really belong to someone. */
import { createClerkClient } from '@clerk/backend';

const FRESH_MS = 10 * 60_000;
const TIMEOUT_MS = 4_000;
const MAX_USERS = 10_000;
const known = new Map<string, { at: number; emails: string[] }>();

let clerk: ReturnType<typeof createClerkClient> | undefined;

/**
 * In small letters, the main one first. Our own copy of the address is not enough: a login token may not have
 * one, and nothing says it was confirmed. null when Clerk did not answer.
 */
export async function verifiedEmails(userId: string): Promise<string[] | null> {
    const saved = known.get(userId);
    if (saved && Date.now() - saved.at < FRESH_MS) return saved.emails;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        clerk ??= createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
        const user = await Promise.race([
            clerk.users.getUser(userId),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), TIMEOUT_MS); })
        ]);
        const emails = [...user.emailAddresses]
            .sort((a, b) => Number(b.id === user.primaryEmailAddressId) - Number(a.id === user.primaryEmailAddressId))
            .filter(({ verification }) => verification?.status === 'verified')
            .map(({ emailAddress }) => emailAddress.toLowerCase());
        if (known.size >= MAX_USERS) known.clear();
        known.set(userId, { at: Date.now(), emails });
        return emails;
    } catch (e) {
        console.error('Could not look up the email addresses of a user:', e instanceof Error ? e.message : e);
        return null;
    } finally {
        clearTimeout(timer);
    }
}
