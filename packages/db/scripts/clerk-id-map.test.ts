import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { match, usersOf, type ClerkUser } from '#clerk-id-map';
import { readPeople } from '#move-user-ids';

const id = (name: string) => `user_${name.padEnd(20, '0')}`;
const user = (name: string, emails: string[] = [], external: string | null = null, status = 'verified'): ClerkUser =>
    ({ id: id(name), external_id: external && id(external), email_addresses: emails.map(email_address => ({ email_address, verification: { status } })) });

it('finds people by the id that the import kept, and then by a confirmed address', () => {
    const found = match(
        [user('ann', ['ann@x.test']), user('bob', ['Bob@x.test', 'b2@x.test']), user('cat', ['cat@x.test'])],
        [user('newAnn', ['other@x.test'], 'ann'), user('newBob', ['bob@x.test']), user('zoe', ['zoe@x.test'])]
    );
    expect(found).toEqual({
        people: [{ old: id('ann'), new: id('newAnn') }, { old: id('bob'), new: id('newBob') }],
        onlyOld: [id('cat')], onlyNew: [id('zoe')], byEmail: 1, unclear: []
    });
    expect(() => readPeople(JSON.stringify(found))).not.toThrow();
});

it('does not trust an address that nobody confirmed, on either side', () => {
    const open = user('ann', ['ann@x.test'], null, 'unverified'), sure = user('newAnn', ['ann@x.test']);
    expect(match([open], [sure]).people).toEqual([]);
    expect(match([user('ann', ['ann@x.test'])], [{ ...open, id: id('newAnn') }]).people).toEqual([]);
});

it('leaves it to a human when an address leads to two people', () => {
    expect(match([user('ann', ['a@x.test', 'b@x.test'])], [user('one', ['a@x.test']), user('two', ['b@x.test'])]).unclear).toEqual([id('ann')]);
    const two = match([user('ann', ['a@x.test']), user('bob', ['b@x.test'])], [user('one', ['a@x.test', 'b@x.test'])]);
    expect(two.unclear).toEqual([id('ann'), id('bob')]);
    expect(two.people).toEqual([]);
    expect(() => match([], [user('one', [], 'ann'), user('two', [], 'ann')])).toThrow('Two people');
});

it('reads all pages of Clerk, and says when a key is wrong', async () => {
    const all = Array.from({ length: 1001 }, (_, i) => user(`n${i}x`));
    const server = createServer((req, res) => {
        if (req.headers.authorization !== 'Bearer sk_test_ok') return res.writeHead(401).end('{}');
        const offset = Number(new URL(req.url!, 'http://x').searchParams.get('offset'));
        res.end(JSON.stringify(all.slice(offset, offset + 500)));
    }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
        expect(await usersOf('sk_test_ok', api)).toHaveLength(1001);
        await expect(usersOf('sk_test_bad', api)).rejects.toThrow('does not know this key');
    } finally {
        server.close();
    }
});
