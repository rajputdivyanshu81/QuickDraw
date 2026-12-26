import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';

/** Loads the file again, as another copy of the server would. */
async function copy(url = ''): Promise<typeof import('./shared.js')> {
    vi.resetModules();
    process.env.REDIS_URL = url;
    return import('./shared.js');
}
/** The answer to one request: 200, or 429 when it was too many. */
async function ask(limiter: ReturnType<(typeof import('./shared.js'))['limitOf']>, who = 'u1'): Promise<number> {
    return new Promise((resolve, reject) => {
        const res = { setHeader() {}, headersSent: false, statusCode: 200, status(code: number) { resolve(code); return this; }, send() {}, json() {}, on() {} };
        void Promise.resolve(limiter({ who, headers: {}, app: { get: () => false } } as unknown as Request, res as unknown as Response, e => (e ? reject(e) : resolve(200)))).catch(reject);
    });
}
const options = { windowMs: 60_000, limit: 3, keyGenerator: (req: unknown) => (req as { who: string }).who };
const url = process.env.REDIS_TEST_URL;
const once = () => `test-${Date.now()}-${Math.random().toString(36).slice(2)}`;

afterAll(() => { delete process.env.REDIS_URL; });

it('without Redis, one copy counts for itself', async () => {
    const { limitOf, oneAtATime, remember } = await copy();
    const limiter = limitOf('a', options);
    expect([await ask(limiter), await ask(limiter), await ask(limiter), await ask(limiter)]).toEqual([200, 200, 200, 429]);
    expect(await ask(limiter, 'u2')).toBe(200);
    expect(await oneAtATime('x', 1000, async () => 5)).toBe(5);
    expect(await remember('x', ['a'])).toEqual(['a']);
});

it('when Redis cannot be reached, nobody waits and nobody is turned away', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { limitOf, oneAtATime } = await copy('redis://127.0.0.1:1');
    const limiter = limitOf('b', options), start = Date.now();
    expect([await ask(limiter), await ask(limiter), await ask(limiter), await ask(limiter)]).toEqual([200, 200, 200, 429]);
    expect(await oneAtATime('x', 1000, async () => 5)).toBe(5);
    expect(Date.now() - start).toBeLessThan(1000);
});

describe.skipIf(!url)('two copies with one Redis', () => {
    const ready = async () => {
        const [one, two] = [await copy(url), await copy(url)];
        // The first question opens the connection
        await Promise.all([one, two].map(c => vi.waitFor(async () => expect(await c.remember(once(), ['x', 'y', 'x'])).toHaveLength(2), { timeout: 3000 })));
        return [one, two] as const;
    };

    it('a person cannot get more by going to the other copy', async () => {
        const [one, two] = await ready(), name = once();
        const a = one.limitOf(name, options), b = two.limitOf(name, options);
        expect([await ask(a), await ask(b), await ask(a), await ask(b), await ask(a)]).toEqual([200, 200, 200, 429, 429]);
        expect(await ask(b, 'u2')).toBe(200);
    });

    it('the count starts again when the time is over', async () => {
        const [one] = await ready(), limiter = one.limitOf(once(), { ...options, windowMs: 300 });
        for (let i = 0; i < 4; i++) await ask(limiter);
        await new Promise(r => setTimeout(r, 350));
        expect(await ask(limiter)).toBe(200);
    });

    it('only one copy does the work, and another can when it is done or failed', async () => {
        const [one, two] = await ready(), name = once();
        let finish: (() => void) | undefined;
        const first = one.oneAtATime(name, 5000, () => new Promise<number>(r => { finish = () => r(1); }));
        await vi.waitFor(() => expect(finish).toBeDefined());
        expect(await two.oneAtATime(name, 5000, async () => 2)).toBeNull();
        finish!();
        expect(await first).toBe(1);
        await expect(two.oneAtATime(name, 5000, async () => { throw new Error('no'); })).rejects.toThrow('no');
        expect(await one.oneAtATime(name, 5000, async () => 3)).toBe(3);
    });

    it('both copies know the same words until they are forgotten', async () => {
        const [one, two] = await ready(), name = once();
        await one.remember(name, ['a']);
        expect((await two.remember(name, ['b'])).sort()).toEqual(['a', 'b']);
        await two.forget(name);
        expect(await one.remember(name, [])).toEqual([]);
    });
});
