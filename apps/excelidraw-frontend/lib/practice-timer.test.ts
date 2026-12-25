import { expect, it } from "vitest";
import { parseTimer, pauseTimer, resumeTimer, secondsLeft, startTimer } from "./practice-timer";

const NOW = 1_800_000_000_000, MINUTE = 60_000;

it("counts towards a moment, and a pause keeps what was left", () => {
    const timer = startTimer(20, NOW);
    expect(secondsLeft(timer, NOW + 5 * MINUTE + 400)).toBe(15 * 60);
    expect(secondsLeft(timer, NOW + 60 * MINUTE)).toBe(0);
    const paused = pauseTimer(timer, NOW + 5 * MINUTE);
    expect(secondsLeft(paused, NOW + 500 * MINUTE)).toBe(15 * 60);
    expect(secondsLeft(resumeTimer(paused, NOW + 500 * MINUTE), NOW + 501 * MINUTE)).toBe(14 * 60);
});

it("comes back after a reload, also when it ended meanwhile, but not the next day", () => {
    const text = JSON.stringify(startTimer(30, NOW));
    expect(parseTimer(text, NOW + 10 * MINUTE)).toEqual(startTimer(30, NOW));
    expect(parseTimer(text, NOW + 50 * MINUTE)).not.toBeNull();
    expect(parseTimer(text, NOW + 24 * 60 * MINUTE)).toBeNull();
    const paused = pauseTimer(startTimer(30, NOW), NOW);
    expect(parseTimer(JSON.stringify(paused), NOW + 72 * 60 * MINUTE)).toEqual(paused);
});

it.each([null, "", "null", "[]", "{", '{"minutes":20}', JSON.stringify({ ...startTimer(20, NOW), minutes: 999 }), JSON.stringify({ ...startTimer(20, NOW), left: -1 }), JSON.stringify(startTimer(20, NOW + 60 * MINUTE))])("ignores %s", (text) => {
    expect(parseTimer(text, NOW)).toBeNull();
});
