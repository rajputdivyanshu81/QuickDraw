// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InterviewApiError } from "@/lib/interviews-api";

const mocks = vi.hoisted(() => ({ auth: { isLoaded: true, isSignedIn: true }, api: { joinBoard: vi.fn() }, room: { error: null as string | null, access: null, trouble: null as string | null } }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => mocks.auth }));
vi.mock("@/hooks/useInterviews", () => ({ useInterviewsApi: () => mocks.api, useInterviewStatus: () => ({ details: null, refused: true }) }));
const useRoomSocket = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useRoomSocket", () => ({ useRoomSocket }));
vi.mock("./Canvas", () => ({ Canvas: () => <i data-board /> }));
vi.mock("./call/CallRoom", () => ({ CallRoom: ({ children, reconnecting }: { children: React.ReactNode; reconnecting: React.ReactNode }) => <>{reconnecting}{children}</> }));
vi.mock("@/lib/wake-backends", () => ({ ASLEEP_AFTER_MS: 4000, WAKING_TEXT: "waking", wakeBackends: () => ({ http: Promise.resolve(true) }) }));
import { RoomCanvas } from "./RoomCanvas";

const KEY = "k".repeat(43);
let root: Root, box: HTMLElement;
const open = async (address: string) => {
    window.history.replaceState(null, "", address);
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () => root.render(<RoomCanvas roomId="7" />));
};
const close = () => { act(() => root.unmount()); box.remove(); };
const stored = () => sessionStorage.getItem("qd-share-key:7");

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    mocks.auth = { isLoaded: true, isSignedIn: true };
    mocks.api.joinBoard.mockReset().mockResolvedValue({ joined: true });
    useRoomSocket.mockReset().mockImplementation(() => ({ socket: {}, token: "jwt", everLive: true, status: "live", server: null, finished: false, ...mocks.room }));
    mocks.room.error = mocks.room.trouble = null;
    sessionStorage.clear();
});
afterEach(() => { close(); vi.unstubAllGlobals(); });

it("joins with the key before it opens the board, and cleans the address", async () => {
    let let_in = (_: unknown) => { };
    mocks.api.joinBoard.mockReturnValue(new Promise((resolve) => { let_in = resolve; }));
    await open(`/canvas/7?screen=lld#k=${KEY}`);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/canvas/7?screen=lld");
    expect(mocks.api.joinBoard).toHaveBeenCalledWith("7", KEY);
    expect(useRoomSocket).not.toHaveBeenCalled();
    await act(async () => let_in({ joined: true }));
    expect(box.querySelector("[data-board]")).not.toBeNull();
    expect(stored()).toBeNull();
});

it("opens a board without a key as before", async () => {
    await open("/canvas/7");
    expect(mocks.api.joinBoard).not.toHaveBeenCalled();
    expect(box.querySelector("[data-board]")).not.toBeNull();
});

it("keeps the key while someone signs in", async () => {
    mocks.auth = { isLoaded: false, isSignedIn: false };
    await open(`/canvas/7#k=${KEY}`);
    expect([stored(), window.location.hash]).toEqual([KEY, ""]);
    expect(mocks.api.joinBoard).not.toHaveBeenCalled();
    close();
    mocks.auth = { isLoaded: true, isSignedIn: true };
    await open("/canvas/7");
    expect(mocks.api.joinBoard).toHaveBeenCalledWith("7", KEY);
});

it.each([410, 403])("says why a link does not work any more (%i) and forgets its key", async (status) => {
    mocks.api.joinBoard.mockRejectedValue(new InterviewApiError(status, "Ask the owner"));
    await open(`/canvas/7#k=${KEY}`);
    expect(box.querySelector('[role="alert"]')!.textContent).toBe("Ask the owner");
    expect(box.querySelector("button")).toBeNull();
    expect(stored()).toBeNull();
    expect(useRoomSocket).not.toHaveBeenCalled();
});

it("can try again when the server did not answer", async () => {
    mocks.api.joinBoard.mockRejectedValueOnce(new InterviewApiError(0, "No connection"));
    await open(`/canvas/7#k=${KEY}`);
    expect(stored()).toBe(KEY);
    await act(async () => box.querySelector("button")!.click());
    expect(box.querySelector("[data-board]")).not.toBeNull();
});

it("a cut-off link still opens for a member, and is explained to others", async () => {
    await open("/canvas/7#k=abc");
    expect(mocks.api.joinBoard).not.toHaveBeenCalled();
    expect(box.querySelector("[data-board]")).not.toBeNull();
    close();
    mocks.room.error = "This room is private.";
    await open("/canvas/7#k=abc");
    expect(box.textContent).toContain("This link is incomplete");
});

it.each([["late", "not saved yet. Keep this tab open"], ["lost", "could not be saved"]])("tells the person over the board when their changes are %s", async (trouble, text) => {
    await open("/canvas/7");
    expect(box.querySelector('[role="alert"]')).toBeNull();
    close();
    mocks.room.trouble = trouble;
    await open("/canvas/7");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain(text);
    expect(box.querySelector("[data-board]")).not.toBeNull();
});
