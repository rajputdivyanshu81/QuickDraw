import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const $queryRaw = vi.hoisted(() => vi.fn());
vi.mock('@repo/db/client', () => ({ prismaClient: { $queryRaw } }));

let ask: () => Promise<{ status: number; body: unknown }>;
beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules(); // the answer is kept in the module
    $queryRaw.mockReset().mockResolvedValue([{ 1: 1 }]);
    const { databaseHealth } = await import('./database-health.ts');
    ask = async () => {
        const got = { status: 0, body: undefined as unknown };
        const res = { set: () => res, status: (n: number) => { got.status = n; return res; }, json: (b: unknown) => { got.body = b; } };
        await databaseHealth({} as never, res as never);
        return got;
    };
});
afterEach(() => { vi.useRealTimers(); });

const UP = { status: 200, body: { status: 'ok' } }, DOWN = { status: 503, body: { status: 'down' } };

it('says if the database answers, and nothing about the error', async () => {
    expect(await ask()).toEqual(UP);
    vi.advanceTimersByTime(10_000);
    $queryRaw.mockRejectedValue(new Error('password authentication failed for user "app"'));
    expect(await ask()).toEqual(DOWN);
    vi.advanceTimersByTime(10_000);
    $queryRaw.mockResolvedValue([]);
    expect(await ask()).toEqual(UP);
});

it('asks the database once for many people, and once in ten seconds', async () => {
    expect(await Promise.all(Array.from({ length: 50 }, ask))).toEqual(Array(50).fill(UP));
    vi.advanceTimersByTime(9_999);
    await ask();
    expect($queryRaw).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await ask();
    expect($queryRaw).toHaveBeenCalledTimes(2);
});

it('does not wait for a database that hangs, and does not pile up questions', async () => {
    let answer = (_: unknown) => {};
    $queryRaw.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    for (let i = 0; i < 3; i++) {
        const asked = ask();
        await vi.advanceTimersByTimeAsync(3_000);
        expect(await asked).toEqual(DOWN);
        vi.advanceTimersByTime(10_000);
    }
    expect($queryRaw).toHaveBeenCalledTimes(1);
    answer([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(await ask()).toEqual(UP);
});
