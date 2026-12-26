import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { COOKIE, tokenOf } from '../pretend-clerk/person.mjs';
import { ROOT } from '../stack/paths.mjs';
import { startCopy, type Running } from '../stack/servers';
import { addresses } from './people';

test('the pretended login is only in this folder', () => {
    const words = [COOKIE, 'E2E_', 'pretend-clerk'].flatMap(word => ['-e', word]);
    // Also new files that git does not know yet. 1 means that nothing was found.
    const { status, stdout } = spawnSync('git', ['grep', '--untracked', '-lF', ...words, '--', 'apps', 'packages', ':!apps/e2e'], { cwd: ROOT, encoding: 'utf8' });
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
});

test('servers without the pretended login refuse its tokens', async () => {
    // The real library of Clerk checks here, with a key that this test made
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const kid = 'key-of-the-test', now = Math.floor(Date.now() / 1000), id = `user_${randomBytes(6).toString('hex')}`;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const claims = part({ sub: id, iss: 'https://clerk.example.invalid', sid: 'sess_1', iat: now - 5, nbf: now - 5, exp: now + 300 });
    const signed = (header: object, payload = claims) => `${part(header)}.${payload}.${sign('RSA-SHA256', Buffer.from(`${part(header)}.${payload}`), privateKey).toString('base64url')}`;
    const good = signed({ alg: 'RS256', typ: 'JWT', kid });

    const pretended = tokenOf('e2e_ann_1');
    const [, person] = pretended.split('.'), [, , signature] = good.split('.');
    const refused = {
        'the token of the tests': pretended,
        // Somebody who knows how real tokens look
        'the same with a real beginning': `${part({ alg: 'RS256', typ: 'JWT', kid })}.${person}.pretend`,
        'the same with the signature of another token': `${part({ alg: 'RS256', typ: 'JWT', kid })}.${person}.${signature}`
    };

    const options = { login: 'stack/real-clerk.mjs', env: { E2E_CLERK_KEY: JSON.stringify({ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' }) } };
    const running: Running[] = [];
    try {
        const http = await startCopy('http-backend', 'http-backend-real-login', addresses(), options);
        running.push(http);
        const ws = await startCopy('ws-backend', 'ws-backend-real-login', addresses(), options);
        running.push(ws);

        const ask = async (token: string) => (await fetch(`${http.url}/teams`, { headers: { authorization: `Bearer ${token}` } })).status;
        const connect = (token: string) => new Promise<string>(resolve => {
            const socket = new WebSocket(`${ws.url.replace('http', 'ws')}?token=${token}`);
            socket.onopen = () => { socket.close(); resolve('open'); };
            socket.onerror = () => resolve('refused');
        });

        // Without this, a server that refuses everything would pass too
        expect(await ask(good), 'a token with a real signature').toBe(200);
        expect(await connect(good), 'a token with a real signature').toBe('open');
        for (const [what, token] of Object.entries(refused)) {
            expect(await ask(token), what).toBe(403);
            expect(await connect(token), what).toBe('refused');
        }
    } finally {
        await Promise.all(running.map(server => server.stop()));
    }
});
