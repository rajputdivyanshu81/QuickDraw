import { createSign, generateKeyPairSync } from 'node:crypto';
import type { Request, Response } from 'express';
import { afterEach, expect, it, vi } from 'vitest';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

let deleted = false;
vi.mock('@repo/db/client', () => ({
    prismaClient: {
        user: {
            upsert: async () => { if (deleted) throw Object.assign(new Error('unique'), { code: 'P2002' }); },
            findUnique: async () => ({ password: 'deleted-account' })
        }
    }
}));
// The real check of Clerk, but with our own key instead of one from the internet
vi.mock('@clerk/backend', async load => {
    const { verifyToken } = await load<typeof import('@clerk/backend')>();
    const jwtKey = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    return { verifyToken: (token: string, options: object) => verifyToken(token, { ...options, jwtKey }) };
});

const { middleware, middlewareForDeletion } = await import('./middleware.ts');

/** A token of one minute that expired some seconds ago. */
function token(expiredFor: number, key = privateKey) {
    const exp = Math.floor(Date.now() / 1000) - expiredFor;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const text = `${part({ alg: 'RS256', typ: 'JWT', kid: 'test' })}.${part({ sub: 'user_1', iss: 'https://clerk.test', iat: exp - 60, nbf: exp - 70, exp })}`;
    return `${text}.${createSign('RSA-SHA256').update(text).sign(key, 'base64url')}`;
}

async function login(jwt: string, check = middleware) {
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_x');
    vi.spyOn(console, 'error').mockImplementation(() => { });
    const next = vi.fn();
    const status = vi.fn(() => ({ json: vi.fn() }));
    await check({ headers: { authorization: `Bearer ${jwt}` } } as Request, { status } as unknown as Response, next);
    return next.mock.calls.length ? 'in' : status.mock.calls[0];
}

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('takes a login that is valid, or expired while the server was waking up', async () => {
    expect(await login(token(-30))).toBe('in');
    expect(await login(token(90))).toBe('in');
});

it('refuses a login that expired three minutes ago, except in development', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(await login(token(180))).toEqual([403]);
    vi.stubEnv('NODE_ENV', undefined);
    expect(await login(token(180))).toEqual([403]);
    vi.stubEnv('NODE_ENV', 'development');
    expect(await login(token(180))).toBe('in');
    expect(await login(token(660))).toEqual([403]);
});

it('lets a deleted account only finish its deletion', async () => {
    const { forgetUser } = await import('@repo/db/user-sync');
    forgetUser('user_1');
    deleted = true;
    expect(await login(token(-30))).toEqual([410]);
    expect(await login(token(-30), middlewareForDeletion)).toBe('in');
    expect(await login('nonsense', middlewareForDeletion)).toEqual([403]);
    deleted = false;
});

it('refuses a login that someone else signed', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(await login(token(-30, other))).toEqual([403]);
});
