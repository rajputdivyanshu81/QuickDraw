// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InterviewApiError } from "@/lib/interviews-api";

const mocks = vi.hoisted(() => ({
    api: { account: vi.fn(), deleteAccount: vi.fn() }, getToken: vi.fn(), signOut: vi.fn(), clearBrowser: vi.fn(), tellDrawingServer: vi.fn()
}));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/hooks/useInterviews", () => ({ useInterviewsApi: () => mocks.api }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ userId: "me", getToken: mocks.getToken }), useClerk: () => ({ signOut: mocks.signOut }) }));
vi.mock("@/lib/account", () => ({ clearBrowser: mocks.clearBrowser, tellDrawingServer: mocks.tellDrawingServer }));

import { DeleteAccount } from "./DeleteAccount";

const none = { teams: 0, ownTeams: 0, candidates: 0, boards: 0, problems: 0, submissions: 0, questions: 0, messages: 0, interviews: 0, planned: 0, practiceRounds: 0, candidateIn: 0, recordings: 0 };
let root: Root, box: HTMLElement;
const button = (text: string) => [...box.querySelectorAll("button")].find((b) => b.textContent === text);
const press = (text: string) => act(async () => button(text)!.click());
const type = (text: string) => act(async () => {
    const input = box.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    mocks.api.account.mockResolvedValue({ started: false, counts: { ...none, boards: 2, interviews: 3, planned: 1, candidateIn: 1 } });
    mocks.getToken.mockResolvedValue("t");
    mocks.signOut.mockResolvedValue(undefined);
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () => root.render(<DeleteAccount />));
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("shows what goes and what stays, and needs the word", async () => {
    expect(mocks.api.account).not.toHaveBeenCalled();
    await press("Delete my account…");
    expect(box.textContent).toMatch(/2 boards, for everyone.*3 interviews that you made.*1 of those is still to come.*1 interview where you were the candidate/);
    expect(box.textContent).not.toContain("0 ");
    for (const wrong of ["", "delete", "DELET"]) {
        await type(wrong);
        expect(button("Delete everything")!.disabled).toBe(true);
        await act(async () => box.querySelector("form")!.requestSubmit());
    }
    expect(mocks.api.deleteAccount).not.toHaveBeenCalled();
    await press("Keep my account");
    expect(box.querySelector("form")).toBeNull();
});

it("names a team that goes, and one that stays", async () => {
    mocks.api.account.mockResolvedValue({ started: false, counts: { ...none, teams: 1, ownTeams: 1, candidates: 2 } });
    await press("Delete my account…");
    const [goes, stays] = box.querySelectorAll("ul");
    expect(goes!.textContent).toContain("1 team where you are alone, with 2 candidates");
    expect(stays!.textContent).toContain("The rounds, scores and questions of your team.");
});

it("goes on until everything is gone, and names every candidate who was not told once", async () => {
    mocks.api.deleteAccount
        .mockResolvedValueOnce({ state: "working", left: 9, notTold: ["a@x.test"] })
        .mockResolvedValueOnce({ state: "done", notTold: ["a@x.test", "b@x.test"] });
    await press("Delete my account…");
    await type("DELETE");
    await press("Delete everything");
    expect(mocks.api.deleteAccount).toHaveBeenCalledTimes(2);
    expect(mocks.clearBrowser).toHaveBeenCalledWith("me");
    expect(mocks.tellDrawingServer).toHaveBeenCalledWith("t");
    expect(document.activeElement!.textContent).toBe("Your account is deleted");
    expect([...box.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["a@x.test", "b@x.test"]);
    await press("Leave QuickDraw");
    expect(mocks.signOut).toHaveBeenCalledWith({ redirectUrl: "/" });
});

it("does not say that it is deleted when it failed, and can go on", async () => {
    mocks.api.deleteAccount
        .mockResolvedValueOnce({ state: "working", left: 1, notTold: ["a@x.test"] })
        .mockRejectedValueOnce(new InterviewApiError(502, "Your data is deleted, but your login is not yet."))
        .mockResolvedValueOnce({ state: "done", notTold: [] });
    await press("Delete my account…");
    await type("DELETE");
    await press("Delete everything");
    expect(box.querySelector("[role=alert]")!.textContent).toContain("your login is not yet");
    expect(box.textContent).not.toContain("Your account is deleted");
    expect(mocks.clearBrowser).not.toHaveBeenCalled();
    await press("Try again");
    expect(box.textContent).toContain("Your account is deleted");
    expect(box.textContent).toContain("a@x.test");
});

it("offers to finish a deletion that stopped halfway", async () => {
    mocks.api.account.mockResolvedValue({ started: true });
    await press("Delete my account…");
    expect(box.textContent).toContain("your login is not yet");
    expect(button("Finish the deletion")).toBeDefined();
});
