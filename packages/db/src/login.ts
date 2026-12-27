const MINUTE = 60_000;

/**
 * How long a login token from Clerk still works after it has expired, in milliseconds.
 *
 * Tokens live for one minute. A sleeping server holds a request until it is awake, which can
 * take a minute, so a token may expire on the way. See docs/decisions/032-login-leeway.md.
 *
 * Only development gets the long time, for computers whose clock is wrong. Without NODE_ENV it is short.
 */
export function loginLeewayMs(nodeEnv = process.env.NODE_ENV): number {
    return (nodeEnv === 'development' ? 10 : 2) * MINUTE;
}

/**
 * The addresses of our site, such as "https://a.example,https://b.example". Then a login that was made for another
 * site does not work here. Empty: every site, as before.
 */
export function loginSites(sites = process.env.LOGIN_SITES): string[] | undefined {
    // Clerk compares the whole text, so a slash at the end would refuse our own site
    const list = (sites ?? '').split(',').map(site => site.trim().replace(/\/+$/, '')).filter(Boolean);
    return list.length ? list : undefined;
}
