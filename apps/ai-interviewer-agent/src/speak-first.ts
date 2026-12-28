import type { Work } from './workspace.js';

/** Why the AI speaks without being spoken to: the board changed, or nothing happens. */
export type Reason = 'change' | 'quiet';

const LOOK_MS = 1_000;
const QUIET_MS = { change: 8_000, quiet: 2 * 60_000 };
/** Whoever draws a lot would hear a question about every box. */
const CHANGE_GAP_MS = 60_000;
/** After this many without a reaction it waits. */
const MAX_UNANSWERED = 2;

export interface Call {
  isInterview: boolean;
  /** The newest work of the person. */
  work(): Work | undefined;
  /** Whether this board is another one than when the AI last spoke. */
  isNew(board: string): boolean;
  /** False before the greeting, during a pause, after the goodbye, and while the AI of the key does not answer. */
  mayTalk(): boolean;
  /** Somebody speaks, or the AI thinks of an answer. */
  isBusy(): boolean;
  /** `times`: how often it spoke for this reason before. */
  speak(reason: Reason, times: number): void;
}

/** Decides when the AI speaks first. Code never causes a question, because people stop to think while they write it. */
export class SpeakFirst {
  private quietSince = Date.now();
  private last?: Work;
  private readonly times = { change: 0, quiet: 0 };
  private readonly unanswered = { change: 0, quiet: 0 };
  /** The last question about a change. If it was cut off, it is not asked again. */
  private asked: { board?: string; at: number } = { at: -Infinity };
  private readonly timer = setInterval(() => this.look(), LOOK_MS);

  constructor(private readonly call: Call) {}

  stop(): void {
    clearInterval(this.timer);
  }

  received(work: Work): void {
    // The number starts again when the page is loaded again
    const didSomething = work.activity !== this.last?.activity;
    if (didSomething) this.unanswered.quiet = 0;
    if (didSomething || work.diagram !== this.last?.diagram) this.quietSince = Date.now();
    this.last = work;
  }

  /** Only words answer a question. Somebody who goes on drawing may not want to talk. */
  personSpoke(): void {
    this.unanswered.change = this.unanswered.quiet = 0;
    this.quietSince = Date.now();
  }

  private look(): void {
    const work = this.call.work(), now = Date.now();
    const mayStart = !!work && !work.isOld && !work.stage?.paused && (work.inCall || !this.call.isInterview) && this.call.mayTalk();
    if (!mayStart || this.call.isBusy()) {
      this.quietSince = now;
      return;
    }
    const mayStartFor = (reason: Reason) => now - this.quietSince >= QUIET_MS[reason] && this.unanswered[reason] < MAX_UNANSWERED;
    if (mayStartFor('change') && now - this.asked.at >= CHANGE_GAP_MS && work.diagram !== this.asked.board && this.call.isNew(work.diagram)) {
      this.asked = { board: work.diagram, at: now };
      this.speak('change');
    } else if (mayStartFor('quiet')) this.speak('quiet');
  }

  private speak(reason: Reason): void {
    this.quietSince = Date.now();
    this.unanswered[reason]++;
    this.call.speak(reason, this.times[reason]++);
  }
}
