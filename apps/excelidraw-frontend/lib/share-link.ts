import { SHARE_KEY } from "@repo/common/share";

/**
 * The link to a shared board looks like /canvas/12#k=<key>. Browsers never send the part after # to a
 * server, so the key stays out of access logs and referrer headers.
 */
const NAME = "k";

type KeyStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const storageKey = (roomId: string) => `qd-share-key:${roomId}`;

export const shareHash = (key: string) => `#${NAME}=${key}`;

/** The link to give to someone else. It opens the same screen and problem. Without a key it is the address of the board. */
export function shareUrl({ origin, search }: Pick<Location, "origin" | "search">, roomId: number, key: string | null): string {
    const kept = new URLSearchParams([...new URLSearchParams(search)].filter(([name]) => name === "screen" || name === "problemId"));
    return `${origin}/canvas/${roomId}${kept.size ? `?${kept}` : ""}${key ? shareHash(key) : ""}`;
}

export type ShareKey =
    | { status: "ready"; key: string }
    /** The link was cut short or changed. */
    | { status: "broken" }
    | { status: "none" };

/** What a link has after #. `none` when that has nothing to do with sharing. */
export function readShareKey(hash: string): ShareKey {
    const key = new URLSearchParams(hash.slice(1)).get(NAME);
    if (key === null) return { status: "none" };
    return SHARE_KEY.test(key) ? { status: "ready", key } : { status: "broken" };
}

/**
 * Takes the key out of the address bar. It is kept for this tab only, so that it is still there after
 * signing in. A key in the link always wins over a stored one.
 */
export function takeShareKey(
    roomId: string,
    location: Pick<Location, "hash" | "pathname" | "search">,
    history: Pick<History, "replaceState">,
    getStorage: () => KeyStorage
): ShareKey {
    const fromLink = readShareKey(location.hash);
    if (fromLink.status !== "none") {
        history.replaceState(null, "", location.pathname + location.search);
        if (fromLink.status === "broken") forgetShareKey(roomId, getStorage);
        // If storage is blocked this visit still works, but signing in would lose the key.
        else try { getStorage().setItem(storageKey(roomId), fromLink.key); } catch { /* see above */ }
        return fromLink;
    }
    try {
        const stored = getStorage().getItem(storageKey(roomId));
        if (stored && SHARE_KEY.test(stored)) return { status: "ready", key: stored };
    } catch { /* blocked storage has no key */ }
    return { status: "none" };
}

export function forgetShareKey(roomId: string, getStorage: () => KeyStorage) {
    try { getStorage().removeItem(storageKey(roomId)); } catch { /* nothing was stored */ }
}
