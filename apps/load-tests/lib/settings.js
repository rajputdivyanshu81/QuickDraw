// Everything that can be set from outside, with -e NAME=value.
import { SharedArray } from 'k6/data';
import { checkAddress, listOf } from './address.js';

const named = listOf(__ENV.TEST_SYSTEM);
const addresses = (name, schemes) => {
    const all = listOf(__ENV[name]).map(address => checkAddress(address, schemes, named));
    if (!all.length) throw new Error(`${name} is missing, for example -e ${name}=${schemes[0]}://127.0.0.1:1234`);
    return all;
};

/** One address, or one for each copy. With several, the results tell apart two people on the same copy and on two. */
export const API_URLS = addresses('API_URLS', ['http', 'https']);
export const wsUrls = () => addresses('WS_URLS', ['ws', 'wss']);

if (!__ENV.LOGINS) throw new Error('LOGINS is missing: the file that login/make-logins.mjs wrote');
/** One text for all virtual users together. Each of them would need its own copy otherwise. */
const logins = new SharedArray('logins', () => JSON.parse(open(__ENV.LOGINS)));

export const loginCount = logins.length;
/** `{ id, token }` of person number `n`, from 0. Two people never share a login: limits count for each person. */
export function login(n) {
    const found = logins[n];
    if (!found) throw new Error(`There are only ${logins.length} logins. Make more with login/make-logins.mjs`);
    return found;
}

/** Options that every script has. */
export const common = {
    // No `url`: the address of the drawing server has the login in it, and each one would be a series of its own
    systemTags: ['status', 'method', 'name', 'scenario', 'error_code', 'expected_response'],
    summaryTrendStats: ['count', 'med', 'p(95)', 'p(99)', 'max'],
    maxRedirects: 0,
    userAgent: 'quickdraw-load-tests'
};

export const sleep = ms => new Promise(done => setTimeout(done, ms));
export const between = (from, to) => from + Math.random() * (to - from);
