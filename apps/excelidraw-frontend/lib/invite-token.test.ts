import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetInviteToken, inviteUrl, isInviteFinished, takeInviteToken } from "./invite-token";

const A = "a".repeat(43), B = "b".repeat(43);
let store: Map<string, string>;
const storage = () => ({
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
});
const history = { replaceState: vi.fn() };
const take = (hash: string, getStorage: () => ReturnType<typeof storage> = storage) =>
    takeInviteToken({ hash, pathname: "/invite", search: "?from=mail" }, history, getStorage);

beforeEach(() => { store = new Map(); history.replaceState.mockClear(); });

describe("invite links", () => {
    it("put the token after #, where servers never see it", () => {
        const url = new URL(inviteUrl("https://quickdraw.test", A));
        expect(url.hash).toBe(`#${A}`);
        expect(url.pathname + url.search).toBe("/invite");
    });

    it("take the token out of the address bar and keep it through sign-in", () => {
        expect(take(`#${A}`)).toEqual({ status: "ready", token: A });
        expect(history.replaceState).toHaveBeenCalledWith(null, "", "/invite?from=mail");
        expect(take("")).toEqual({ status: "ready", token: A });
    });

    it("prefer a new link over a stored one", () => {
        take(`#${A}`);
        expect(take(`#${B}`)).toEqual({ status: "ready", token: B });
        expect(take("")).toEqual({ status: "ready", token: B });
    });

    it("report a cut-off link and do not fall back to an older one", () => {
        take(`#${A}`);
        expect(take("#abc")).toEqual({ status: "broken" });
        expect(history.replaceState).toHaveBeenCalledTimes(2);
        expect(take("")).toEqual({ status: "none" });
    });

    it("still work for this visit when storage is blocked", () => {
        const blocked = () => { throw new Error("SecurityError"); };
        expect(take(`#${A}`, blocked)).toEqual({ status: "ready", token: A });
        expect(take("", blocked)).toEqual({ status: "none" });
        expect(() => forgetInviteToken(blocked)).not.toThrow();
    });

    it("ignore a stored value that is not a token", () => {
        store.set("qd-invite-token", "<script>");
        expect(take("")).toEqual({ status: "none" });
    });

    it("are forgotten once used", () => {
        take(`#${A}`);
        forgetInviteToken(storage);
        expect(take("")).toEqual({ status: "none" });
    });

    it("are kept after failures that may pass", () => {
        expect([400, 409, 410].every(isInviteFinished)).toBe(true);
        expect([0, 401, 403, 429, 500, 502].some(isInviteFinished)).toBe(false);
    });
});
