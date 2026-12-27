// The guard: these scripts make a lot of noise, so they only go where somebody named the address on purpose.

/** Where the live app runs. No setting opens these. */
const LIVE = ['onrender.com', 'vercel.app'];
const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
/** Only a name and a port. "http://localhost@other.com" and other tricks do not fit in here. */
const ADDRESS = /^([a-z]+):\/\/(\[::1\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;

const cleanHost = host => host.trim().toLowerCase().replace(/\.+$/, '');

/** `named`: the hosts in TEST_SYSTEM. Gives the address back, or throws. */
export function checkAddress(address, schemes, named = []) {
    const [, scheme, name] = ADDRESS.exec(address) ?? [];
    if (!scheme || !schemes.includes(scheme.toLowerCase())) throw new Error(`"${address}" has to look like ${schemes[0]}://host:port, with nothing after it`);
    const host = cleanHost(name);
    if (LIVE.some(live => host.endsWith(live))) throw new Error(`${host} is the live app. The load tests never run against it`);
    if (!LOCAL.includes(host) && !named.map(cleanHost).includes(host)) {
        throw new Error(`${host} is not this computer. If it is your test system, name it: -e TEST_SYSTEM=${host}`);
    }
    return address;
}

export const listOf = text => (text ?? '').split(',').map(part => part.trim()).filter(Boolean);
