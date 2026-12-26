import { expect, it, vi } from 'vitest';
import { AccountDeletedError, DELETED_ACCOUNT, forgetUser, syncUser } from './user-sync';

const db = () => ({ user: { upsert: vi.fn(async () => ({})) } }) as any;

it('writes once for requests that arrive together or soon after', async () => {
    const d = db(), user = { id: 'a', email: 'a@x', name: 'A' };
    await Promise.all([syncUser(d, user), syncUser(d, user)]);
    await syncUser(d, user);
    expect(d.user.upsert).toHaveBeenCalledTimes(1);
});

it('writes again when the details change', async () => {
    const d = db();
    await syncUser(d, { id: 'b', email: 'b@x', name: 'B' });
    await syncUser(d, { id: 'b', email: 'b@x', name: 'New' });
    expect(d.user.upsert).toHaveBeenCalledTimes(2);
});

it('tries again after a failure, and reports it', async () => {
    const d = db(), user = { id: 'c', email: 'c@x', name: 'C' };
    d.user.upsert.mockRejectedValueOnce(new Error('down'));
    await expect(syncUser(d, user)).rejects.toThrow('down');
    await syncUser(d, user);
    expect(d.user.upsert).toHaveBeenCalledTimes(2);
});

it('asks for the name when the login has none, once', async () => {
    const d = db(), ask = vi.fn(async () => ({ fullName: 'Ann Lee', username: null })), user = { id: 'd', email: 'd@x', name: null };
    expect(await Promise.all([syncUser(d, user, ask), syncUser(d, user, ask)])).toEqual(['Ann Lee', 'Ann Lee']);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(d.user.upsert.mock.calls[0][0]).toMatchObject({ update: { name: 'Ann Lee' }, create: { name: 'Ann Lee' } });
});

it('lets people in without an answer, keeps the name we have, and asks again after a minute', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const d = db(), ask = vi.fn(() => new Promise<never>(() => {})), user = { id: 'e', email: 'e@x', name: null };
    d.user.upsert.mockResolvedValue({ name: 'Known' });
    const first = syncUser(d, user, ask);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await first).toBe('Known');
    expect(d.user.upsert.mock.calls[0][0].update).toEqual({ email: 'e@x' });
    ask.mockResolvedValue({ fullName: null, username: 'eve' } as never);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await syncUser(d, user, ask)).toBe('eve');
    vi.useRealTimers();
});

it('a slow answer does not replace a newer name', async () => {
    let answer!: (user: { fullName: string; username: null }) => void;
    const d = db(), user = { id: 'g', email: 'g@x', name: null };
    const slow = syncUser(d, user, () => new Promise(done => { answer = done; }));
    await syncUser(d, { ...user, name: 'New' });
    answer({ fullName: 'Old', username: null });
    expect(await slow).toBe('New');
    expect(d.user.upsert).toHaveBeenCalledTimes(1);
});

it('has a word for people without any name', async () => {
    expect(await syncUser(db(), { id: 'f', email: 'f@x', name: null }, async () => ({ fullName: null, username: null }))).toBe('User');
});

it('asks the database again, but not for the name, when it has to be fresh', async () => {
    const d = db(), ask = vi.fn(async () => ({ fullName: 'Ann', username: null })), user = { id: 'k', email: 'k@x', name: null };
    await syncUser(d, user, ask);
    expect(await syncUser(d, user, ask, true)).toBe('Ann');
    expect(d.user.upsert).toHaveBeenCalledTimes(2);
    expect(ask).toHaveBeenCalledTimes(1);
});

/** A table with one row, where the upsert skips a deleted account like the database does. */
const table = (password: string | null) => {
    const row = { password };
    const upsert = vi.fn(async (_: unknown) => {
        if (row.password === DELETED_ACCOUNT) throw Object.assign(new Error('unique'), { code: 'P2002' });
        row.password = '';
    });
    return { row, user: { upsert, findUnique: vi.fn(async () => (row.password === null ? null : { password: row.password })) } } as any;
};

it('does not bring a deleted account back', async () => {
    const d = table(DELETED_ACCOUNT);
    await expect(syncUser(d, { id: 'p', email: 'd@x', name: 'D' })).rejects.toThrow(AccountDeletedError);
    expect(d.user.upsert.mock.calls[0][0].where).toEqual({ id: 'p', password: { not: DELETED_ACCOUNT } });
    expect(d.row.password).toBe(DELETED_ACCOUNT);
});

it('notices a deletion at once when it is asked for, or after forgetUser', async () => {
    const d = table(null), user = { id: 'q', email: 'e@x', name: 'E' };
    await syncUser(d, user);
    d.row.password = DELETED_ACCOUNT;
    await syncUser(d, user); // still remembered
    await expect(syncUser(d, user, undefined, true)).rejects.toThrow(AccountDeletedError);

    const other = table(null), next = { ...user, id: 'r' };
    await syncUser(other, next);
    other.row.password = DELETED_ACCOUNT;
    forgetUser('r');
    await expect(syncUser(other, next)).rejects.toThrow(AccountDeletedError);
});

it('tries again when the other server made the user at the same moment, but not forever', async () => {
    const d = table('');
    const taken = Object.assign(new Error('unique'), { code: 'P2002' });
    d.user.upsert.mockRejectedValueOnce(taken);
    await syncUser(d, { id: 's', email: 'g@x', name: 'G' });
    expect(d.user.upsert).toHaveBeenCalledTimes(2);

    d.user.upsert.mockClear().mockRejectedValue(taken); // the address belongs to someone else
    await expect(syncUser(d, { id: 't', email: 'g@x', name: 'H' })).rejects.toBe(taken);
    expect(d.user.upsert).toHaveBeenCalledTimes(3);
});

it('forgets only the oldest when there are too many', async () => {
    const upsert = vi.fn(async ({ create }: { create: { name: string } }) => ({ name: create.name }));
    const lookUpName = vi.fn(async () => ({ fullName: 'Someone', username: null }));
    const login = (id: string) => syncUser({ user: { upsert } } as never, { id, email: `${id}@example.com`, name: null }, lookUpName);
    for (let i = 0; i < 10_000; i++) await login(`many_${i}`);
    await login('one more');
    lookUpName.mockClear();
    await login('many_9999');
    await login('many_1');
    expect(lookUpName).not.toHaveBeenCalled();
    await login('many_0');
    expect(lookUpName).toHaveBeenCalledOnce();
});
