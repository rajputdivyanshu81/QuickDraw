// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Recording } from "@repo/common/call";
import { InterviewApiError } from "@/lib/interviews-api";

const KEY = "7d9f0c1e-52b1-4c39-9a55-0f7f0a6f4d21";
const mocks = vi.hoisted(() => ({ query: "", api: { recordings: vi.fn(), recordingLink: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(mocks.query) }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/hooks/useInterviews", async (original) => ({ ...await original<object>(), useInterviewsApi: () => mocks.api }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({}) }));

import { Recordings } from "./RecordingList";

let root: Root, box: HTMLElement;
const writeText = vi.fn();
const recording = (change: Partial<Recording>): Recording => ({
    id: 3, roomId: 7, title: "Room 7", startedAt: "2026-01-01T10:00:00Z", endedAt: "2026-01-01T10:30:00Z", keptUntil: "2026-01-15T10:30:00Z", canManage: false, ...change,
});
const show = async (query: string, change: Partial<Recording> = {}) => {
    mocks.query = query;
    mocks.api.recordings.mockResolvedValue({ recordings: [recording(change)], processing: [], incomplete: false });
    await act(async () => root.render(<Recordings />));
};
const press = (text: string) => act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === text)!.click());

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    writeText.mockResolvedValue(undefined);
    mocks.api.recordingLink.mockResolvedValue({ url: "https://video.test/file" });
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

it("puts the key into the link that is copied", async () => {
    await show("", { canManage: true, shared: true, audience: "room", key: KEY });
    await press("Copy link");
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/interviews/recordings?room=7&key=${KEY}`);
});

it("uses the key from the address for the list and for every link to the file", async () => {
    await show(`room=7&key=${KEY}`);
    expect(mocks.api.recordings).toHaveBeenCalledWith("7", KEY);
    await press("Watch");
    // The link stopped working, so the player asks for a new one
    await act(async () => box.querySelector("video")!.dispatchEvent(new Event("error")));
    vi.stubGlobal("open", () => null);
    await press("Download");
    expect(mocks.api.recordingLink.mock.calls).toEqual([[3, KEY], [3, KEY], [3, KEY]]);
});

it("comes back with the key after logging in again", async () => {
    mocks.query = `room=7&key=${KEY}`;
    mocks.api.recordings.mockRejectedValue(new InterviewApiError(401, "Log in again", true));
    await act(async () => root.render(<Recordings />));
    expect([...box.querySelectorAll("a")].map((a) => a.getAttribute("href")))
        .toContain(`/signin?redirect_url=${encodeURIComponent(`/interviews/recordings?room=7&key=${KEY}`)}`);
});

it("asks without a key when the address has none, or names no room", async () => {
    await show("room=7");
    expect(mocks.api.recordings).toHaveBeenLastCalledWith("7", undefined);
    await show(`key=${KEY}`);
    expect(mocks.api.recordings).toHaveBeenLastCalledWith(undefined, undefined);
});
