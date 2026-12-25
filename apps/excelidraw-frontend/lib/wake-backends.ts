import { HTTP_BACKEND, WS_URL } from "@/config";

/** An awake server answers sooner than this. */
export const ASLEEP_AFTER_MS = 4_000;
export const WAKING_TEXT = "The server was asleep and is waking up. This can take a minute.";
const RETRY_MS = 3_000;
const GIVE_UP_MS = 90_000;
/** They fall asleep after 15 minutes, so an older answer says nothing. */
const FRESH_MS = 10 * 60_000;

/** True once the server answers, false if it never did. */
async function waitUntilAwake(baseUrl: string): Promise<boolean> {
    const deadline = Date.now() + GIVE_UP_MS;
    while (Date.now() < deadline) {
        try {
            const url = new URL("/health", baseUrl.replace(/^ws/, "http"));
            const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(deadline - Date.now()) });
            if (res.status < 500) return true;
        } catch {
            // Still starting, or the host answers for it
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
    return false;
}

let last: { at: number; http: Promise<boolean>; ws: Promise<boolean> } | null = null;

/**
 * Render's free servers sleep when nobody uses them, and any request wakes them.
 * Never fails, and asks again only when the last answer is old. Nothing should wait
 * for this before it connects: the host holds a connection while the server starts.
 */
export function wakeBackends() {
    if (last && Date.now() - last.at < FRESH_MS) return last;
    const started = { at: Date.now(), http: waitUntilAwake(HTTP_BACKEND), ws: waitUntilAwake(WS_URL) };
    last = started;
    void Promise.all([started.http, started.ws]).then((awake) => {
        if (awake.includes(false) && last === started) last = null;
    });
    return started;
}
