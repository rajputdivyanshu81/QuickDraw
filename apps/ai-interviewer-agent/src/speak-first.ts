import type { Work } from './workspace.js';

/** Why the AI speaks without being spoken to: the board changed, nothing happens, or still nothing changed since it asked because of that. */
export type Reason = 'change' | 'quiet' | 'stuck';

const LOOK_MS = 1_000;
const CHANGE_QUIET_MS = 8_000;
const QUIET_MS = 2 * 60_000;
/** Whoever draws a lot would hear a question about every box. */
const CHANGE_GAP_MS = 60_000;
/** After this many offers without a reaction it waits. */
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
  speak(reason: Reason): void;
  /** Stops an offer of which nobody has heard a word yet. Returns whether there was one. */
  takeBack(): boolean;
}

interface Offered {
  /** Questions about a change since the person last spoke. */
  unspoken: number;
  /** The last question about a change was about this board. If it was cut off, it is not asked again. */
  board?: string;
  /** All of the work, when it last spoke because nothing happened. */
  work?: string;
}

/** Decides when the AI speaks first. Code never causes a question, because people stop to think while they write it. */
export class SpeakFirst {
  private quietSince = Date.now();
  private last?: Work;
  /** Offers since the person last did or said something. */
  private unanswered = 0;
  private askedAt = -Infinity;
  private offered: Offered = { unspoken: 0 };
  private before = this.offered;
  private readonly timer = setInterval(() => this.look(), LOOK_MS);

  constructor(private readonly call: Call) {}

  stop(): void {
    clearInterval(this.timer);
  }

  received(work: Work): void {
    // The number starts again when the page is loaded again
    const didSomething = work.activity !== this.last?.activity;
    if (didSomething) {
      this.unanswered = 0;
      // They go on, or somebody else speaks. An offer that nobody heard does not count.
      if (this.call.takeBack()) this.offered = this.before;
    }
    if (didSomething || work.diagram !== this.last?.diagram) this.quietSince = Date.now();
    this.last = work;
  }

  personSpoke(): void {
    this.unanswered = 0;
    // Only words answer a question. Somebody who goes on drawing without a word may not want to talk.
    this.offered = { ...this.offered, unspoken: 0 };
    this.quietSince = Date.now();
  }

  private look(): void {
    const work = this.call.work(), now = Date.now();
    const mayStart = !!work && !work.isOld && !work.stage?.paused && (work.inCall || !this.call.isInterview) && this.call.mayTalk();
    if (!mayStart || this.call.isBusy()) {
      this.quietSince = now;
      return;
    }
    if (this.unanswered >= MAX_UNANSWERED) return;
    const quiet = now - this.quietSince, { unspoken, board } = this.offered;
    if (quiet >= CHANGE_QUIET_MS && unspoken < MAX_UNANSWERED && now - this.askedAt >= CHANGE_GAP_MS && work.diagram !== board && this.call.isNew(work.diagram)) {
      this.askedAt = now;
      this.speak('change', { unspoken: unspoken + 1, board: work.diagram });
    } else if (quiet >= QUIET_MS) {
      const all = [work.diagram, work.code, work.notes].join('\n');
      this.speak(all === this.offered.work ? 'stuck' : 'quiet', { work: all });
    }
  }

  private speak(reason: Reason, about: Partial<Offered>): void {
    this.before = this.offered;
    this.offered = { ...this.offered, ...about };
    this.unanswered++;
    this.quietSince = Date.now();
    this.call.speak(reason);
  }
}
