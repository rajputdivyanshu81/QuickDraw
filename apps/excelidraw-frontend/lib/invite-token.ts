/**
 * Invite links look like /invite#<token>. Browsers never send the part after # to a
 * server, so the token stays out of access logs and referrer headers.
 */

const KEY = "qd-invite-token";
/** Kept apart, so that a link to a team never opens as one to an interview */
export const TEAM_KEY = "qd-team-invite-token";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

type TokenStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function inviteUrl(origin: string, token: string): string {
    return `${origin}/invite#${token}`;
}
export const teamInviteUrl = (origin: string, token: string) => `${origin}/invite/team#${token}`;

export type InviteToken =
    | { status: "ready"; token: string }
    /** The link was cut short or changed. */
    | { status: "broken" }
    | { status: "none" };

/**
 * Takes the token out of the address bar. It is kept for this tab only, so that it is
 * still there after signing in. A token in the link always wins over a stored one.
 */
export function takeInviteToken(
    location: Pick<Location, "hash" | "pathname" | "search">,
    history: Pick<History, "replaceState">,
    getStorage: () => TokenStorage,
    key = KEY
): InviteToken {
    const fromLink = location.hash.slice(1);
    if (fromLink) {
        history.replaceState(null, "", location.pathname + location.search);
        if (!TOKEN.test(fromLink)) {
            forgetInviteToken(getStorage, key);
            return { status: "broken" };
        }
        // If storage is blocked this visit still works, but signing in would lose the token.
        try { getStorage().setItem(key, fromLink); } catch { /* see above */ }
        return { status: "ready", token: fromLink };
    }
    try {
        const stored = getStorage().getItem(key);
        if (stored && TOKEN.test(stored)) return { status: "ready", token: stored };
    } catch { /* blocked storage has no token */ }
    return { status: "none" };
}

export function forgetInviteToken(getStorage: () => TokenStorage, key = KEY) {
    try { getStorage().removeItem(key); } catch { /* nothing was stored */ }
}

/** The link will never work for this person, so there is no point keeping it. */
export const isInviteFinished = (status: number) => status === 400 || status === 409 || status === 410;
