import { expect, it } from "vitest";
import { clockOffset, extendedMinutes, formatSeconds, noteStamp, secondsLeft, stagesFor, timeLeft, withPause, withStage } from "./interview-stages";

const state = { serverNow: "2026-01-01T10:00:00.000Z", stageEndsAt: "2026-01-01T10:05:00.000Z" } as never;
const at = (s: string) => Date.parse(`2026-01-01T${s}Z`);

it("shows the same time left on computers with wrong clocks", () => {
    for (const received of ["09:50:00", "10:00:00", "10:20:00"]) {
        const offset = clockOffset(state, at(received));
        expect(secondsLeft("2026-01-01T10:05:00.000Z", offset, at(received) + 60_000)).toBe(240);
    }
});

it("stops at zero and has no countdown without an end time", () => {
    expect(secondsLeft("2026-01-01T10:05:00.000Z", 0, at("11:00:00"))).toBe(0);
    expect(secondsLeft(null, 0, 0)).toBeNull();
});

it("formats and extends", () => {
    expect(formatSeconds(65)).toBe("1:05");
    expect(extendedMinutes(120, 5)).toBe(7);
    expect(extendedMinutes(0, 5)).toBe(5);
    expect(extendedMinutes(180 * 60, 5)).toBe(180);
});

it("fits the round for both tracks", () => {
    for (const track of ["HLD", "LLD"] as const) {
        for (const round of [45, 60, 90, 0] as const) {
            expect(stagesFor(track, round).reduce((sum, s) => sum + s.minutes, 0)).toBe(round);
        }
    }
});

it("pausing keeps the time that was left", () => {
    const running = { ...(state as object), startedAt: "2026-01-01T09:50:30.000Z", stage: "CODE", pausedSeconds: null, offset: 0 } as Parameters<typeof withPause>[0];
    const paused = withPause(running, true, at("10:01:00"));
    expect(paused).toMatchObject({ stageEndsAt: null, pausedSeconds: 240 });
    expect(timeLeft(paused, at("11:00:00"))).toBe(240);
    const again = withPause(paused, false, at("11:00:00"));
    expect(again).toMatchObject({ stageEndsAt: "2026-01-01T11:04:00.000Z", pausedSeconds: null });
    expect(withPause(again, false, at("11:01:00"))).toBe(again);
    expect(noteStamp(running, "LLD", at("10:02:00"))).toBe("[11 min, Code] ");
    expect(noteStamp({ ...running, startedAt: null }, "LLD", 0)).toBe("");
});

it("shows a stage change the way the server will answer it", () => {
    const state = { stage: "CLARIFY" as const, stageEndsAt: null, startedAt: null, endedAt: null, aiEnabled: false, aiPaused: false, revealedHints: 1, pausedSeconds: null, serverNow: "", offset: 5000 };
    const started = withStage(state, "CODE", 20, 1000);
    expect(started).toMatchObject({ stage: "CODE", stageEndsAt: new Date(1_206_000).toISOString(), startedAt: new Date(6000).toISOString(), endedAt: null, revealedHints: 1 });
    expect(secondsLeft(started.stageEndsAt, started.offset, 1000)).toBe(1200);
    expect(withStage(started, "DONE", undefined, 2000)).toMatchObject({ stageEndsAt: null, startedAt: started.startedAt, endedAt: new Date(7000).toISOString() });
});
