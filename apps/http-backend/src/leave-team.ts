/** SERVER ONLY. Takes someone out of a team, together with what the login service has to tell about it. */
import { prismaClient } from '@repo/db/client';
import { UnknownAddressError, leaveTeam, type Leaving, type Left } from '@repo/db/team-access';
import { HttpError } from './http.js';
import { usersWithEmails } from './verified-emails.js';

const MAX_TRIES = 4;

/**
 * The rounds of whoever leaves go to somebody else, and never to the candidate of a round. Whose address a candidate
 * has is asked outside the transaction, because the login service can be slow. When a new address was saved meanwhile,
 * it is asked about that one too.
 */
export async function takeOutOfTeam(teamId: number, userId: string, how: Omit<Leaving, 'usersByEmail'>): Promise<Left | null> {
    const usersByEmail = new Map<string, string[]>();
    for (let attempt = 1; ; attempt++) {
        try {
            return await prismaClient.$transaction(tx => leaveTeam(tx, teamId, userId, { ...how, usersByEmail }), { timeout: 20_000, maxWait: 10_000 });
        } catch (e) {
            if (!(e instanceof UnknownAddressError)) throw e;
            const found = attempt < MAX_TRIES ? await usersWithEmails(e.emails) : null;
            if (!found) throw new HttpError(502, 'The login service did not answer. Try again in a moment.');
            for (const [email, ids] of found) usersByEmail.set(email, ids);
        }
    }
}
