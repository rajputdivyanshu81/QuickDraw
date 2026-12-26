// For the servers of a test system only: node --import <this file> dist/index.js
//
// The servers ask Clerk for the public key that its logins are signed with. This gives them the key of
// make-logins.mjs instead. Everything else stays as it is: the library of Clerk still checks the signature and the
// time of every login. Real logins do not work here, and these logins work nowhere else.
import { readFileSync } from 'node:fs';

// The one thing that must never happen is that this runs beside real data
const database = new URL(process.env.DATABASE_URL ?? 'none://');
const named = `${database.pathname.slice(1)}`;
if (!/^load[a-z0-9_]*$/.test(named)) throw new Error('Test logins only work with a database whose name starts with "load"');

const key = JSON.parse(readFileSync(process.env.LOAD_TEST_PUBLIC_KEY_FILE, 'utf8'));
if (key.d) throw new Error('This is a private key. The servers get the public one');

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'api.clerk.com') return realFetch(input, init);
    if (url.pathname === '/v1/jwks') return Response.json({ keys: [key] });
    // Nothing goes to the real Clerk, whatever is asked
    return Response.json({ errors: [{ code: 'resource_not_found', message: 'Not in a load test' }] }, { status: 404 });
};
