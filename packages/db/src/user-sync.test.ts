import { expect, it, vi } from 'vitest';
import { syncUser } from './user-sync';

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
