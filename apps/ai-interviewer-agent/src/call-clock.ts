/** It says that the time is almost over this long before the end. */
export const WARN_MS = 2 * 60_000;
/** Enough to say goodbye. */
export const GOODBYE_MS = 12_000;

interface Steps {
  warn(): void;
  goodbye(): void;
  end(): void;
}

/** Does something at the right moments before the end of a call. */
export class CallClock {
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private readonly steps: Steps) {}

  /** `endsAt` in milliseconds. A new moment replaces the old one. */
  set(endsAt: number): void {
    this.stop();
    const left = endsAt - Date.now();
    const before = (ms: number, step: () => void) => this.timers.push(setTimeout(step, left - ms));
    // In a shorter call the warning would come right after the greeting
    if (left > WARN_MS + 30_000) before(WARN_MS, this.steps.warn);
    if (left > GOODBYE_MS) before(GOODBYE_MS, this.steps.goodbye);
    before(0, this.steps.end);
  }

  stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}
