// Who somebody is in these tests. Used by the servers, the site and the tests, so it needs nothing from Node.
// Everything about a person follows from the id, so nobody has to be saved anywhere.

export const COOKIE = 'e2e_person';
const ID = /^e2e_([a-z]+)_[0-9a-f]+$/;
/** Real tokens end with a signature. This is none, so the real Clerk refuses it. */
const NO_SIGNATURE = 'pretend';

/** @param {string} text */
const encode = text => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** @param {string} text */
const decode = text => atob(text.replace(/-/g, '+').replace(/_/g, '/'));

/** @param {string} id */
export const isPerson = id => ID.test(id);

/** @param {string} id */
export function personOf(id) {
    const first = ID.exec(id)?.[1];
    if (!first) throw new Error(`Not a person of the tests: ${id}`);
    const firstName = first.charAt(0).toUpperCase() + first.slice(1);
    return { id, firstName, lastName: 'Tester', fullName: `${firstName} Tester`, email: `${id}@example.invalid` };
}

/** Like most tokens of Clerk it has no name, so the servers have to ask for it. @param {string} id */
export const tokenOf = id => [encode('{"alg":"none"}'), encode(JSON.stringify({ sub: id })), NO_SIGNATURE].join('.');

/** @param {string} token */
export function idFromToken(token) {
    const [, payload = '', signature] = token.split('.');
    if (signature !== NO_SIGNATURE) throw new Error('Not a token of the tests');
    return personOf(JSON.parse(decode(payload)).sub).id;
}

/** The id from a cookie header, or null for someone who is not logged in. @param {string | null | undefined} cookies */
export function idFromCookies(cookies) {
    const value = cookies?.split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    return value && isPerson(value) ? value : null;
}
