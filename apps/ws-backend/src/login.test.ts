import { createSign, generateKeyPairSync } from 'node:crypto';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import WebSocket from 'ws';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

vi.hoisted(() => {
    process.env.PORT = String(20000 + Math.floor(Math.random() * 20000));
    process.env.CLERK_SECRET_KEY = 'sk_test_x';
});
vi.mock('@repo/db/client', () => ({
    prismaClient: { user: { upsert: async () => ({}) }, room: { findUnique: async () => null } }
}));
// The real check of Clerk, but with our own key instead of one from the internet
vi.mock('@clerk/backend', async load => {
    const { verifyToken } = await load<typeof import('@clerk/backend')>();
    const jwtKey = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    return { verifyToken: (token: string, options: object) => verifyToken(token, { ...options, jwtKey }) };
});

const { wss } = await import('./index');

/** A token of one minute that expired some seconds ago. */
function token(expiredFor: number) {
    const exp = Math.floor(Date.now() / 1000) - expiredFor;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const text = `${part({ alg: 'RS256', typ: 'JWT', kid: 'test' })}.${part({ sub: 'user_1', iss: 'https://clerk.test', iat: exp - 60, nbf: exp - 70, exp })}`;
    return `${text}.${createSign('RSA-SHA256').update(text).sign(privateKey, 'base64url')}`;
}

/** Asks for a room that does not exist. Only someone who is logged in gets an answer. */
function login(jwt: string) {
    const ws = new WebSocket(`ws://localhost:${process.env.PORT}?token=${jwt}`);
    return new Promise<string>((done, fail) => {
        ws.on('open', () => ws.send(JSON.stringify({ type: 'join_room', roomId: 7 })));
        ws.on('message', data => { done(JSON.parse(data.toString()).type); ws.terminate(); });
        ws.on('unexpected-response', (_, res) => { done(String(res.statusCode)); ws.terminate(); });
        ws.on('error', fail);
    });
}

afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => { wss.close(); });

it('takes a login that is valid, or expired while the server was waking up', async () => {
    expect(await login(token(-30))).toBe('room_denied');
    expect(await login(token(90))).toBe('room_denied');
});

it('refuses a login that expired three minutes ago, except in development', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(await login(token(180))).toBe('401');
    vi.stubEnv('NODE_ENV', 'development');
    expect(await login(token(180))).toBe('room_denied');
    expect(await login(token(660))).toBe('401');
});
