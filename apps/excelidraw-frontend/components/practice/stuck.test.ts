// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QUIET_MS, READ_MS, createStuckWatch, type Stuck } from "./stuck";

let watch: ReturnType<typeof createStuckWatch>;
const onStuck = vi.fn<(why: Stuck) => void>();
const wait = (ms: number) => vi.advanceTimersByTime(ms);
const fail = (times = 1) => { for (let i = 0; i < times; i++) watch.ran(false, false); };
const setHidden = (hidden: boolean) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    watch.viewChanged();
};
/** What a hint that came by itself does. */
const hint = () => { watch.asking(); watch.came(true); };

beforeEach(() => {
    vi.useFakeTimers();
    onStuck.mockReset();
    watch = createStuckWatch(onStuck);
    watch.start();
});
afterEach(() => {
    watch.stop();
    Reflect.deleteProperty(document, "hidden");
    vi.useRealTimers();
});

it("3 quiet minutes are a reason, and everything they do starts them again", () => {
    wait(QUIET_MS - 1);
    expect(onStuck).not.toHaveBeenCalled();
    watch.didSomething();
    wait(QUIET_MS - 1);
    watch.codeChanged();
    wait(QUIET_MS - 1);
    expect(onStuck).not.toHaveBeenCalled();
    wait(1);
    expect(onStuck.mock.calls).toEqual([["quiet"]]);
});

it("a key sets no timer of its own", () => {
    const set = vi.spyOn(globalThis, "setTimeout");
    for (let i = 0; i < 500; i++) watch.didSomething();
    expect(set).not.toHaveBeenCalled();
});

it("every third failed run in a row is a reason, some seconds later", () => {
    fail(2);
    wait(READ_MS);
    expect(onStuck).not.toHaveBeenCalled();
    fail();
    wait(READ_MS - 1);
    expect(onStuck).not.toHaveBeenCalled();
    wait(1);
    expect(onStuck.mock.calls).toEqual([["failed"]]);

    hint();
    fail(2);
    wait(READ_MS);
    expect(onStuck).toHaveBeenCalledTimes(1);
    fail();
    wait(READ_MS);
    expect(onStuck.mock.calls).toEqual([["failed"], ["failed"]]);
});

it("a run that worked begins the count again, and one that nobody can judge changes nothing", () => {
    fail(2);
    watch.ran(true, false);
    fail(2);
    watch.ran(null, false);
    wait(READ_MS);
    expect(onStuck).not.toHaveBeenCalled();
    fail();
    wait(READ_MS);
    expect(onStuck.mock.calls).toEqual([["failed"]]);
});

it("another failed run starts the seconds for reading again", () => {
    fail(3);
    wait(READ_MS - 1);
    fail();
    wait(READ_MS - 1);
    expect(onStuck).not.toHaveBeenCalled();
    wait(1);
    expect(onStuck.mock.calls).toEqual([["failed"]]);
});

it("somebody who goes on writing after three failed runs is not stuck", () => {
    fail(3);
    wait(READ_MS - 1);
    watch.codeChanged();
    wait(QUIET_MS - 1);
    expect(onStuck).not.toHaveBeenCalled();
    wait(1);
    expect(onStuck.mock.calls).toEqual([["quiet"]]);
});

it("runs that failed before it was turned on count too", () => {
    watch.stop();
    fail(2);
    watch.start();
    fail();
    wait(READ_MS);
    expect(onStuck.mock.calls).toEqual([["failed"]]);
});

it("after two hints without a reaction it waits until they do something", () => {
    for (let i = 1; i <= 2; i++) {
        wait(QUIET_MS);
        expect(onStuck).toHaveBeenCalledTimes(i);
        hint();
    }
    wait(10 * QUIET_MS);
    expect(onStuck).toHaveBeenCalledTimes(2);
    watch.didSomething();
    wait(QUIET_MS - 1);
    expect(onStuck).toHaveBeenCalledTimes(2);
    wait(1);
    expect(onStuck).toHaveBeenCalledTimes(3);
});

it("a hint that they asked for counts as a reaction", () => {
    wait(QUIET_MS);
    hint();
    watch.asking();
    watch.came(false);
    for (let i = 2; i <= 3; i++) {
        wait(QUIET_MS);
        expect(onStuck).toHaveBeenCalledTimes(i);
        hint();
    }
    wait(QUIET_MS);
    expect(onStuck).toHaveBeenCalledTimes(3);
});

it("a page that is not in view is never a reason, and coming back starts the time again", () => {
    wait(QUIET_MS - 1);
    setHidden(true);
    wait(10 * QUIET_MS);
    setHidden(false);
    wait(QUIET_MS - 1);
    expect(onStuck).not.toHaveBeenCalled();
    wait(1);
    expect(onStuck.mock.calls).toEqual([["quiet"]]);

    hint();
    fail(3);
    setHidden(true);
    wait(READ_MS);
    expect(onStuck).toHaveBeenCalledTimes(1);
    setHidden(false);
    wait(READ_MS);
    expect(onStuck.mock.calls).toEqual([["quiet"], ["failed"]]);
});

it("a computer that was asleep counts as coming back", () => {
    const now = vi.spyOn(Date, "now");
    const start = performance.now(), date = Date.now();
    // The clock went on by an hour, the timers did not
    now.mockImplementation(() => date + performance.now() - start + 3_600_000);
    wait(QUIET_MS);
    expect(onStuck).not.toHaveBeenCalled();
    wait(QUIET_MS);
    expect(onStuck.mock.calls).toEqual([["quiet"]]);
    now.mockRestore();
});

it("after all tests passed it stops, until a run fails or another file is open", () => {
    watch.ran(true, true);
    wait(QUIET_MS);
    // Run with the examples does not change that
    watch.ran(true, false);
    watch.didSomething();
    wait(QUIET_MS);
    expect(onStuck).not.toHaveBeenCalled();
    fail();
    wait(QUIET_MS);
    expect(onStuck).toHaveBeenCalledTimes(1);

    hint();
    watch.ran(true, true);
    watch.openedOther();
    wait(QUIET_MS);
    expect(onStuck).toHaveBeenCalledTimes(2);
    // Two runs that failed in the other language do not count
    hint();
    fail(2);
    watch.openedOther();
    fail();
    wait(READ_MS);
    expect(onStuck).toHaveBeenCalledTimes(2);
});

it("nothing is due while a hint is on its way, and after one that never came", () => {
    wait(QUIET_MS);
    watch.asking();
    fail(3);
    watch.didSomething();
    setHidden(true);
    setHidden(false);
    wait(10 * QUIET_MS);
    expect(onStuck).toHaveBeenCalledTimes(1);

    // The answer also speaks about the runs that failed meanwhile
    watch.came(false);
    wait(READ_MS);
    expect(onStuck).toHaveBeenCalledTimes(1);
    wait(QUIET_MS);
    expect(onStuck).toHaveBeenCalledTimes(2);

    watch.asking();
    watch.dropped();
    wait(QUIET_MS);
    expect(onStuck).toHaveBeenCalledTimes(3);
});

it("nothing comes after it was turned off", () => {
    fail(3);
    watch.stop();
    watch.didSomething();
    wait(QUIET_MS);
    expect(onStuck).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
});
