/** Without a key, a click or scrolling. */
export const QUIET_MS = 3 * 60_000;
/** So many runs in a row that failed. */
const FAILED_RUNS = 3;
/** After those they read the result first. */
export const READ_MS = 5_000;
/** After so many hints without a reaction it waits for the person. */
const MAX_IGNORED = 2;
/** A timer only comes this late when the computer was asleep. */
const ASLEEP_MS = 30_000;

/** Why somebody may be stuck. */
export type Stuck = "quiet" | "failed";

/** Watches somebody who practises alone, and says when they need a hint that they did not ask for. */
export function createStuckWatch(onStuck: (why: Stuck) => void) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isOn = false;
    /** While a hint is on its way. After an AI error it stays like this until one comes. */
    let isPaused = false;
    /** When they did something the last time, or got a hint. */
    let since = 0;
    /** Hints that came by themselves since then. */
    let ignored = 0;
    let failedRuns = 0;
    /** The failed run that a hint is due for. */
    let failedAt: number | null = null;
    let isSolved = false;

    /** When the next hint is due, or null while none may come. */
    const due = () => {
        if (!isOn || isPaused || document.hidden) return null;
        if (failedAt !== null) return failedAt + READ_MS;
        return isSolved || ignored >= MAX_IGNORED ? null : since + QUIET_MS;
    };
    const plan = () => {
        clearTimeout(timer);
        const at = due();
        if (at !== null) timer = setTimeout(check, at - Date.now(), at);
    };
    const check = (planned: number) => {
        if (Date.now() - planned > ASLEEP_MS) return comeBack();
        const at = due();
        // They did something meanwhile. That sets no timer, because there are a lot of keys.
        if (at === null || at > Date.now()) return plan();
        onStuck(failedAt === null ? "quiet" : "failed");
    };
    const comeBack = () => {
        since = Date.now();
        ignored = 0;
        if (failedAt !== null) failedAt = since;
        plan();
    };
    const didSomething = () => {
        since = Date.now();
        const hadStopped = ignored >= MAX_IGNORED;
        ignored = 0;
        if (hadStopped) plan();
    };
    const goOn = () => {
        isPaused = false;
        since = Date.now();
        failedAt = null;
        plan();
    };

    return {
        /** Runs that failed before it was turned on count too. */
        start() {
            isOn = true;
            ignored = 0;
            goOn();
        },
        stop() {
            isOn = false;
            plan();
        },
        didSomething,
        /** They have an idea of their own, so the hint about the failed runs does not come. */
        codeChanged() {
            failedAt = null;
            didSomething();
        },
        /** Another language is a new beginning. */
        openedOther() {
            failedRuns = 0;
            failedAt = null;
            isSolved = false;
            didSomething();
            plan();
        },
        /** `isRight` is null when nobody knows it. */
        ran(isRight: boolean | null, withAllTests: boolean) {
            if (isRight === null) return;
            if (isRight) {
                failedRuns = 0;
                failedAt = null;
                isSolved ||= withAllTests;
            } else {
                failedRuns++;
                isSolved = false;
                if (failedAt !== null || failedRuns % FAILED_RUNS === 0) failedAt = Date.now();
            }
            plan();
        },
        /** For the event visibilitychange. */
        viewChanged() {
            if (document.hidden) plan();
            else comeBack();
        },
        asking() {
            isPaused = true;
            plan();
        },
        /** There is a new hint. */
        came(byItself: boolean) {
            ignored = byItself ? ignored + 1 : 0;
            goOn();
        },
        /** The hint on its way came too late, and nobody saw it. */
        dropped: goOn
    };
}
