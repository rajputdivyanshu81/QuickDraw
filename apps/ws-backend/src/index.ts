import { createServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import { prismaClient } from '@repo/db/client';
import { accessTo, getRoomAccess, parseRoomKey, type RoomAccess } from '@repo/db/access';
import { loginLeewayMs } from '@repo/db/login';
import { newShareKey } from '@repo/db/share-key';
import { AccountDeletedError, DELETED_ACCOUNT, holdAccount, syncUser } from "@repo/db/user-sync";
import { candidatePhase, canControlInterview, interviewTimes, loadCandidatePhase, workLocksAt } from '@repo/db/interview-access';
import { ClientMessageSchema, type ClientMessage } from '@repo/common/types';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { MAX_MESSAGE_BYTES } from '@repo/common/limits';
import { CodeRooms } from './code-rooms';

const port = Number(process.env.PORT) || 8080;
// Plain HTTP is only for /health: the site and the daytime bot call it to wake the server. No database, no details.
export const server = createServer((req, res) => {
  if (req.url?.split('?')[0] !== '/health' || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(426, { 'Content-Type': 'text/plain' }).end('Upgrade Required');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }).end('{"status":"ok"}');
});
export const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
server.listen(port);

console.log("WebSocket Server starting...");
console.log("CLERK_SECRET_KEY present:", !!process.env.CLERK_SECRET_KEY);
console.log("DATABASE_URL present:", !!process.env.DATABASE_URL);

interface User {
  ws: WebSocket,
  /** Rooms this connection was let into: room id -> the id or slug it joined with. */
  rooms: Map<number, string>,
  userId: string,
  name: string,
  /** Rooms where this window is in the video call. */
  inCall: Set<number>,
  /** Takes in what this person may do in the room now, and closes it for this window if that is nothing. */
  recheck(roomId: number, now: Promise<RoomAccess>): Promise<void>
}

/** One entry per open window. The same person may have several. */
const users: User[] = [];

// A laptop that lost its network never says goodbye.
const HEARTBEAT_MS = 30_000;
const silent = new WeakSet<WebSocket>();
/** The database may have to wake up first. */
const LOGIN_LIMIT_MS = 90_000;
const heartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (silent.has(client)) { client.terminate(); continue; }
    silent.add(client);
    client.ping();
  }
}, HEARTBEAT_MS);
heartbeat.unref();
wss.on('close', () => { clearInterval(heartbeat); clearInterval(recheckTimer); server.close(); });

/** `finished`: a candidate after the interview. Their access to the scorecard and recordings stays. */
type Entry = RoomAccess | { status: 'finished' };

const codeRooms = new CodeRooms(prismaClient);

/** When the work locks (ms), for interviews a candidate has open. After that they may only look. */
const workLocks = new Map<number, number>();
const WORK_EVENTS: readonly ClientMessage["type"][] = ["chat", "update_shape", "delete_shape", "code_update"];

function setWorkLock(roomId: number, at: Date | null) {
  if (at) workLocks.set(roomId, at.getTime());
  else workLocks.delete(roomId);
}

/** Connections whose login is still being checked. The WebSocket server does not know them yet. */
const waiting = new Set<Duplex>();

/** Rooms where something happened since the last look at who may be there. Nothing leaks out of a quiet room. */
const busyRooms = new Set<number>();
const RECHECK_MS = 60_000;
const ROOMS_AT_ONCE = 200;

/** Looks up everyone who is in these rooms again, with one query. */
async function recheckRooms(roomIds: number[]) {
  const inside = users.flatMap(user => roomIds.filter(id => user.rooms.has(id)).map(roomId => ({ user, roomId })));
  if (!inside.length) return;
  const query = prismaClient.room.findMany({
    where: { id: { in: [...new Set(inside.map(i => i.roomId))] } },
    select: {
      id: true, adminId: true, visibility: true, shareKey: true,
      members: { where: { userId: { in: [...new Set(inside.map(i => i.user.userId))] } }, select: { userId: true, role: true } }
    }
  });
  const rooms = query.then(rows => new Map(rows.map(row => [row.id, row])));
  await Promise.all(inside.map(async ({ user, roomId }) => {
    const now = rooms.then(all => {
      const room = all.get(roomId);
      return accessTo(room, user.userId, room?.members.find(m => m.userId === user.userId));
    });
    await Promise.all([user.recheck(roomId, now), now]); // `now` too: nobody waits for it if they just left
  }));
}

/**
 * Someone who was removed must lose the room also when the browser that removed them never told us.
 * Only for busy rooms, so that a forgotten tab does not keep the database awake.
 */
export async function recheckBusyRooms() {
  const rooms = [...busyRooms];
  busyRooms.clear();
  for (let i = 0; i < rooms.length; i += ROOMS_AT_ONCE) {
    const some = rooms.slice(i, i + ROOMS_AT_ONCE);
    await recheckRooms(some).catch(e => {
      console.warn("Could not check who may be in the open rooms:", e?.code ?? e);
      some.forEach(id => busyRooms.add(id)); // again next time. Until then they stay.
    });
  }
}
const recheckTimer = setInterval(() => void recheckBusyRooms(), RECHECK_MS);
recheckTimer.unref();

let stopping: Promise<void> | undefined;
/** Disconnects everyone and saves code that is still only in memory. */
export function shutdown(): Promise<void> {
  stopping ??= (async () => {
    server.close();
    wss.close();
    for (const socket of waiting) socket.destroy();
    for (const client of wss.clients) client.close(1001);
    await Promise.race([codeRooms.flush(), new Promise(done => setTimeout(done, 10000).unref())]);
  })();
  return stopping;
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void shutdown().finally(() => process.exit(0)));
}

const interviewState = {
  stage: true, stageEndsAt: true, startedAt: true, endedAt: true, aiEnabled: true, revealedHints: true, pausedSeconds: true
} as const;

/** Sends to everyone in the room. Each client gets back the room key it joined with. */
function broadcast(roomId: number, payload: Record<string, unknown>, except?: WebSocket, exceptUserId?: string) {
  for (const user of users) {
    const key = user.rooms.get(roomId);
    if (key === undefined || user.ws === except || user.userId === exceptUserId) continue;
    user.ws.send(JSON.stringify({ ...payload, roomId: key }));
  }
}

/** Who is in the room's video call. Someone with two windows in it counts once. */
function peopleInCall(roomId: number) {
  const people = new Map<string, { userId: string, name: string }>();
  for (const { inCall, rooms, userId, name } of users) {
    if (inCall.has(roomId) && rooms.has(roomId) && !people.has(userId)) people.set(userId, { userId, name });
  }
  return [...people.values()];
}

/** Makes a change to who is in the call, and tells the room if that changed the list. */
function changeCall(roomId: number, change: () => void): boolean {
  const list = () => JSON.stringify(peopleInCall(roomId).map(p => p.userId).sort());
  const before = list();
  change();
  if (list() === before) return false;
  broadcast(roomId, { type: "call_people", people: peopleInCall(roomId) });
  return true;
}

function tellOthers(roomId: number, user: User) {
  const key = user.rooms.get(roomId);
  if (key === undefined) return;
  // Someone with two windows counts once
  const people = new Set(users.filter(u => u.rooms.has(roomId)).map(u => u.userId));
  user.ws.send(JSON.stringify({ type: "room_people", roomId: key, others: people.size - 1 }));
}

/** Makes a change to who is in the room. If a person came or went, everyone gets the new number. */
function changeRoom(roomId: number, { userId }: User, change: () => void) {
  const isHere = () => users.some(u => u.userId === userId && u.rooms.has(roomId));
  const before = isHere();
  change();
  if (isHere() !== before) users.forEach(u => tellOthers(roomId, u));
}

/** Closes a room for everyone who has it open, if it is not in the database any more. */
async function closeIfDeleted(key: string) {
  const inside = users.filter(u => [...u.rooms].some(([id, joinedAs]) => String(id) === key || joinedAs === key));
  const roomId = inside[0] && [...inside[0].rooms].find(([id, joinedAs]) => String(id) === key || joinedAs === key)?.[0];
  if (roomId === undefined || await prismaClient.room.findUnique({ where: { id: roomId }, select: { id: true } })) return;
  await recheckRooms([roomId]);
}

/**
 * After an account was deleted: closes its windows, and the rooms that went with it for everyone else.
 * Its browser asks for this by trying to connect once more. In case it does not, we look every minute.
 */
let roomsMayBeGone = false;
async function closeAccount(userId: string) {
  for (const user of users.filter(u => u.userId === userId)) {
    for (const key of user.rooms.values()) user.ws.send(JSON.stringify({ type: "room_denied", roomId: key, reason: "account" }));
    user.ws.close(1008);
  }
  roomsMayBeGone = true;
  await closeGoneRooms();
}

/** If the database does not answer, the next look tries again. The owner is not connected any more by then. */
async function closeGoneRooms() {
  roomsMayBeGone = false;
  try {
    await closeOpenRoomsThatAreGone();
  } catch (e) {
    roomsMayBeGone = true;
    throw e;
  }
}

async function closeOpenRoomsThatAreGone() {
  const open = [...new Set(users.flatMap(u => [...u.rooms.keys()]))];
  if (!open.length) return;
  const found = await prismaClient.room.findMany({ where: { id: { in: open } }, select: { id: true } });
  const gone = open.filter(id => !found.some(room => room.id === id));
  await recheckRooms(gone);
}

export async function closeDeletedAccounts() {
  const ids = [...new Set(users.map(u => u.userId))];
  if (!ids.length) return;
  const deleted = await prismaClient.user.findMany({ where: { id: { in: ids }, password: DELETED_ACCOUNT }, select: { id: true } });
  for (const { id } of deleted) await closeAccount(id);
  if (roomsMayBeGone) await closeGoneRooms();
}
setInterval(() => void closeDeletedAccounts().catch(e => console.warn("Could not look for deleted accounts:", e?.code ?? e)), 60_000).unref();

function leaveRoom(roomId: number, user: User) {
  changeRoom(roomId, user, () => changeCall(roomId, () => {
    user.rooms.delete(roomId);
    user.inCall.delete(roomId);
  }));
}

interface Login { userId: string, email: string, name: string | null }

const nameOf = (id: string) => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }).users.getUser(id);

async function checkUser(token: string): Promise<Login | null> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    console.error("CRITICAL: CLERK_SECRET_KEY is missing in backend env!");
  }

  try {
    const decoded = await verifyToken(token, {
      secretKey: secretKey,
      clockSkewInMs: loginLeewayMs(),
    });
    return {
      userId: decoded.sub,
      email: (decoded as any).email || (decoded as any).email_address || `${decoded.sub}@clerk.com`,
      name: (decoded as any).name || (decoded as any).first_name || null
    };
  } catch (e: any) {
    console.error("WS Auth Failed:", e.message || e);
    // console.log("Token start:", token.substring(0, 10) + "..."); // Optional debug
    return null;
  }
}

/** Answers "no" instead of opening the WebSocket. */
function refuse(socket: Duplex, status: '401 Unauthorized' | '503 Service Unavailable') {
  if (!socket.writable) return;
  socket.once('finish', () => socket.destroy());
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/**
 * The WebSocket opens only after the login is checked. If we opened it first, the board would look
 * connected and send drawings that nobody saves: our host tells a browser up to 20 seconds late that
 * we closed it again. Until then we read nothing, so nobody without an account can fill our memory.
 */
server.on('upgrade', async (request, socket, head) => {
  // Without a listener, someone who leaves while they wait ends the whole process.
  const onError = (e: Error) => console.warn("Connection error before the login:", e.message);
  socket.on('error', onError);
  waiting.add(socket);
  const loginLimit = setTimeout(() => refuse(socket, '503 Service Unavailable'), LOGIN_LIMIT_MS).unref();
  try {
    const login = await checkUser(new URLSearchParams(request.url?.split('?')[1]).get('token') || "");
    if (!login) return refuse(socket, '401 Unauthorized');
    // Always asks the database: this process may not have heard that the account was deleted
    const name = await syncUser(prismaClient, { id: login.userId, email: login.email, name: login.name }, nameOf, true).catch(e => {
      if (e instanceof AccountDeletedError) void closeAccount(login.userId).catch(e => console.warn("Could not close a deleted account:", e?.code ?? e));
      throw e;
    });
    // They left, or the time was up
    if (!socket.writable) return;
    socket.off('error', onError);
    wss.handleUpgrade(request, socket, head, ws => connected(ws, login, name));
  } catch (error) {
    if (error instanceof AccountDeletedError) return refuse(socket, '401 Unauthorized');
    console.error("Failed to sync user to local DB:", error);
    refuse(socket, '503 Service Unavailable');
  } finally {
    waiting.delete(socket);
    clearTimeout(loginLimit);
  }
});

function connected(ws: WebSocket, login: Login, name: string) {
  const { userId } = login;
  // Without a listener, one malformed frame from anyone ends the whole process.
  ws.on('error', (e) => console.warn("WS connection error:", e.message));
  ws.on('pong', () => silent.delete(ws));

  const joined = new Map<string, Promise<Entry> | null>();
  /** The room behind each key. The same room can be open by its number and by its name. */
  const roomOf = new Map<string, number>();

  /**
   * Access for a room this connection asked to join, or null. Events that arrive
   * while the join is still being checked wait for it. A failed lookup is retried
   * on the next event.
   */
  async function accessFor(key: string): Promise<Extract<RoomAccess, { status: 'ok' }> | null> {
    if (!joined.has(key)) return null;
    let pending = joined.get(key);
    if (!pending) {
      pending = openRoom(key);
      joined.set(key, pending);
    }
    let access: Entry;
    try {
      access = await pending;
    } catch (e) {
      if (joined.get(key) === pending) joined.set(key, null);
      throw e;
    }
    if (access.status !== "ok" || joined.get(key) !== pending) return null;
    const { roomId } = access;
    roomOf.set(key, roomId);
    const user = users.find(u => u.ws === ws);
    if (user) changeRoom(roomId, user, () => user.rooms.set(roomId, key));
    return access;
  }

  /** Opening an unknown name creates that room. Unknown numeric ids do not. */
  async function openRoom(key: string): Promise<Entry> {
    const access = await getRoomAccess(prismaClient, userId, key);
    if (access.status === "ok" && access.role === "CANDIDATE") {
      const times = await prismaClient.interview.findUnique({ where: { roomId: access.roomId }, select: interviewTimes });
      if (candidatePhase(access.role, times) === "closed") return { status: "finished" };
      setWorkLock(access.roomId, times && workLocksAt(times));
    }
    if (access.status === "ok" && access.role === "OWNER") {
      // For the order of their list of boards, so opening the room does not wait for it
      prismaClient.room.updateMany({ where: { id: access.roomId }, data: { lastOpenedAt: new Date() } })
        .catch(e => console.warn("Could not save when a board was opened:", e?.code ?? e));
    }
    const parsed = parseRoomKey(key);
    if (access.status !== "missing" || !parsed || !("slug" in parsed)) return access;
    try {
      const room = await prismaClient.$transaction(async tx => {
        // A window that is still open must not make rooms for an account that was deleted
        await holdAccount(tx, userId);
        return tx.room.create({ data: { slug: parsed.slug, adminId: userId, shareKey: newShareKey(), lastOpenedAt: new Date() } });
      });
      return { status: "ok", roomId: room.id, role: "OWNER", canEdit: true };
    } catch (e) {
      if (e instanceof AccountDeletedError) throw e;
      // Someone else may have created it at the same moment
      return getRoomAccess(prismaClient, userId, key);
    }
  }

  const tellAccess = (key: string, { roomId, role, canEdit }: Extract<RoomAccess, { status: 'ok' }>) =>
    ws.send(JSON.stringify({ type: "room_access", roomId: key, id: roomId, role, canEdit }));

  /** For an entry in `joined`: what the newest check said, and the entry that took its place because of it. */
  const checked = new WeakMap<Promise<Entry>, { order: number, access: Entry, next?: Promise<Entry> }>();
  let checks = 0;

  async function recheck(roomId: number, asked: Promise<RoomAccess>) {
    // Two checks can overlap. An answer that was asked for earlier must not undo a newer one.
    const order = ++checks;
    // The list is copied before anything is waited for: who joins later was let in by a newer answer
    for (const [key, pending] of [...joined]) {
      const known = await pending?.catch(() => null);
      if (known?.status !== "ok" || known.roomId !== roomId) continue;
      const now = await asked;
      let entry = pending!;
      for (let next = checked.get(entry)?.next; next; next = checked.get(entry)?.next) entry = next;
      const last = checked.get(entry);
      if (joined.get(key) !== entry || (last && last.order > order)) continue;
      if (now.status === "ok") {
        const before = last?.access ?? known;
        if (before.status === "ok" && now.role === before.role && now.canEdit === before.canEdit) {
          checked.set(entry, { order, access: now });
          continue;
        }
        const next = Promise.resolve<Entry>(now);
        checked.set(entry, { order, access: now, next });
        checked.set(next, { order, access: now });
        joined.set(key, next);
        tellAccess(key, now);
        continue;
      }
      joined.delete(key);
      codeRooms.leave(ws, key);
      const user = users.find(u => u.ws === ws);
      if (user) leaveRoom(roomId, user);
      ws.send(JSON.stringify({ type: "room_denied", roomId: key, reason: now.status === "missing" ? "deleted" : now.status }));
    }
  }

  users.push({ userId, rooms: new Map(), ws, name, inCall: new Set(), recheck });

  ws.on('close', () => {
    codeRooms.leave(ws);
    const index = users.findIndex(u => u.ws === ws);
    if (index !== -1) {
      const user = users[index];
      if (user) {
        [...user.rooms.keys()].forEach(roomId => leaveRoom(roomId, user));
        users.splice(index, 1);
      }
    }
  });

  async function handleMessage(data: any) {
    let parsedData;
    try {
      if (typeof data !== "string") {
        parsedData = JSON.parse(data.toString());
      } else {
        parsedData = JSON.parse(data);
      }
    } catch (e) {
      console.error("Failed to parse WS message:", e);
      return;
    }

    try {
      const result = ClientMessageSchema.safeParse(parsedData);
      if (!result.success) {
        console.warn("Ignored invalid WS message from", userId, result.error.issues[0]?.path.join("."));
        // Edits that build on a refused one would be lost too, so the editor has to know
        if (parsedData?.type === "code_update" && typeof parsedData.roomId === "string") {
          const reason = result.error.issues.some(i => i.message === "too_large") ? "too_large" : "invalid";
          ws.send(JSON.stringify({ type: "code_error", roomId: parsedData.roomId, reason }));
        }
        return;
      }
      await processMessage(result.data);
    } catch (e) {
      console.error("Error processing WS message:", e);
      // The room is gone. Without this, they would go on drawing on a board that saves nothing.
      if ((e as { code?: unknown } | null)?.code === "P2003" && "roomId" in parsedData) await closeIfDeleted(String(parsedData.roomId)).catch(() => {});
    }
  }

  // Messages are handled side by side, so a change can arrive while its new shape is still being saved
  const saving = new Set<Promise<unknown>>();
  ws.on('message', handleMessage);

  async function processMessage(event: ClientMessage) {
    if (event.type === "join_room") {
      if (!joined.has(event.roomId)) joined.set(event.roomId, null);
      // Someone who only watches sends nothing else, so a failed lookup is retried here.
      for (let attempt = 1; ; attempt++) {
        try {
          await accessFor(event.roomId);
          break;
        } catch (e) {
          if (attempt === 3) {
            ws.send(JSON.stringify({ type: "room_error", roomId: event.roomId }));
            throw e;
          }
          await new Promise(resolve => setTimeout(resolve, attempt * 300));
        }
      }
      const latest = joined.get(event.roomId);
      const entry = await latest;
      if (!entry || joined.get(event.roomId) !== latest) return;
      if (entry.status === "ok") return tellAccess(event.roomId, entry);
      joined.delete(event.roomId); // so asking again after an invite is checked afresh
      ws.send(JSON.stringify({ type: "room_denied", roomId: event.roomId, reason: entry.status }));
      return;
    }

    if (event.type === "leave_room") {
      joined.delete(event.roomId);
      codeRooms.leave(ws, event.roomId);
      const user = users.find(u => u.ws === ws);
      user?.rooms.forEach((key, id) => {
        if (key !== event.roomId) return;
        // Still open under its other key, so they stay among the people in it
        const other = [...roomOf].find(([k, room]) => room === id && joined.has(k))?.[0];
        if (other) user.rooms.set(id, other);
        else leaveRoom(id, user);
      });
      return;
    }

    // From someone who is not in it any more, because nobody can be. The database decides if it is true.
    if (event.type === "room_deleted") return closeIfDeleted(event.roomId);

    // Nothing below runs for a room this connection was not let into.
    const access = await accessFor(event.roomId);
    if (!access) {
      console.warn(`Ignored ${event.type} from ${userId}: not in room ${event.roomId}`);
      return;
    }
    const { roomId } = access;
    busyRooms.add(roomId);
    if (!access.canEdit && WORK_EVENTS.includes(event.type)) return;
    if (access.role === "CANDIDATE" && WORK_EVENTS.includes(event.type) && Date.now() >= (workLocks.get(roomId) ?? Infinity)) return;
    const self = users.find(u => u.ws === ws);

    switch (event.type) {
      case "chat": {
        const create = prismaClient.chat.create({ data: { roomId, message: event.message, userId } });
        saving.add(create);
        try {
          await create;
        } finally {
          saving.delete(create);
        }
        broadcast(roomId, { type: "chat", message: event.message });
        return;
      }

      case "delete_shape":
        await prismaClient.chat.deleteMany({
          where: { roomId, message: { contains: `"id":"${event.shapeId}"` } }
        });
        broadcast(roomId, { type: "delete_shape", shapeId: event.shapeId });
        return;

      case "update_shape": {
        await Promise.allSettled(saving);
        const existing = await prismaClient.chat.findFirst({
          where: { roomId, message: { contains: `"id":"${event.shape.id}"` } }
        });
        // Someone deleted it. Others would get a shape that is gone after a reload.
        if (!existing) return;
        await prismaClient.chat.update({
          where: { id: existing.id },
          data: { message: JSON.stringify({ shape: event.shape }) }
        });
        broadcast(roomId, { type: "update_shape", shape: event.shape });
        return;
      }

      case "group_message": {
        const saved = await prismaClient.roomMessage.create({
          data: { roomId, message: event.message, userId }
        });
        broadcast(roomId, { type: "group_message", message: event.message, userId, name, id: saved.id });
        return;
      }

      case "call_presence": {
        if (!self) return;
        const changed = changeCall(roomId, () => {
          if (event.inCall) self.inCall.add(roomId);
          else self.inCall.delete(roomId);
        });
        // The sender always gets an answer, because a page that just opened asks this way
        if (!changed) ws.send(JSON.stringify({ type: "call_people", roomId: event.roomId, people: peopleInCall(roomId) }));
        return;
      }

      case "laser_pointer":
        broadcast(roomId, { type: "laser_pointer", userId, name, x: event.x, y: event.y }, ws);
        return;

      case "room_people":
        if (self) tellOthers(roomId, self);
        return;

      case "pointer":
        // Not to the sender's other windows either: nobody needs to see their own pointer
        broadcast(roomId, { type: "pointer", userId, name, x: event.x, y: event.y }, ws, userId);
        return;

      case "interview_stage": {
        if (!canControlInterview(access.role)) return;
        const found = await prismaClient.interview.findUnique({ where: { roomId }, select: { ...interviewState, cancelledAt: true } });
        if (!found) return;
        const { cancelledAt, ...current } = found;
        const now = new Date();
        if (cancelledAt) {
          // Starting would show the problem while nobody can join the call. The page already shows it as started.
          ws.send(JSON.stringify({ type: "interview_state", ...current, roomId: event.roomId, serverNow: now }));
          return;
        }
        const done = event.stage === "DONE";
        const state = await prismaClient.interview.update({
          where: { roomId },
          data: {
            stage: event.stage,
            stageEndsAt: event.minutes && !done ? new Date(now.getTime() + event.minutes * 60_000) : null,
            pausedSeconds: null,
            startedAt: current.startedAt ?? now,
            endedAt: done ? now : null
          },
          select: interviewState
        });
        setWorkLock(roomId, workLocksAt(state));
        broadcast(roomId, { type: "interview_state", ...state, serverNow: now });
        return;
      }

      case "interview_pause": {
        if (!canControlInterview(access.role)) return;
        const current = await prismaClient.interview.findUnique({ where: { roomId }, select: interviewState });
        if (!current || current.endedAt) return;
        const now = new Date();
        const { stageEndsAt, pausedSeconds } = current;
        // Below zero when the stage already ran over, so carrying on keeps showing that.
        const data = event.paused
          ? stageEndsAt && { stageEndsAt: null, pausedSeconds: Math.round((stageEndsAt.getTime() - now.getTime()) / 1000) }
          : pausedSeconds !== null && { stageEndsAt: new Date(now.getTime() + pausedSeconds * 1000), pausedSeconds: null };
        // A second click, or another interviewer's, changes nothing
        const state = data ? await prismaClient.interview.update({ where: { roomId }, data, select: interviewState }) : current;
        setWorkLock(roomId, workLocksAt(state));
        broadcast(roomId, { type: "interview_state", ...state, serverNow: now });
        return;
      }

      case "member_removed":
        if (!canControlInterview(access.role)) return;
        await recheckRooms([roomId]);
        return;

      case "sharing_changed":
        if (access.role === "OWNER") await recheckRooms([roomId]);
        return;

      case "interview_refresh": {
        const state = await prismaClient.interview.findUnique({ where: { roomId }, select: interviewState });
        if (!state) return;
        const payload = { type: "interview_state", ...state, serverNow: new Date() };
        if (canControlInterview(access.role)) broadcast(roomId, payload, ws);
        ws.send(JSON.stringify({ ...payload, roomId: event.roomId }));
        return;
      }

      case "code_sync":
        // The tab may have closed or left while access was being checked
        // An interviewer may have prepared code, which is part of the problem
        if (await loadCandidatePhase(prismaClient, access.role, roomId) === "waiting") return;
        if (ws.readyState !== WebSocket.OPEN || !joined.has(event.roomId)) return;
        await codeRooms.sync(ws, roomId, event.roomId, event.stateVector);
        return;

      case "code_update":
        codeRooms.update(ws, roomId, event.roomId, event.update);
        return;

      case "code_awareness":
        codeRooms.awareness(ws, roomId, event.update);
        return;
    }
  }
}
