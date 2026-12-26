// For servers that run with the real @clerk/backend. They ask Clerk for the key that its tokens are signed with.
// Here they get a key of the test instead, and reach nobody: these tests have no account at Clerk.
import { checkLocalDatabase } from './local-only.mjs';

checkLocalDatabase(process.env.DATABASE_URL);

const key = JSON.parse(process.env.E2E_CLERK_KEY ?? 'null');
if (!key) throw new Error('E2E_CLERK_KEY is missing');

globalThis.fetch = async (/** @type {string | URL | Request} */ input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (/^https:\/\/api\.clerk\.com\/v1\/jwks$/.test(url)) return Response.json({ keys: [key] });
    throw new Error(`The tests do not reach ${url}`);
};
