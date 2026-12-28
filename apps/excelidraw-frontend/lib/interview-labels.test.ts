import { describe, expect, it } from "vitest";
import { aiStatus, hasQuestion, interviewTitle, parseRoomLink, phaseOf, problemTitle } from "./interview-labels";

const HOME = "https://quickdraw.test";
const token = "a".repeat(42) + "_";
const open = (text: string, origin = HOME) => parseRoomLink(text, origin);
const path = (text: string, origin = HOME) => { const link = open(text, origin); return "path" in link ? link.path : link; };
const problem = (text: string) => { const link = open(text); return "problem" in link ? link.problem : link; };

describe("a pasted link", () => {
    it("opens rooms", () => {
        expect(path(" 42 ")).toBe("/canvas/42");
        expect(path("/canvas/42")).toBe("/canvas/42");
        expect(path(`${HOME}/canvas/42/`)).toBe("/canvas/42");
        expect(path(`${HOME}/canvas/42?interview=1&utm=x#top`)).toBe("/canvas/42?interview=1");
        expect(path(`${HOME}/canvas/42?problemId=url-shortener`)).toBe("/canvas/42?problemId=url-shortener");
        expect(path("quickdraw.test/canvas/42")).toBe("/canvas/42");
        expect(path("QuickDraw.test/canvas/42")).toBe("/canvas/42");
        expect(path("http://quickdraw.test/canvas/my-room")).toBe("/canvas/my-room");
        expect(path("localhost:3000/canvas/42", "http://localhost:3000")).toBe("/canvas/42");
        expect(path(`${HOME}/interviews/42`)).toBe("/interviews/42");
    });

    it("keeps the secret key of a shared board", () => {
        const link = `${HOME}/canvas/42?screen=lld#k=${token}`;
        expect(open(link)).toEqual({ path: `/canvas/42?screen=lld#k=${token}`, invite: false });
        expect(problem(link.slice(0, -1))).toMatch(/incomplete/);
    });

    it("opens invites", () => {
        expect(open(`${HOME}/invite#${token}`)).toEqual({ path: `/invite#${token}`, invite: true });
        expect(open(`/invite#${token}`)).toEqual({ path: `/invite#${token}`, invite: true });
        expect(problem(`${HOME}/invite`)).toMatch(/incomplete/);
        expect(problem(`${HOME}/invite#${token.slice(0, 20)}`)).toMatch(/incomplete/);
    });

    it("never leaves this site", () => {
        for (const link of ["https://evil.test/canvas/1", "//evil.test/canvas/1", "https://quickdraw.test@evil.test/canvas/1", "https://quickdraw.test.evil.test/canvas/1", "/\\evil.test/canvas/1"]) {
            expect(problem(link)).toMatch(/another website/);
        }
        for (const link of ["javascript:alert(1)", "data:text/html,x", "evil.test/canvas/1", "hello", "mailto:a@b.c"]) {
            expect(problem(link)).toMatch(/not a QuickDraw link/);
        }
        // The slash stays inside the name of the room
        expect(path(`${HOME}/canvas/..%2F..%2Fevil`)).toBe("/canvas/..%2F..%2Fevil");
    });

    it("explains the rest", () => {
        expect(problem("")).toMatch(/Paste/);
        expect(problem("0")).toMatch(/no room/);
        expect(problem("2147483648")).toMatch(/no room/);
        expect(problem(`${HOME}/canvas/99999999999`)).toMatch(/no room/);
        expect(problem(`${HOME}/settings`)).toMatch(/does not open a room/);
        expect(problem(`${HOME}/canvas`)).toMatch(/does not open a room/);
        expect(problem(`${HOME}/%E0%A4%A/1`)).toMatch(/not a QuickDraw link/);
    });
});

it("names interviews with and without a question", () => {
    const none = { track: null, problemId: null, question: null };
    expect(problemTitle(none)).toBe("Interview");
    expect(hasQuestion(none)).toBe(false);
    expect(interviewTitle({ ...none, title: "Backend, round 1" })).toBe("Backend, round 1");
    const parking = { track: "LLD" as const, problemId: "parking-lot", question: null };
    expect(hasQuestion(parking)).toBe(true);
    expect(interviewTitle({ ...parking, title: null })).toBe(problemTitle(parking));
});

describe("the AI interviewer, once it is on", () => {
    const all = { phase: phaseOf({ startedAt: "2026-01-01", endedAt: null }), paused: false, hasProblem: true, hasKey: true, voice: { minutes: 45, again: null } };
    const planned = { ...all, phase: phaseOf({ startedAt: null, endedAt: null }) };
    const noMinutes = { minutes: 0, again: "2027-01-01T00:00:00Z" };

    it.each([
        [all, "Ready. The candidate can join with one click."],
        [{ ...all, voice: undefined }, "Ready. The candidate can join with one click."],
        [{ ...all, paused: true }, "Paused. It hears and says nothing until you press Go on."],
        [{ ...all, hasProblem: false }, "Starts when you show a problem."],
        [{ ...all, hasProblem: false, hasKey: false }, "Starts when you show a problem."],
        [{ ...all, hasKey: false, paused: true }, "Needs an AI key from you or another interviewer."],
        [{ ...all, voice: noMinutes }, "Waits for new voice minutes."],
        [{ ...all, voice: null, hasKey: false }, "This server has no AI voice, so the AI interviewer cannot come."],
        [planned, "Starts with the interview."],
        [{ ...planned, hasProblem: false }, "Starts with the interview, once you show a problem."],
        [{ ...planned, hasKey: false }, "Needs an AI key from you or another interviewer."],
        [{ ...all, phase: phaseOf({ startedAt: "2026-01-01", endedAt: "2026-01-02" }), voice: null }, "The interview is finished, so the AI interviewer has left."],
    ])("%j", (facts, text) => {
        expect(aiStatus(facts)).toBe(text);
    });
});
