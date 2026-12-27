import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';

/** Someone in a room, as one server tells the others. Two windows of one person count once. */
export interface Person { userId: string, name: string, inCall: boolean }

/** Which shape was saved, and when that change arrived (ms). */
export interface ShapeChange { shapeId: string, at: number }

/** What one drawing server tells the others. They run the same code, so this is not checked again. */
export type BusMessage =
  /** For everyone in the room. `exceptUserId`: not for the windows of this person. */
  | { kind: 'event', payload: Record<string, unknown>, exceptUserId?: string, change?: ShapeChange }
  /** A drawing that is too long for Redis. The others read it from the database. */
  | { kind: 'stored', type: 'chat' | 'update_shape', chatId: number, change?: ShapeChange }
  /** The first person of this server came in. */
  | { kind: 'hello' }
  | { kind: 'people', people: Person[] }
  /** When the work of the candidate locks (ms). */
  | { kind: 'lock', at: number | null }
  /** Who may be in the room has changed. */
  | { kind: 'recheck' }
  | { kind: 'code', update: string }
  | { kind: 'code_cursor', clientId: number, clock: number, update: string | null }
  /** Someone opened the code here, and wants what was not saved yet. */
  | { kind: 'code_ask', stateVector: string }
  /** To all servers: an account was deleted. */
  | { kind: 'account', userId: string }
  /**
   * To all servers: since `since` (ms) this server may not have heard the others, nor they this one.
   * `rooms`: those it has open, and those where it said something in that time.
   */
  | { kind: 'missed', since: number, rooms: number[] }
  /** The answer: rooms where something happened here meanwhile, or where people still are. */
  | { kind: 'happened', rooms: number[] };

export interface BusEvents {
  /** `roomId` is null for a message to all servers. */
  message(roomId: number | null, from: string, message: BusMessage): void;
  /** The connection was lost and is back. Messages since `since` (ms) may be gone, in both directions. */
  missed(since: number): void;
}

/** Connects the drawing servers. With one server there is nothing to connect, and nothing here does anything. */
export interface Bus {
  readonly on: boolean;
  /** Connected to Redis now. */
  readonly up: boolean;
  /**
   * Listens to a room. True when this server did not listen yet when it was called: what was
   * read from the database before may be old by now, so read it again.
   */
  open(roomId: number): Promise<boolean>;
  /** Never throws. A message that does not get through is mended by `missed`. */
  send(roomId: number | null, message: BusMessage): void;
  /** Stops listening to rooms that nobody has opened for a while. */
  closeUnused(isInUse: (roomId: number) => boolean): number[];
  quit(): Promise<void>;
}

const NO_BUS: Bus = { on: false, up: false, open: async () => false, send: () => {}, closeUnused: () => [], quit: async () => {} };

/** Someone may still be on the way into a room when its last person leaves. Longer than any join takes. */
const UNUSED_MS = 3 * 60_000;
/** Without Redis the boards go on, so nobody waits long for it. */
const ANSWER_MS = 3_000;
/** A connection can hang without closing. Then only an answer that does not come shows it. */
const PING_MS = 10_000;
const ALL = 'quickdraw:all';
const PREFIX = 'quickdraw:room:';

interface Listening { ready: Promise<void>, done: boolean, usedAt: number }

export function createBus(url: string | undefined, events: BusEvents): Bus {
  if (!url?.trim()) return NO_BUS;

  const id = randomUUID();
  const options = {
    commandTimeout: ANSWER_MS,
    // What could not be sent now would come too late
    enableOfflineQueue: false,
    autoResubscribe: false,
    maxRetriesPerRequest: 0,
    retryStrategy: (times: number) => Math.min(200 * times, 3_000)
  };
  // A connection that listens cannot do anything else
  const speaker = new Redis(url.trim(), options);
  const listener = new Redis(url.trim(), options);

  const rooms = new Map<number, Listening>();
  let stopped = false;
  let missed = false;
  /** When both connections last answered. */
  let fineAt = Date.now();

  function listen(roomId: number): Listening {
    const entry: Listening = { ready: Promise.resolve(), done: false, usedAt: Date.now() };
    rooms.set(roomId, entry);
    if (listener.status !== 'ready') {
      // ioredis would send it too early, and then cannot finish connecting. `catchUp` listens to it.
      missed = true;
      return entry;
    }
    entry.ready = listener.subscribe(PREFIX + roomId).then(
      () => { entry.done = true; },
      () => { missed = true; } // `catchUp` listens to it again
    );
    return entry;
  }

  /**
   * Ends a connection that does not answer. It connects again by itself, and 'close' says that something was missed.
   * Asked once at a time: the second failure could come late and end the new connection.
   */
  const asked = new Map<Redis, Promise<boolean>>();
  function answers(connection: Redis): Promise<boolean> {
    const answer = asked.get(connection) ?? connection.ping().then(() => true, () => {
      if (!stopped && connection.status === 'ready') connection.disconnect(true);
      return false;
    }).finally(() => asked.delete(connection));
    asked.set(connection, answer);
    return answer;
  }

  /** Both connections work again: listens to everything, and only then says that something was missed. */
  let catchingUp = false;
  async function catchUp() {
    if (stopped || catchingUp || speaker.status !== 'ready' || listener.status !== 'ready') return;
    catchingUp = true;
    try {
      if (!await answers(speaker)) return;
      const all = [...rooms];
      await listener.subscribe(ALL, ...all.map(([roomId]) => PREFIX + roomId));
      for (const [, entry] of all) entry.done = true;
      if (missed) {
        missed = false;
        const since = fineAt;
        fineAt = Date.now();
        events.missed(since);
      }
    } catch (e) {
      missed = true;
      console.warn('Could not listen to the other servers:', e instanceof Error ? e.message : e);
    } finally {
      catchingUp = false;
    }
  }
  const retry = setInterval(() => { if (missed) void catchUp(); }, 5_000).unref();
  const pings = setInterval(async () => {
    if (speaker.status !== 'ready' || listener.status !== 'ready') return;
    const askedAt = Date.now();
    const both = await Promise.all([answers(speaker), answers(listener)]);
    if (both.every(Boolean) && !missed) fineAt = askedAt;
  }, PING_MS).unref();

  for (const connection of [speaker, listener]) {
    connection.on('ready', () => void catchUp());
    connection.on('close', () => {
      if (stopped) return;
      if (!missed) console.warn('Lost the connection to Redis. Other servers are not reached until it is back.');
      missed = true;
      if (connection === listener) for (const entry of rooms.values()) entry.done = false;
    });
    // Without a listener, one failure would end the whole process. 'close' says it already.
    connection.on('error', () => {});
  }

  listener.on('message', (channel: string, text: string) => {
    const roomId = channel === ALL ? null : Number(channel.slice(PREFIX.length));
    try {
      const { from, ...message } = JSON.parse(text) as BusMessage & { from: string };
      if (from !== id) events.message(roomId, from, message as BusMessage);
    } catch (e) {
      console.error('Could not use a message of another server:', e instanceof Error ? e.message : e);
    }
  });

  return {
    on: true,
    get up() { return speaker.status === 'ready' && listener.status === 'ready'; },
    async open(roomId) {
      const known = rooms.get(roomId);
      if (known?.done) {
        known.usedAt = Date.now();
        return false;
      }
      const entry = known ?? listen(roomId);
      entry.usedAt = Date.now();
      await entry.ready;
      return true;
    },
    send(roomId, message) {
      if (stopped) return;
      speaker.publish(roomId === null ? ALL : PREFIX + roomId, JSON.stringify({ ...message, from: id }))
        .catch(() => { missed = true; });
    },
    closeUnused(isInUse) {
      const unused = [...rooms].filter(([roomId, entry]) => !isInUse(roomId) && Date.now() - entry.usedAt > UNUSED_MS).map(([roomId]) => roomId);
      for (const roomId of unused) rooms.delete(roomId);
      if (unused.length) listener.unsubscribe(...unused.map(roomId => PREFIX + roomId)).catch(() => {});
      return unused;
    },
    async quit() {
      if (stopped) return;
      stopped = true;
      clearInterval(retry);
      clearInterval(pings);
      // What was just sent, such as that everyone here has left, goes first
      await speaker.quit().catch(() => {});
      speaker.disconnect();
      listener.disconnect();
    }
  };
}
