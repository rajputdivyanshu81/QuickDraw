/** What someone can choose. Real coding rounds are about this long. */
export const TIMER_MINUTES = [20, 30, 45] as const;

/**
 * One timer for each browser, kept there so that it survives a reload. It holds the moment of the
 * end and no countdown, because a sleeping computer or a hidden tab does not count.
 */
export interface PracticeTimer {
    minutes: number;
    /** In milliseconds since 1970. null while it is paused. */
    endsAt: number | null;
    /** Seconds left at the pause. */
    left: number;
    /** The sound was played, by this window or another one. */
    rang: boolean;
}

const KEY = "practice-timer";
/** Nobody needs to hear the next day that yesterday's time is up. */
const FORGET_AFTER_MS = 6 * 60 * 60_000;

export const startTimer = (minutes: number, now: number): PracticeTimer => ({ minutes, endsAt: now + minutes * 60_000, left: minutes * 60, rang: false });
export const secondsLeft = ({ endsAt, left }: PracticeTimer, now: number) => (endsAt === null ? left : Math.max(0, Math.ceil((endsAt - now) / 1000)));
export const pauseTimer = (timer: PracticeTimer, now: number): PracticeTimer => ({ ...timer, left: secondsLeft(timer, now), endsAt: null });
export const resumeTimer = (timer: PracticeTimer, now: number): PracticeTimer => ({ ...timer, endsAt: now + timer.left * 1000 });

export function parseTimer(text: string | null, now: number): PracticeTimer | null {
    try {
        const { minutes, endsAt, left, rang } = JSON.parse(text ?? "") as Record<string, unknown>;
        const most = Number(minutes) * 60;
        if (!(TIMER_MINUTES as readonly unknown[]).includes(minutes) || typeof left !== "number" || !(left > 0 && left <= most)) return null;
        // An end that is too far away comes from a clock that was put back
        if (endsAt !== null && !(typeof endsAt === "number" && endsAt - now <= most * 1000 && now - endsAt < FORGET_AFTER_MS)) return null;
        return { minutes: minutes as number, endsAt: endsAt as number | null, left, rang: rang === true };
    } catch {
        return null;
    }
}

export function loadTimer(): PracticeTimer | null {
    try {
        return parseTimer(localStorage.getItem(KEY), Date.now());
    } catch {
        return null;
    }
}

export function saveTimer(timer: PracticeTimer | null) {
    try {
        if (timer) localStorage.setItem(KEY, JSON.stringify(timer));
        else localStorage.removeItem(KEY);
    } catch { /* without storage it still runs in this window */ }
}

/** Calls back when another window changes the timer. */
export function watchTimer(onChange: () => void) {
    const listener = (e: StorageEvent) => { if (e.key === KEY || e.key === null) onChange(); };
    window.addEventListener("storage", listener);
    return () => window.removeEventListener("storage", listener);
}
