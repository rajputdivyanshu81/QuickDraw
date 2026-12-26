// Makes logins for people who do not exist, and the key that a test system checks them with.
//   node login/make-logins.mjs <how many> <folder>
// Writes logins.json for k6, and public-key.json for the servers. The private key is thrown away after that, so
// nobody can make more logins for the same key.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Long enough for the longest run. Real tokens of Clerk live for one minute, but the site gets a new one each time. */
const LIFE_SECONDS = 12 * 60 * 60;

export function makeLogins(count, folder) {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const kid = `load-test-${randomBytes(4).toString('hex')}`, now = Math.floor(Date.now() / 1000);
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const head = part({ alg: 'RS256', typ: 'JWT', kid });

    const run = randomBytes(4).toString('hex');
    const logins = Array.from({ length: count }, (_, i) => {
        const id = `load_${run}_${i}`;
        // With a name in it the servers do not ask Clerk for one. Nobody is there to answer.
        const text = `${head}.${part({ sub: id, name: `Load Tester ${i}`, email: `${id}@example.invalid`, iss: 'https://load-test.invalid', sid: `sess_${id}`, iat: now - 5, nbf: now - 5, exp: now + LIFE_SECONDS })}`;
        return { id, token: `${text}.${sign('RSA-SHA256', Buffer.from(text), privateKey).toString('base64url')}` };
    });

    mkdirSync(folder, { recursive: true });
    const files = { logins: path.join(folder, 'logins.json'), publicKey: path.join(folder, 'public-key.json') };
    writeFileSync(files.logins, JSON.stringify(logins), { mode: 0o600 });
    writeFileSync(files.publicKey, JSON.stringify({ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' }));
    return files;
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
    const [count, folder] = process.argv.slice(2);
    if (!Number(count) || !folder) throw new Error('node login/make-logins.mjs <how many> <folder>');
    console.log(makeLogins(Number(count), folder));
}
