import { WebSocket } from 'ws';
import * as Y from 'yjs';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { z } from 'zod';
import type { prismaClient } from '@repo/db/client';
import type { BusMessage } from './bus';
import { MAX_CODE_BYTES } from '@repo/common/types';
import { CODE_LANGUAGE_INFO, DEFAULT_CODE_LANGUAGE, isCodeLanguage, starterFileName } from '@repo/common/code';

const SAVE_DELAY_MS = 2000;
/** While people keep typing, save at least this often. */
const SAVE_MAX_WAIT_MS = 10000;
const SAVE_RETRY_MAX_MS = 60000;

type Db = Pick<typeof prismaClient, 'codeDocument'>;

/**
 * Sent to the browser as `code_error`. `unavailable`: ask for a sync again.
 * The others mean the update was refused and later ones that build on it will be too.
 */
type Refusal = 'invalid' | 'too_large' | 'unavailable';

interface CodeClient {
  /** The room id or name this connection joined with. */
  key: string;
  /** Its latest cursor message, repeated to people who join later. */
  cursor?: { clientId: number; clock: number; update: string };
}

interface CodeRoom {
  roomId: number;
  doc: Y.Doc;
  /** Updates are tried here first: one that throws halfway has already changed the document. */
  trial: Y.Doc;
  /** Upper bound on the encoded size of `doc`. */
  size: number;
  clients: Map<WebSocket, CodeClient>;
  /** Cursors of people on other servers, by their Yjs id. */
  farCursors: Map<number, { clock: number; update: string; at: number }>;
  loading: Promise<void>;
  loaded: boolean;
  /** `updatedAt` of the row we last read or wrote; null when there is no row. */
  savedAt: Date | null;
  dirty: boolean;
  dirtySince: number;
  timer?: NodeJS.Timeout;
  /** Runs while there are edits that another server should save. */
  looking?: NodeJS.Timeout;
  /** Such edits came in after `looking` started. */
  moreFromOthers: boolean;
  saving?: Promise<void>;
  failures: number;
}

const yjsId = z.object({ client: z.number().int().nonnegative(), clock: z.number().int().nonnegative() });
/** A place inside a file. Anything looser can crash the cursor display of everyone else in the room. */
const position = z.object({
  type: yjsId,
  tname: z.null(),
  item: yjsId.nullable(),
  assoc: z.number().int().optional()
});
/** Editors put these colours straight into a style attribute, so only plain hex may pass. */
const CursorState = z.object({
  user: z.object({
    name: z.string().max(100),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    colorLight: z.string().regex(/^#[0-9a-f]{6,8}$/i)
  }),
  cursor: z.object({ anchor: position, head: position }).nullish()
}).strict().nullable();

/** The server that got an edit from a browser saves it, within 10 seconds. Later than that, we look if it did. */
const OTHERS_SAVE_MS = 15_000;

/** Marks what came from another server: it is not sent back, and that server saves it. */
const OTHER_SERVER = Symbol('other server');
/** Browsers repeat their cursor every 15 seconds. One that stopped belongs to a server that is gone. */
const CURSOR_MS = 35_000;

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const fromBase64 = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));

function newDoc(state?: Uint8Array): Y.Doc {
  const doc = new Y.Doc();
  doc.getMap('files');
  if (state) Y.applyUpdate(doc, state);
  return doc;
}

/**
 * The starter file. Every byte is fixed, so if a server stops before the first
 * save and seeds the room again, the two copies merge into one file.
 * Changing DEFAULT_CODE_LANGUAGE or its starter text requires a new SEED_CLIENT_ID.
 */
const SEED_CLIENT_ID = 1;
function starterState(): Uint8Array {
  const doc = newDoc();
  doc.clientID = SEED_CLIENT_ID;
  doc.transact(() => {
    const file = new Y.Map<unknown>();
    file.set('name', starterFileName(DEFAULT_CODE_LANGUAGE));
    file.set('language', DEFAULT_CODE_LANGUAGE);
    file.set('createdAt', 0);
    file.set('text', new Y.Text(CODE_LANGUAGE_INFO[DEFAULT_CODE_LANGUAGE].starter));
    doc.getMap('files').set('starter', file);
  });
  return Y.encodeStateAsUpdate(doc);
}

/** How y-protocols marks someone as gone: the same clock with a null state. */
function goneCursor(clientId: number, clock: number): string {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, 1);
  encoding.writeVarUint(encoder, clientId);
  encoding.writeVarUint(encoder, clock);
  encoding.writeVarString(encoder, 'null');
  return toBase64(encoding.toUint8Array(encoder));
}

/** True when an update refers to earlier edits we never received. */
const hasGaps = (doc: Y.Doc) => doc.store.pendingStructs !== null || doc.store.pendingDs !== null;

/** Checks the layout described in @repo/common/code. */
function isWellFormed(doc: Y.Doc): boolean {
  if ([...doc.share.keys()].some(name => name !== 'files')) return false;
  return [...doc.getMap('files').values()].every(file => {
    if (!(file instanceof Y.Map)) return false;
    const text = file.get('text');
    return typeof file.get('name') === 'string'
      && isCodeLanguage(file.get('language'))
      && typeof file.get('createdAt') === 'number'
      && text instanceof Y.Text
      && text.toDelta().every((part: { insert: unknown }) => typeof part.insert === 'string');
  });
}

function send(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function sendToRoom(room: CodeRoom, payload: Record<string, unknown>, except?: unknown) {
  for (const [ws, client] of room.clients) {
    if (ws !== except) send(ws, { ...payload, roomId: client.key });
  }
}

/**
 * Keeps the code of every open room in memory and saves it to CodeDocument.
 * Callers must check room access first. Connections are tracked here and not in
 * the server's `users` list, because that list only knows a person's newest tab.
 */
export class CodeRooms {
  private rooms = new Map<number, CodeRoom>();

  /** `share` sends to the other servers that have the room open. */
  constructor(private db: Db, private share: (roomId: number, message: BusMessage) => void = () => {}) {}

  get openCount() {
    return this.rooms.size;
  }

  /** Subscribes the connection and sends it whatever its document is missing. */
  async sync(ws: WebSocket, roomId: number, key: string, stateVector: string) {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = this.open(roomId);
      this.rooms.set(roomId, room);
    }
    room.clients.set(ws, { ...room.clients.get(ws), key });

    try {
      await room.loading;
    } catch {
      return send(ws, { type: 'code_error', roomId: key, reason: 'unavailable' });
    }
    if (!room.clients.has(ws)) return; // left while it was loading

    let update: Uint8Array;
    try {
      update = Y.encodeStateAsUpdate(room.doc, fromBase64(stateVector));
    } catch {
      return send(ws, { type: 'code_error', roomId: key, reason: 'invalid' });
    }
    send(ws, {
      type: 'code_sync',
      roomId: key,
      update: toBase64(update),
      stateVector: toBase64(Y.encodeStateVector(room.doc)),
      awareness: [
        ...[...room.clients].flatMap(([other, c]) => (other !== ws && c.cursor ? [c.cursor.update] : [])),
        ...[...room.farCursors.values()].filter(c => Date.now() - c.at < CURSOR_MS).map(c => c.update)
      ]
    });
  }

  /** The other server checked it already, when it came from the browser. */
  fromOtherServer(roomId: number, message: Extract<BusMessage, { kind: 'code' | 'code_cursor' | 'code_ask' }>) {
    const room = this.rooms.get(roomId);
    if (!room?.loaded) return; // while it loads, the answer to our own question brings it
    if (message.kind === 'code_ask') {
      this.share(roomId, { kind: 'code', update: toBase64(Y.encodeStateAsUpdate(room.doc, fromBase64(message.stateVector))) });
      for (const { cursor } of room.clients.values()) if (cursor) this.share(roomId, { kind: 'code_cursor', ...cursor });
      return;
    }
    if (message.kind === 'code_cursor') {
      const { clientId, clock, update } = message;
      if (update) room.farCursors.set(clientId, { clock, update, at: Date.now() });
      else if (!room.farCursors.delete(clientId)) return; // they are connected to this server by now
      sendToRoom(room, { type: 'code_awareness', update: update ?? goneCursor(clientId, clock) });
      return;
    }
    const update = fromBase64(message.update);
    Y.applyUpdate(room.trial, update);
    if (hasGaps(room.trial)) {
      // Something before it got lost. Code with a gap must never be saved, so ask for all of it.
      this.resetTrial(room);
      this.ask(room);
      return;
    }
    Y.applyUpdate(room.doc, update, OTHER_SERVER);
    room.size = Math.max(room.size, Y.encodeStateAsUpdate(room.doc).length);
  }

  private ask(room: CodeRoom) {
    this.share(room.roomId, { kind: 'code_ask', stateVector: toBase64(Y.encodeStateVector(room.doc)) });
  }

  private resetTrial(room: CodeRoom) {
    room.trial.destroy();
    room.trial = newDoc(Y.encodeStateAsUpdate(room.doc));
  }

  update(ws: WebSocket, roomId: number, key: string, update: string) {
    const room = this.rooms.get(roomId);
    const reason = room?.loaded && room.clients.has(ws)
      ? this.apply(room, fromBase64(update), ws)
      : 'unavailable';
    if (reason) {
      console.warn(`Refused code_update in room ${roomId}: ${reason}`);
      send(ws, { type: 'code_error', roomId: key, reason });
    }
  }

  /** Cursors are not stored. Anything unexpected is dropped. */
  awareness(ws: WebSocket, roomId: number, update: string) {
    const room = this.rooms.get(roomId);
    const client = room?.clients.get(ws);
    if (!room || !client) return;

    let clientId: number, clock: number, state: z.infer<typeof CursorState>;
    try {
      const decoder = decoding.createDecoder(fromBase64(update));
      if (decoding.readVarUint(decoder) !== 1) return; // a browser may only speak for itself
      clientId = decoding.readVarUint(decoder);
      clock = decoding.readVarUint(decoder);
      state = CursorState.parse(JSON.parse(decoding.readVarString(decoder)));
      if (decoding.hasContent(decoder)) return;
    } catch {
      return;
    }

    // After a reconnect the old connection may still be open; the new one takes over.
    for (const other of room.clients.values()) {
      if (other.cursor?.clientId === clientId) other.cursor = undefined;
    }
    room.farCursors.delete(clientId);
    client.cursor = state ? { clientId, clock, update } : undefined;
    sendToRoom(room, { type: 'code_awareness', update }, ws);
    this.share(roomId, { kind: 'code_cursor', clientId, clock, update: state ? update : null });
  }

  /** Forgets the connection in the room it joined as `key`, or in every room. */
  leave(ws: WebSocket, key?: string) {
    for (const room of this.rooms.values()) {
      const client = room.clients.get(ws);
      if (!client || (key !== undefined && client.key !== key)) continue;
      room.clients.delete(ws);
      if (client.cursor) {
        const { clientId, clock } = client.cursor;
        sendToRoom(room, { type: 'code_awareness', update: goneCursor(clientId, clock) });
        this.share(room.roomId, { kind: 'code_cursor', clientId, clock, update: null });
      }
      if (room.clients.size === 0) this.settle(room);
    }
  }

  /** After we did not hear the other servers for a while: takes in what they and the database have. */
  async refresh(roomId: number) {
    const room = this.rooms.get(roomId);
    if (!room?.loaded) return;
    this.ask(room);
    const row = await this.db.codeDocument.findUnique({ where: { roomId } });
    if (row && this.rooms.get(roomId) === room) this.merge(room, row.state, OTHER_SERVER);
  }

  /** Saves everything that is not saved yet. */
  async flush() {
    await Promise.all([...this.rooms.values()].map(async room => {
      if (room.looking) await this.lookIfSaved(room, Y.encodeStateAsUpdate(room.doc));
      for (let tries = 0; tries < 3; tries++) {
        await room.saving;
        if (!room.dirty) return;
        await this.save(room);
      }
    }));
  }

  private open(roomId: number): CodeRoom {
    const room: CodeRoom = {
      roomId,
      doc: newDoc(),
      trial: newDoc(),
      size: 0,
      clients: new Map(),
      farCursors: new Map(),
      loading: Promise.resolve(),
      loaded: false,
      savedAt: null,
      dirty: false,
      dirtySince: 0,
      moreFromOthers: false,
      failures: 0
    };
    room.loading = this.load(room);
    room.loading.catch(error => {
      // Never save a room we could not read: that would replace the stored code with nothing.
      console.error(`Could not load code for room ${roomId}:`, error);
      this.close(room);
    });
    return room;
  }

  private async load(room: CodeRoom) {
    const row = await this.db.codeDocument.findUnique({ where: { roomId: room.roomId } });
    this.merge(room, row ? row.state : starterState());
    if (hasGaps(room.doc)) throw new Error('Stored code is incomplete');
    room.savedAt = row?.updatedAt ?? null;
    room.loaded = true;

    room.doc.on('update', (update: Uint8Array, origin: unknown) => {
      const text = toBase64(update);
      sendToRoom(room, { type: 'code_update', update: text }, origin);
      if (origin === OTHER_SERVER) return this.lookLater(room);
      this.markDirty(room);
      this.share(room.roomId, { kind: 'code', update: text });
    });
    if (!row) this.markDirty(room);
    this.ask(room); // another server may hold edits that are not saved yet
    if (room.clients.size === 0) this.settle(room);
  }

  /**
   * The server that has to save an edit may stop before it does. Its browser sees that we have the edit and
   * does not send it again, so we would hold the only copy.
   */
  private lookLater(room: CodeRoom) {
    if (room.looking) {
      room.moreFromOthers = true;
      return;
    }
    room.moreFromOthers = false;
    const state = Y.encodeStateAsUpdate(room.doc);
    room.looking = setTimeout(() => void this.lookIfSaved(room, state), OTHERS_SAVE_MS);
  }

  /** Saves the code if the database does not have all of `state`. Never rejects. */
  private async lookIfSaved(room: CodeRoom, state: Uint8Array) {
    clearTimeout(room.looking);
    let saved = false;
    try {
      const row = await this.db.codeDocument.findUnique({ where: { roomId: room.roomId } });
      if (row) {
        const stored = newDoc(row.state);
        saved = true;
        stored.on('update', () => { saved = false; }); // only when there is something new in it
        Y.applyUpdate(stored, state);
        stored.destroy();
      }
    } catch (error) {
      console.error(`Could not look if the code of room ${room.roomId} is saved:`, error);
    }
    if (this.rooms.get(room.roomId) !== room) return;
    room.looking = undefined;
    if (!saved) this.markDirty(room);
    else if (room.moreFromOthers) this.lookLater(room);
    this.settle(room);
  }

  private merge(room: CodeRoom, state: Uint8Array, origin?: unknown) {
    Y.applyUpdate(room.trial, state);
    Y.applyUpdate(room.doc, state, origin);
    room.size = Y.encodeStateAsUpdate(room.doc).length;
  }

  private apply(room: CodeRoom, update: Uint8Array, from: WebSocket): Refusal | null {
    let reason: Refusal | null = null;
    let size = room.size + update.length;
    try {
      Y.applyUpdate(room.trial, update);
      if (size > MAX_CODE_BYTES) size = Y.encodeStateAsUpdate(room.trial).length;
      if (hasGaps(room.trial)) reason = 'unavailable';
      else if (size > MAX_CODE_BYTES) reason = 'too_large';
      else if (!isWellFormed(room.trial)) reason = 'invalid';
    } catch {
      reason = 'invalid';
    }
    if (reason) {
      this.resetTrial(room);
      return reason;
    }
    room.size = size;
    Y.applyUpdate(room.doc, update, from);
    return null;
  }

  private markDirty(room: CodeRoom) {
    if (!room.dirty) room.dirtySince = Date.now();
    room.dirty = true;
    if (room.failures > 0 && room.timer) return; // keep backing off
    const wait = Math.min(SAVE_DELAY_MS, room.dirtySince + SAVE_MAX_WAIT_MS - Date.now());
    this.schedule(room, Math.max(0, wait));
  }

  private schedule(room: CodeRoom, delay: number) {
    clearTimeout(room.timer);
    room.timer = setTimeout(() => void this.save(room), delay);
  }

  /** One save at a time per room. Never rejects. */
  private save(room: CodeRoom): Promise<void> {
    clearTimeout(room.timer);
    room.timer = undefined;
    if (!room.dirty && !room.saving) return Promise.resolve();
    room.saving ??= this.store(room)
      .then(
        () => { room.failures = 0; },
        error => {
          room.dirty = true;
          room.failures++;
          console.error(`Could not save code for room ${room.roomId}:`, error);
        }
      )
      .then(() => {
        room.saving = undefined;
        this.settle(room);
      });
    return room.saving;
  }

  /** Decides what happens after a save, or after the last person leaves. */
  private settle(room: CodeRoom) {
    if (!room.loaded || room.saving) return; // runs again when that finishes
    if (room.dirty) {
      if (room.failures > 0) {
        if (!room.timer) this.schedule(room, Math.min(SAVE_DELAY_MS * 2 ** room.failures, SAVE_RETRY_MAX_MS));
      } else if (room.clients.size === 0) {
        void this.save(room);
      } else if (!room.timer) {
        this.schedule(room, SAVE_DELAY_MS);
      }
    } else if (room.clients.size === 0 && !room.looking) {
      this.close(room);
    }
  }

  private close(room: CodeRoom) {
    clearTimeout(room.timer);
    clearTimeout(room.looking);
    if (this.rooms.get(room.roomId) === room) this.rooms.delete(room.roomId);
    room.doc.destroy();
    room.trial.destroy();
  }

  /**
   * Writes only over the version we last saw. During a deploy the old and the new
   * server can both hold a room; whoever saves second merges instead of overwriting.
   */
  private async store(room: CodeRoom) {
    const { roomId } = room;
    for (let tries = 0; tries < 5; tries++) {
      room.dirty = false;
      const state = Y.encodeStateAsUpdate(room.doc);
      const updatedAt = new Date(Math.max(Date.now(), (room.savedAt?.getTime() ?? 0) + 1));
      if (room.savedAt) {
        const { count } = await this.db.codeDocument.updateMany({
          where: { roomId, updatedAt: room.savedAt },
          data: { state, updatedAt }
        });
        if (count > 0) {
          room.savedAt = updatedAt;
          return;
        }
      } else {
        try {
          await this.db.codeDocument.create({ data: { roomId, state, updatedAt } });
          room.savedAt = updatedAt;
          return;
        } catch (error) {
          const code = (error as { code?: string }).code;
          if (code === 'P2003') return console.warn(`Room ${roomId} was deleted, dropped its code`);
          if (code !== 'P2002') throw error; // P2002: another server created the row first
        }
      }
      const row = await this.db.codeDocument.findUnique({ where: { roomId } });
      if (row) this.merge(room, row.state);
      room.savedAt = row?.updatedAt ?? null;
    }
    throw new Error('Another server keeps changing this code');
  }
}
