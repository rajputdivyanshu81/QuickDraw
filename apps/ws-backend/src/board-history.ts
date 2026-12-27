import path from 'node:path';
import { Worker } from 'node:worker_threads';

/** All that is written down. Nobody can see here who drew, or what (ADR 048). */
export interface DrawingEvent { room: number, kind: 'shape_added' | 'shape_changed' | 'shape_deleted', at: number }

/** What the thread that talks to Kafka gets. */
export interface KafkaSettings { brokers: string[], login: { username: string, password: string } | null }

/** Writes to Kafka when something happened on which board. Without KAFKA_BROKERS nothing here does anything. */
export interface BoardHistory {
  /** Never throws, and nothing waits for it. Only for what is saved already. */
  add(room: number, kind: DrawingEvent['kind']): void;
  /** How many events were thrown away. */
  readonly lost: number;
  /** Sends what still waits, for `limit` ms at most. */
  stop(limit: number): Promise<void>;
}

const NO_HISTORY: BoardHistory = { add: () => {}, lost: 0, stop: async () => {} };

const LIMITS = {
  /** New events are thrown away when so many wait. */
  waiting: 20_000,
  batch: 1_000,
  collectMs: 500,
  retryMs: 5_000,
  /** Longer than the limits in board-history-sender.mts. Then the thread hangs, and a new one starts. */
  answerMs: 20_000
};

/** Once the server stops there is no time for the long pause. */
const LAST_RETRY_MS = 250;

// From the source, in development and in tests, Node reads the .mts file itself
const SENDER = path.join(__dirname, `board-history-sender.${__filename.endsWith('.ts') ? 'mts' : 'mjs'}`);

/** Throws when the settings make no sense. The messages have no values and no quotes: the log would leave those out. */
function readSettings(env: NodeJS.ProcessEnv): KafkaSettings | null {
  const setting = (name: string) => env[name]?.trim() || undefined;
  const list = setting('KAFKA_BROKERS'), username = setting('KAFKA_USERNAME'), password = setting('KAFKA_PASSWORD');
  if (!list) return null;
  const brokers = list.split(',').map(broker => broker.trim());
  const isAddress = (broker: string) => /^[a-z0-9._-]+:\d+$/i.test(broker) && Number(broker.split(':')[1]) >= 1 && Number(broker.split(':')[1]) <= 65_535;
  if (!brokers.every(isAddress)) throw new Error('KAFKA_BROKERS is wrong. Write host:port, with commas between several.');
  if (!username !== !password) throw new Error('Set both KAFKA_USERNAME and KAFKA_PASSWORD, or none of them.');
  return { brokers, login: username && password ? { username, password } : null };
}

const codeOf = (e: unknown) => String((e as { code?: unknown } | null)?.code ?? (e instanceof Error ? e.name : 'unknown'));

export function createBoardHistory(env: NodeJS.ProcessEnv, limits = LIMITS): BoardHistory {
  const settings = readSettings(env);
  if (!settings) return NO_HISTORY;

  /** The oldest first. A batch stays at the front until Kafka has it. */
  const waiting: DrawingEvent[] = [];
  let onTheWay = 0;
  let lost = 0;
  let thread: Worker | undefined;
  /** The pause before the next batch, or the time that this one has for an answer. */
  let timer: NodeJS.Timeout | undefined;
  let kafkaTakesIt: boolean | undefined;
  let stopped = false;
  /** Set while the server stops. */
  let allSent: (() => void) | undefined;

  // A thread of its own, because some odd answers of a broker end in an error that nobody can catch
  function startThread(): Worker {
    const worker = new Worker(SENDER, { workerData: settings, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 64 } });
    const ended = (problem: string) => {
      if (worker !== thread) return;
      thread = undefined;
      if (onTheWay) answered(problem);
    };
    worker.on('message', (problem: string | null) => { if (worker === thread) answered(problem); });
    worker.on('error', e => ended(codeOf(e)));
    worker.on('exit', () => ended('the thread ended'));
    worker.unref();
    return worker;
  }

  function endThread() {
    void thread?.terminate();
    thread = undefined;
  }

  function send() {
    onTheWay = Math.min(waiting.length, limits.batch);
    timer = setTimeout(() => {
      endThread();
      answered('no answer');
    }, limits.answerMs).unref();
    try {
      thread ??= startThread();
      thread.postMessage(waiting.slice(0, onTheWay));
    } catch (e) {
      answered(codeOf(e));
    }
  }

  function answered(problem: string | null) {
    clearTimeout(timer);
    timer = undefined;
    if (!problem) waiting.splice(0, onTheWay);
    onTheWay = 0;
    if (kafkaTakesIt !== !problem) {
      kafkaTakesIt = !problem;
      if (problem) console.warn(`Kafka does not take the history of the boards (${problem}). Drawings are not affected.`);
      else console.log('Kafka takes the history of the boards.');
    }
    if (!waiting.length) return allSent?.();
    const pause = problem ? (allSent ? LAST_RETRY_MS : limits.retryMs) : allSent || waiting.length >= limits.batch ? 0 : limits.collectMs;
    timer = setTimeout(send, pause).unref();
  }

  // Now and not with the first drawing, so that it is ready by then
  thread = startThread();

  return {
    add(room, kind) {
      if (stopped || waiting.length >= limits.waiting) {
        lost++;
        return;
      }
      waiting.push({ room, kind, at: Date.now() });
      timer ??= setTimeout(send, limits.collectMs).unref();
    },
    get lost() { return lost; },
    async stop(limit) {
      if (waiting.length) {
        let end: NodeJS.Timeout | undefined;
        await new Promise<void>(done => {
          // Without unref: nothing else may be left that keeps the process running
          end = setTimeout(done, limit);
          allSent = done;
          if (!onTheWay) {
            clearTimeout(timer);
            send();
          }
        });
        clearTimeout(end);
      }
      stopped = true;
      clearTimeout(timer);
      endThread();
      if (!waiting.length) return;
      lost += waiting.length;
      console.warn(`${waiting.length} events of the history of the boards were still waiting for Kafka when the server stopped.`);
      waiting.length = 0;
    }
  };
}
