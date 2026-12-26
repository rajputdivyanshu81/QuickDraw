/**
 * Finds out which new id belongs to which old one, after `clerk migrate import`. It asks both instances of Clerk for
 * their users, only reads, and writes a file with nothing but ids. See docs/runbooks/clerk-production.md.
 *
 *   node packages/db/scripts/clerk-id-map.ts --out people.json
 */
import { existsSync, writeFileSync } from 'node:fs';
import { Stop, ask, options, start } from '#connect';
import { readPeople, type People } from '#move-user-ids';

export interface ClerkUser {
    id: string;
    external_id: string | null;
    email_addresses: { email_address: string; verification: { status: string } | null }[];
}
export interface Found extends People {
    byEmail: number;
    /** Old accounts whose addresses belong to more than one person. A human has to decide. */
    unclear: string[];
}

const PAGE = 500;

export async function usersOf(key: string, api = 'https://api.clerk.com'): Promise<ClerkUser[]> {
    const users = new Map<string, ClerkUser>();
    for (let offset = 0; ; offset += PAGE) {
        // The oldest first, so that someone who signs up meanwhile does not move the pages
        const answer = await fetch(`${api}/v1/users?limit=${PAGE}&offset=${offset}&order_by=%2Bcreated_at`, {
            headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000)
        }).catch(() => { throw new Stop('Clerk did not answer. Look at your internet connection and try again.'); });
        if (answer.status === 401) throw new Stop('Clerk does not know this key.');
        if (!answer.ok) throw new Stop(`Clerk answered with ${answer.status}. Wait a minute and try again.`);
        const page = await answer.json() as ClerkUser[];
        for (const user of page) users.set(user.id, user);
        if (page.length < PAGE) return [...users.values()];
    }
}

/** Only addresses that were confirmed. With any other, someone could get the boards of the person it belongs to. */
const addressesOf = (user: ClerkUser) =>
    user.email_addresses.filter(e => e.verification?.status === 'verified').map(e => e.email_address.toLowerCase());

export function match(development: ClerkUser[], production: ClerkUser[]): Found {
    const newOf = new Map<string, string>();
    const taken = new Set<string>();
    for (const { id, external_id } of production) {
        if (!external_id?.startsWith('user_')) continue;
        if (newOf.has(external_id)) throw new Stop(`Two people in production have the external_id ${external_id}. Look at them in the dashboard of Clerk.`);
        newOf.set(external_id, id);
        taken.add(id);
    }

    // Who signed up in production before the import was left out by it, and has no external_id
    const byAddress = new Map<string, string[]>();
    for (const user of production) {
        if (!taken.has(user.id)) for (const email of addressesOf(user)) byAddress.set(email, [...byAddress.get(email) ?? [], user.id]);
    }
    const wanted = new Map<string, Set<string>>();
    const wantedBy = new Map<string, number>();
    for (const user of development) {
        if (newOf.has(user.id)) continue;
        const ids = new Set(addressesOf(user).flatMap(email => byAddress.get(email) ?? []));
        if (ids.size) wanted.set(user.id, ids);
        for (const id of ids) wantedBy.set(id, (wantedBy.get(id) ?? 0) + 1);
    }
    let byEmail = 0;
    const unclear: string[] = [];
    for (const [old, ids] of wanted) {
        const [only] = ids;
        if (ids.size !== 1 || wantedBy.get(only!) !== 1) {
            unclear.push(old);
            continue;
        }
        newOf.set(old, only!);
        taken.add(only!);
        byEmail++;
    }
    return {
        people: [...newOf].map(([old, id]) => ({ old, new: id })),
        onlyOld: development.map(u => u.id).filter(id => !newOf.has(id)),
        onlyNew: production.map(u => u.id).filter(id => !taken.has(id)),
        byEmail, unclear
    };
}

await start(import.meta.url, async () => {
    const { values } = options({ out: { type: 'string' } });
    if (!values.out) throw new Stop('Say where the result goes: --out people.json');
    if (existsSync(values.out)) throw new Stop(`${values.out} is already there. Take another name, so that the old file is not lost.`);
    console.log('This reads the users of both instances and changes nothing. The keys are on the page "API keys" in the dashboard of Clerk.\nPaste them only here. You will not see them.');
    const test = (await ask('Secret key of the DEVELOPMENT instance (sk_test_...): ', true)).trim();
    if (!test.startsWith('sk_test_')) throw new Stop('That is not a key of a development instance. It starts with sk_test_');
    const live = (await ask('Secret key of the PRODUCTION instance (sk_live_...): ', true)).trim();
    if (!live.startsWith('sk_live_')) throw new Stop('That is not a key of a production instance. It starts with sk_live_');

    const { byEmail, unclear, ...file } = match(await usersOf(test), await usersOf(live));
    readPeople(JSON.stringify(file)); // the same checks as later
    writeFileSync(values.out, JSON.stringify(file, null, 2), { flag: 'wx' });
    console.log(`\nWritten to ${values.out}. It has ids and no names or addresses.`);
    console.log(`    ${file.people.length} people have a new id, ${byEmail} of them found by their confirmed address`);
    console.log(`    ${file.onlyOld.length} are only in development, and ${file.onlyNew.length} only in production`);
    if (unclear.length) console.log(`\nThese people have addresses of more than one person in production. Look at them in the dashboard of Clerk, then add the right pairs to "people" by hand and take these ids out of "onlyOld" and "onlyNew":\n    ${unclear.join('\n    ')}`);
});
