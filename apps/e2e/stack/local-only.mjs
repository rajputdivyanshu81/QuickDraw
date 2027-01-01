// These tests delete their database and let anyone log in as anyone. So they only touch what is on this computer.

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
/** @param {string} hostname */
export const isLocal = hostname => LOCAL.includes(hostname);

/** @param {string | undefined} address @param {string} what @param {string} example */
function localUrl(address, what, example) {
    if (!address) throw new Error(`${what} is missing. For example: ${example}`);
    const url = new URL(address);
    if (!isLocal(url.hostname)) throw new Error(`The browser tests refuse ${what} on ${url.hostname}: it has to be on this computer`);
    return url;
}

/** @param {string | undefined} address */
export function checkLocalDatabase(address) {
    const url = localUrl(address, 'the database', 'postgresql://postgres@127.0.0.1:5432/e2e');
    // Prisma would take these instead of what is checked here
    if (url.searchParams.has('host')) throw new Error('The browser tests refuse a database address with another host in it');
    if (!/^\/e2e\w*$/.test(url.pathname)) throw new Error('The name of the database has to start with e2e, because it is deleted at the start');
    return url.href;
}

/** @param {string | undefined} address */
export const checkLocalRedis = address => localUrl(address, 'Redis', 'redis://127.0.0.1:6379/5').href;

/** @param {string | undefined} address */
export const checkLocalLiveKit = address => localUrl(address, 'LiveKit', 'ws://127.0.0.1:7880').href.replace(/\/$/, '');

/** Where the pretended AI companies and the pretended Deepgram are. @param {string | undefined} address */
export const checkPretended = address => localUrl(address, 'the pretended companies', 'http://127.0.0.1:4000').origin;
