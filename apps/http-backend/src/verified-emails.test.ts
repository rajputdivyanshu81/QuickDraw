import { beforeEach, expect, it, vi } from 'vitest';

const getUserList = vi.hoisted(() => vi.fn());
vi.mock('@clerk/backend', () => ({ createClerkClient: () => ({ users: { getUserList } }) }));
import { usersWithEmail, usersWithEmails } from './verified-emails.js';

const user = (id: string, emailAddress: string, status = 'verified') => ({ id, emailAddresses: [{ emailAddress, verification: { status } }] });
beforeEach(() => { getUserList.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });

it('asks about many addresses in parts, and counts only confirmed ones', async () => {
    const emails = Array.from({ length: 120 }, (_, i) => `u${i}@x.test`);
    getUserList.mockImplementation(async ({ emailAddress }) => ({
        data: emailAddress.includes('u0@x.test') ? [user('a', 'U0@x.test'), user('b', 'u0@x.test'), user('c', 'u1@x.test', 'unverified'), user('d', 'else@x.test')] : []
    }));
    const found = (await usersWithEmails(emails))!;
    expect(getUserList.mock.calls.map(([q]) => q.emailAddress.length)).toEqual([50, 50, 20]);
    expect(found.size).toBe(120);
    expect([found.get('u0@x.test'), found.get('u1@x.test')]).toEqual([['a', 'b'], []]);
});

it('says so when it does not know everyone', async () => {
    getUserList.mockRejectedValueOnce(new Error('down'));
    expect(await usersWithEmail('a@x.test')).toBeNull();
    getUserList.mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => user(`u${i}`, 'a@x.test')) });
    expect(await usersWithEmail('a@x.test')).toBeNull();
    getUserList.mockResolvedValueOnce({ data: [] });
    expect(await usersWithEmail('a@x.test')).toEqual([]);
});
