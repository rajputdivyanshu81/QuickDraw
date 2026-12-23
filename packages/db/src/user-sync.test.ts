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
