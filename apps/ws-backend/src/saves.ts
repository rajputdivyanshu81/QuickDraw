/** How long a change is tried again. A browser that brings it again by itself does so after this. */
export const TRY_FOR_MS = 60_000;
const FIRST_PAUSE_MS = 200;
const MAX_PAUSE_MS = 3_000;
/** All changes on the way together, while the database does not answer. One picture can be this large. */
const MAX_BYTES = 32 * 1024 * 1024;
/** A change that takes longer than this: perhaps the connection hangs, which is no error for a long time. */
const SLOW_MS = 2_000;
/** What a change needs beside its text. */
const EXTRA_BYTES = 2_048;

/** Not reached, too slow, closed the connection, no free connection, no transaction. */
const AWAY_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']);
/** What Prisma has no code for: PostgreSQL stops, starts, or has no place left, or the connection broke. */
const AWAY_TEXT = /\bE?(57P0[1-3]|53300|08\d{3})\b|terminating connection|server (has )?closed the connection|connection (was )?(closed|reset|refused)|error communicating|kind: (Closed|Io)|ConnectionReset|too many (clients|connections)/i;

/** The database could not be reached, so the same can work a moment later. Otherwise something is wrong with the data. */
export function isDatabaseAway(error: unknown): boolean {
  const { code, errorCode, name, message } = (error ?? {}) as { code?: unknown, errorCode?: unknown, name?: unknown, message?: unknown };
  const known = code ?? errorCode;
  if (typeof known === 'string' && AWAY_CODES.has(known)) return true;
  if (name === 'PrismaClientInitializationError') return true;
  // These repeat what was to be saved, and that can contain anything
  if (name === 'PrismaClientValidationError' || typeof known === 'string') return false;
  return typeof message === 'string' && AWAY_TEXT.test(message);
}

/** The pause after this many tries. Not the same for everyone, so that they do not all come back in one moment. */
export const pauseAfter = (tries: number) => Math.min(FIRST_PAUSE_MS * 2 ** (tries - 1), MAX_PAUSE_MS) * (0.8 + Math.random() * 0.4);

export interface Change {
  type: 'chat' | 'update_shape' | 'delete_shape' | 'group_message';
  /** The connection it came from. */
  from: object;
  size: number;
  /** The browser keeps it until we say that it is saved, and sends it again. */
  kept: boolean;
}
interface Waiting extends Change { at: number, overtaken: boolean, done: Promise<Outcome> }

/** `refused`: they may not change it, and that will not get better. */
export type Outcome = 'saved' | 'away' | 'refused';
/** `at`: when the change arrived (ms). `tries`: 1 for the first. */
export type Work = (at: number, tries: number) => Promise<'refused' | void>;

/**
 * Saves changes of drawings one after the other for each shape, and tries again while the database is away.
 * A try is never given up before it ends: it could still be carried out later, over something newer.
 */
export class Saves {
  private queues = new Map<unknown, Waiting[]>();
  /** All changes on the way, the oldest first. */
  private all = new Set<Waiting>();
  private bytes = 0;
  /** Changes that did not work the first time. */
  private failing = 0;
  private stopping = false;

  constructor(private readonly tryForMs = TRY_FOR_MS, private readonly maxBytes = MAX_BYTES) {}

  /** `key`: changes with the same one keep their order. Rejects when something is wrong with the change itself. */
  save(key: unknown, change: Change, work: Work): Promise<Outcome> {
    const size = change.size + EXTRA_BYTES;
    if (this.bytes + size > this.maxBytes && (this.failing > 0 || (change.kept && this.isSlow()))) return Promise.resolve('away');
    const queue = this.queues.get(key) ?? [];
    if (change.type === 'update_shape') {
      // Only by the same connection: another one may not be allowed to change anything
      for (const other of queue) if (other.type === 'update_shape' && other.from === change.from) other.overtaken = true;
    }
    const waiting: Waiting = { ...change, at: Date.now(), overtaken: false, done: Promise.resolve('saved') };
    const before = queue.at(-1)?.done;
    this.queues.set(key, queue);
    queue.push(waiting);
    this.all.add(waiting);
    this.bytes += size;
    return waiting.done = this.inTurn(waiting, before, work).finally(() => {
      this.all.delete(waiting);
      this.bytes -= size;
      queue.splice(queue.indexOf(waiting), 1);
      if (!queue.length) this.queues.delete(key);
    });
  }

  private isSlow() {
    const [oldest] = this.all;
    return !!oldest && Date.now() - oldest.at > SLOW_MS;
  }

  /** When the change of this shape that is being saved now arrived. */
  arrivedAt = (key: unknown): number | undefined => this.queues.get(key)?.[0]?.at;

  /** Another server saved a change of this shape that is from then. Older ones must not be saved over it. */
  overtake(key: unknown, at: number) {
    for (const waiting of this.queues.get(key) ?? []) if (waiting.at < at) waiting.overtaken = true;
  }

  /** From now on, browsers bring what is not saved to the next server. If we went on too, an old change could win. */
  stop() { this.stopping = true; }

  private async inTurn(waiting: Waiting, before: Promise<Outcome> | undefined, work: Work): Promise<Outcome> {
    // Without the shape before it, a change has nothing to change
    if (before && await before.catch(() => 'refused') === 'away' && (waiting.kept || !this.stopping)) return 'away';
    let failed = false;
    try {
      for (let tries = 1; ; tries++) {
        if (waiting.overtaken) return 'saved';
        try {
          return await work(waiting.at, tries) ?? 'saved';
        } catch (e) {
          if (!isDatabaseAway(e)) throw e;
          if (!failed) {
            failed = true;
            if (this.failing++ === 0) console.warn('The database does not answer. Trying to save again:', codeOf(e));
          }
          const pause = pauseAfter(tries);
          if ((this.stopping && waiting.kept) || Date.now() + pause - waiting.at > this.tryForMs) {
            console.error('Could not save a change, the database does not answer:', codeOf(e));
            return 'away';
          }
          await new Promise(resolve => setTimeout(resolve, pause));
          if (this.stopping && waiting.kept) return 'away';
        }
      }
    } finally {
      if (failed) this.failing--;
    }
  }
}

const codeOf = (e: unknown) => {
  const { code, errorCode, name } = e as { code?: string, errorCode?: string, name?: string };
  return code ?? errorCode ?? name;
};
