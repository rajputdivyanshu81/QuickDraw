import { beforeEach, expect, it, vi } from "vitest";
import { forgetShareKey, readShareKey, shareUrl, takeShareKey } from "./share-link";

const A = "a".repeat(43), B = "b".repeat(43);
let store: Map<string, string>;
const storage = () => ({
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
});
const history = { replaceState: vi.fn() };
const take = (hash: string, roomId = "7", getStorage: () => ReturnType<typeof storage> = storage) =>
    takeShareKey(roomId, { hash, pathname: `/canvas/${roomId}`, search: "?screen=lld" }, history, getStorage);

beforeEach(() => { store = new Map(); history.replaceState.mockClear(); });

it("puts the key after #, where servers never see it, and keeps only the screen", () => {
    const url = new URL(shareUrl({ origin: "https://quickdraw.test", search: "?screen=hld&problemId=chat&interview=1&x=y" }, 7, A));
    expect(url.hash).toBe(`#k=${A}`);
    expect(url.pathname + url.search).toBe("/canvas/7?screen=hld&problemId=chat");
    expect(shareUrl({ origin: "https://quickdraw.test", search: "" }, 7, null)).toBe("https://quickdraw.test/canvas/7");
});

it("cleans the address and keeps the key through sign-in, for this board only", () => {
    expect(take(`#k=${A}`)).toEqual({ status: "ready", key: A });
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "/canvas/7?screen=lld");
    expect(take("")).toEqual({ status: "ready", key: A });
    expect(take("", "8")).toEqual({ status: "none" });
    expect(take(`#k=${B}`)).toEqual({ status: "ready", key: B });
    forgetShareKey("7", storage);
    expect(take("")).toEqual({ status: "none" });
});

it("reports a cut-off link and does not fall back to an older one", () => {
    take(`#k=${A}`);
    for (const hash of ["#k=", "#k=abc", `#k=${A}x`]) expect(take(hash)).toEqual({ status: "broken" });
    expect(take("")).toEqual({ status: "none" });
    expect(readShareKey("#top")).toEqual({ status: "none" });
});

it("works for this visit when storage is blocked, and ignores a stored value that is not a key", () => {
    const blocked = () => { throw new Error("SecurityError"); };
    expect(take(`#k=${A}`, "7", blocked)).toEqual({ status: "ready", key: A });
    expect(take("", "7", blocked)).toEqual({ status: "none" });
    expect(() => forgetShareKey("7", blocked)).not.toThrow();
    store.set("qd-share-key:7", "<script>");
    expect(take("")).toEqual({ status: "none" });
});
