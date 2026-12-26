import type { AccountDataPart } from "@repo/common/account";
import { WS_URL } from "@/config";
import { readSavedCode } from "./code-files";
import { InterviewApiError } from "./interviews-api";

/** The server sends the code of a room as a Yjs update. In the file it becomes readable text. */
function withReadableCode(item: unknown): unknown {
    const { code, ...rest } = item as { code?: string | null };
    if (!code) return rest;
    try {
        return { ...rest, code: readSavedCode(code) };
    } catch {
        return item; // better as it was saved than not at all
    }
}

const WAIT_MS = 30_000;
/** The server allows a number of parts in ten minutes. Someone with more than that waits, and does not start again. */
async function patiently<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
        try {
            return await work();
        } catch (e) {
            if (!(e instanceof InterviewApiError && e.status === 429) || attempt === 25) throw e;
            await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
        }
    }
}

/** Loads every part and makes one JSON file. In pieces, because all of it can be too long for one text. */
export async function collectData(load: (from?: string) => Promise<AccountDataPart>, onItems: (count: number) => void): Promise<Blob> {
    const sections = new Map<string, string[]>();
    let count = 0;
    let first: string | undefined;
    let from: string | null | undefined;
    do {
        const { owner, data, next }: AccountDataPart = await patiently(() => load(from ?? undefined));
        // Another window can sign in as somebody else meanwhile
        first ??= owner;
        if (owner !== first) throw new Error("You switched to another account. Start the download again.");
        for (const [name, items] of Object.entries(data)) {
            const texts = sections.get(name) ?? [];
            for (const item of items) texts.push(JSON.stringify(name === "rooms" ? withReadableCode(item) : item));
            sections.set(name, texts);
            count += items.length;
        }
        onItems(count);
        from = next;
    } while (from);

    const pieces: string[] = [`{\n"madeAt": ${JSON.stringify(new Date().toISOString())}`];
    for (const [name, texts] of sections) {
        pieces.push(`,\n${JSON.stringify(name)}: [`);
        texts.forEach((text, i) => pieces.push(i ? ",\n" : "\n", text));
        pieces.push("\n]");
    }
    pieces.push("\n}\n");
    return new Blob(pieces, { type: "application/json" });
}

export function saveFile(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** What other accounts keep in this browser stays, and so do the theme and what Clerk keeps. Older unsent code names nobody, so it goes. */
const isNotTheirs = (key: string) => /^(quickdraw:ai|qd-notes|qd-question|qd-scorecard):|^quickdraw:unsent-code:[^:]+:|^theme$|clerk/i.test(key);

export function clearBrowser(userId: string) {
    for (const storage of [() => localStorage, () => sessionStorage]) {
        try {
            const kept = storage();
            for (const key of Object.keys(kept)) if (key.includes(userId) || !isNotTheirs(key)) kept.removeItem(key);
        } catch { /* storage is blocked, so there is nothing in it */ }
    }
}

/**
 * The drawing server has not heard that the account is gone. It refuses this connection, and then closes
 * the windows that are still open. If it cannot be reached, it finds out by itself within a minute.
 */
export function tellDrawingServer(token: string | null): Promise<void> {
    return new Promise((resolve) => {
        if (!token) return resolve();
        let ws: WebSocket;
        try {
            ws = new WebSocket(`${WS_URL}?token=${token}`);
        } catch {
            return resolve();
        }
        const finish = () => {
            clearTimeout(giveUp);
            ws.close();
            resolve();
        };
        const giveUp = setTimeout(finish, 4_000);
        ws.onopen = ws.onerror = ws.onclose = () => { ws.onopen = ws.onerror = ws.onclose = null; finish(); };
    });
}
