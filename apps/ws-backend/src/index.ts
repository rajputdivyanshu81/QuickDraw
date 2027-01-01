import { createServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import { prismaClient } from '@repo/db/client';
import { accessTo, getRoomAccess, parseRoomKey, type RoomAccess } from '@repo/db/access';
import { loginLeewayMs, loginSites } from '@repo/db/login';
import { newShareKey } from '@repo/db/share-key';
import { AccountDeletedError, DELETED_ACCOUNT, holdAccount, syncUser } from "@repo/db/user-sync";
import { candidatePhase, canControlInterview, interviewTimes, loadCandidatePhase, workLocksAt } from '@repo/db/interview-access';
import { ClientMessageSchema, type ClientMessage, type InterviewState } from '@repo/common/types';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { MAX_MESSAGE_BYTES } from '@repo/common/limits';
import type { SaveAnswer } from '@repo/common/share';
import { nameWork, startMonitoring, stopMonitoring, watchMessage } from '@repo/monitoring';
import { createBoardHistory } from './board-history';
import { createBus, type BusMessage, type Person } from './bus';
import { CodeRooms } from './code-rooms';
import { isDatabaseAway, pauseAfter, Saves, TRY_FOR_MS, type Outcome } from './saves';
import type { ShapeChange } from './bus';

startMonitoring({ service: 'quickdraw-ws', connections: () => wss.clients.size, rooms: () => inRoom.size, redisUp: () => bus.up, historyLost: () => history.lost });

/** When something happened on which board, for Kafka. Without KAFKA_BROKERS it does nothing. */
const history = createBoardHistory(process.env);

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

/** One entry per open window on this server. The same person may have several. */
const users = new Set<User>();
/** The same windows by room, so that a message only looks at the people of its own room. */
const inRoom = new Map<number, Set<User>>();
const windowsIn = (roomId: number): Iterable<User> => inRoom.get(roomId) ?? [];

/** The other drawing servers. Without REDIS_URL there are none. */
const bus = createBus(process.env.REDIS_URL, { message: fromOtherServer, missed: catchUpWithOthers });
/** Who is in our rooms on other servers: room -> server -> what it last said, and when. */
const elsewhere = new Map<number, Map<string, { people: Person[], at: number }>>();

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

export const codeRooms = new CodeRooms(prismaClient, tellOthers);

/** When the work locks (ms), for interviews a candidate has open. After that they may only look. */
const workLocks = new Map<number, number>();
const WORK_EVENTS: readonly ClientMessage["type"][] = ["chat", "update_shape", "delete_shape", "code_update"];

/** Counts the changes, so that an answer from the database that was asked for earlier does not undo one. */
let lockChanges = 0;

function setWorkLock(roomId: number, at: number | null) {
  lockChanges++;
  if (at !== null) workLocks.set(roomId, at);
  else workLocks.delete(roomId);
}

/** After the interview changed. The candidate may be on another server. */
function changeWorkLock(roomId: number, at: Date | null) {
  setWorkLock(roomId, at?.getTime() ?? null);
  tellOthers(roomId, { kind: 'lock', at: at?.getTime() ?? null });
}

/** Connections whose login is still being checked. The WebSocket server does not know them yet. */
const waiting = new Set<Duplex>();

/** Rooms where something happened since the last look at who may be there. Nothing leaks out of a quiet room. */
const busyRooms = new Set<number>();
const RECHECK_MS = 60_000;
const ROOMS_AT_ONCE = 200;

/** Looks up everyone who is in these rooms on this server again, with one query. */
async function recheckRooms(roomIds: number[]) {
  const inside = roomIds.flatMap(roomId => [...windowsIn(roomId)].map(user => ({ user, roomId })));
  if (!inside.length) return;
  const changesBefore = lockChanges;
  const query = prismaClient.room.findMany({
    where: { id: { in: [...new Set(inside.map(i => i.roomId))] } },
    select: {
      id: true, adminId: true, visibility: true, shareKey: true, interview: { select: interviewTimes },
      members: { where: { userId: { in: [...new Set(inside.map(i => i.user.userId))] } }, select: { userId: true, role: true } }
    }
  });
  const rooms = query.then(rows => {
    // Another server may have finished the interview while Redis was away
    if (lockChanges === changesBefore) for (const { id, interview } of rows) if (interview) setWorkLock(id, workLocksAt(interview)?.getTime() ?? null);
    return new Map(rows.map(row => [row.id, row]));
  });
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
/** For when the sharing changed: also asks the other servers to look. */
async function recheckEverywhere(roomId: number) {
  tellOthers(roomId, { kind: 'recheck' });
  await recheckRooms([roomId]);
}
const recheckTimer = setInterval(() => void recheckBusyRooms(), RECHECK_MS);
recheckTimer.unref();

const saves = new Saves();
/** What a browser wants to have saved. It has to know when that does not work. */
type SavedEvent = Extract<ClientMessage, { type: "chat" | "update_shape" | "delete_shape" | "group_message" }>;
const getsSaved = (event: ClientMessage): event is SavedEvent => ["chat", "update_shape", "delete_shape", "group_message"].includes(event.type);

/** Messages that are being handled, such as a drawing on its way into the database. */
const working = new Set<Promise<void>>();
async function allHandled() {
  while (working.size) await Promise.allSettled(working);
}

/**
 * When we stop waiting for each step, counted from the start of the stop. Whoever stops us ends the process after 30 seconds,
 * and the goodbye to Redis and the monitoring need up to 3 each.
 */
const STOP_MS = { people: 8_000, messages: 11_000, code: 18_000 };
/** At the same time as the goodbye to Redis, so it must not take longer than that. */
const HISTORY_STOP_MS = 2_500;

let stopping: Promise<void> | undefined;
/** Disconnects everyone and saves what is still on its way or only in memory. */
export function shutdown(): Promise<void> {
  stopping ??= (async () => {
    const from = Date.now();
    const waitFor = (work: Promise<unknown>, limit: number) =>
      Promise.race([work, new Promise(done => setTimeout(done, from + limit - Date.now()).unref())]);
    server.close();
    const allLeft = new Promise<void>(done => wss.close(() => done()));
    for (const socket of waiting) socket.destroy();
    saves.stop();
    // All at once, so that nobody draws for people who are on the next server already
    for (const client of wss.clients) client.close(1001);
    void codeRooms.flush(); // what we have by now, in case we are ended early
    // A browser answers after everything it sent before, so what it drew until then still arrives
    await waitFor(allLeft, STOP_MS.people);
    for (const client of wss.clients) client.terminate();
    await waitFor(allHandled(), STOP_MS.messages);
    await waitFor(codeRooms.flush(), STOP_MS.code);
    // Otherwise the others would count our people for another minute
    for (const roomId of inRoom.keys()) bus.send(roomId, { kind: 'people', people: [] });
    await Promise.all([bus.quit(), history.stop(HISTORY_STOP_MS)]);
  })();
  return stopping;
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void shutdown().finally(stopMonitoring).finally(() => process.exit(0)));
}

const interviewState = {
  stage: true, stageEndsAt: true, startedAt: true, endedAt: true, aiEnabled: true, aiPaused: true, revealedHints: true, pausedSeconds: true
} as const satisfies Record<Exclude<keyof InterviewState, 'serverNow'>, true>;

/** Sends to everyone in the room on this server. Each client gets back the room key it joined with. */
function sendHere(roomId: number, payload: Record<string, unknown>, except?: WebSocket, exceptUserId?: string) {
  // Nearly everyone joined with the same key, so the message is made once and not for each of them
  const texts = new Map<string, string>();
  for (const { ws, userId, rooms } of windowsIn(roomId)) {
    if (ws === except || userId === exceptUserId) continue;
    const key = rooms.get(roomId)!;
    let text = texts.get(key);
    if (text === undefined) texts.set(key, text = JSON.stringify({ ...payload, roomId: key }));
    ws.send(text);
  }
}

/** Sends to everyone in the room, on every server. */
function broadcast(roomId: number, payload: Record<string, unknown>, except?: WebSocket, exceptUserId?: string) {
  sendHere(roomId, payload, except, exceptUserId);
  tellOthers(roomId, { kind: 'event', payload, exceptUserId, change: bus.on ? shapeChange(payload) : undefined });
}

/** The shape that a message is about. */
const shapeIdOf = (message: Record<string, any>): string | undefined =>
  message.type === "chat" ? JSON.parse(message.message).shape.id : message.shapeId ?? message.shape?.id;

/** So that another server does not save an older change of the same shape over this one. */
function shapeChange(payload: Record<string, any>): ShapeChange | undefined {
  const shapeId = shapeIdOf(payload);
  const at = saves.arrivedAt(shapeId);
  return shapeId === undefined || at === undefined ? undefined : { shapeId, at };
}

/** For what is old a moment later. Not sent to other servers when nobody is in the room there. */
function broadcastBriefly(roomId: number, payload: Record<string, unknown>, except: WebSocket, exceptUserId?: string) {
  if (elsewhere.has(roomId)) broadcast(roomId, payload, except, exceptUserId);
  else sendHere(roomId, payload, except, exceptUserId);
}

/** The row of a shape. Rows from before there was a column for its id are found by their text. */
const rowOf = (roomId: number, shapeId: string) =>
  ({ roomId, OR: [{ shapeId }, { shapeId: null, message: { contains: `"id":"${shapeId}"` } }] });

/** Longer than this, Redis is not made for. The others read such a drawing from the database. */
const LONG_DRAWING = 256 * 1024;

/** Sends a drawing that was just saved to everyone in the room. */
function broadcastDrawing(roomId: number, type: 'chat' | 'update_shape', chatId: number, message: string, payload: Record<string, unknown>) {
  if (message.length <= LONG_DRAWING) return broadcast(roomId, { type, ...payload });
  sendHere(roomId, { type, ...payload });
  tellOthers(roomId, { kind: 'stored', type, chatId, change: bus.on ? shapeChange({ type, ...payload }) : undefined });
}

/** For a drawing that may be saved already: its answer got lost, or its browser sends it again. Another server may do the same now. */
function saveOnce(roomId: number, userId: string, shapeId: string, message: string, replace: boolean) {
  return prismaClient.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${roomId}::int, hashtext(${shapeId}))`;
    const known = await tx.chat.findFirst({ where: rowOf(roomId, shapeId), select: { id: true } });
    if (!known) return tx.chat.create({ data: { roomId, message, userId, shapeId }, select: { id: true } });
    if (!replace) return known;
    return tx.chat.update({ where: { id: known.id }, data: { message, shapeId }, select: { id: true, message: true } });
    // Prisma stops after 5 seconds otherwise, which is too short for a large picture
  }, { maxWait: 10_000, timeout: 60_000 }).then(saved => {
    // Whoever has the shape already does not look at a new one
    if ('message' in saved) broadcastDrawing(roomId, "update_shape", saved.id, message, { shape: JSON.parse(message).shape });
    return saved;
  });
}
/** How much earlier than its first sending a chat message can be saved, because the clocks of two servers differ. */
const SAID_SLACK_MS = 5_000;

/** The people in the room on this server. Someone with two windows counts once. */
function peopleHere(roomId: number): Person[] {
  const people = new Map<string, Person>();
  for (const { userId, name, inCall } of windowsIn(roomId)) {
    const person = people.get(userId);
    if (!person) people.set(userId, { userId, name, inCall: inCall.has(roomId) });
    else person.inCall ||= inCall.has(roomId);
  }
  return [...people.values()];
}

/** The people in the room on all servers. */
function everyone(roomId: number): Person[] {
  const people = new Map(peopleHere(roomId).map(p => [p.userId, p]));
  for (const server of elsewhere.get(roomId)?.values() ?? []) {
    for (const person of server.people) {
      const known = people.get(person.userId);
      if (!known) people.set(person.userId, { ...person });
      else known.inCall ||= person.inCall;
    }
  }
  return [...people.values()];
}

/** Who is in the room's video call. */
const peopleInCall = (roomId: number) => everyone(roomId).filter(p => p.inCall).map(({ userId, name }) => ({ userId, name }));

const idsOf = (people: { userId: string }[]) => people.map(p => p.userId).sort().join();

/**
 * Makes a change to who is in the room or its call, and tells the people on this server what is new for them.
 * Every server does this for its own people. True if the list of the call changed.
 */
function changePeople(roomId: number, change: () => void): boolean {
  const look = () => ({ all: idsOf(everyone(roomId)), call: idsOf(peopleInCall(roomId)), here: JSON.stringify(peopleHere(roomId)) });
  const before = look();
  change();
  const after = look();
  if (after.here !== before.here) tellOthers(roomId, { kind: 'people', people: peopleHere(roomId) });
  const callChanged = after.call !== before.call;
  if (callChanged) sendHere(roomId, { type: "call_people", people: peopleInCall(roomId) });
  if (after.all !== before.all) tellHowMany(roomId, windowsIn(roomId));
  return callChanged;
}

function tellHowMany(roomId: number, windows: Iterable<User>) {
  const others = everyone(roomId).length - 1;
  for (const { ws, rooms } of windows) ws.send(JSON.stringify({ type: "room_people", roomId: rooms.get(roomId), others }));
}

function enterRoom(roomId: number, user: User, key: string) {
  if (user.rooms.has(roomId)) {
    user.rooms.set(roomId, key);
    return;
  }
  changePeople(roomId, () => {
    user.rooms.set(roomId, key);
    const windows = inRoom.get(roomId);
    if (windows) windows.add(user);
    else {
      inRoom.set(roomId, new Set([user]));
      // The others answer with their people
      bus.send(roomId, { kind: 'hello' });
    }
  });
}

/** What another server says about its people. An empty list, or none, takes that server away. */
function setElsewhere(roomId: number, server: string, people?: Person[]) {
  changePeople(roomId, () => {
    const servers = elsewhere.get(roomId) ?? new Map();
    if (people?.length) servers.set(server, { people, at: Date.now() });
    else servers.delete(server);
    if (servers.size) elsewhere.set(roomId, servers);
    else elsewhere.delete(roomId);
  });
}

function fromOtherServer(roomId: number | null, from: string, message: BusMessage) {
  if (message.kind === 'account') {
    void closeAccount(message.userId).catch(e => console.warn("Could not close a deleted account:", e?.code ?? e));
    return;
  }
  if (message.kind === 'missed') return answerWhoMissed(message.since, message.rooms);
  if (message.kind === 'happened') {
    for (const id of message.rooms) if (missedIn.has(id)) reconnectSoon(id);
    return;
  }
  if (roomId === null) return;
  switch (message.kind) {
    case 'event': {
      busyRooms.add(roomId); // our people get to see it, so whether they still may counts here too
      if (message.change) saves.overtake(message.change.shapeId, message.change.at);
      const tell = () => sendHere(roomId, message.payload, undefined, message.exceptUserId);
      if (reading.has(roomId)) afterReading(roomId, tell);
      else tell();
      return;
    }
    case 'stored':
      busyRooms.add(roomId);
      if (message.change) saves.overtake(message.change.shapeId, message.change.at);
      if (inRoom.has(roomId)) afterReading(roomId, () => sendStored(roomId, message.type, message.chatId));
      return;
    case 'hello':
      if (inRoom.has(roomId)) bus.send(roomId, { kind: 'people', people: peopleHere(roomId) });
      return;
    case 'people':
      setElsewhere(roomId, from, message.people);
      return;
    case 'lock':
      setWorkLock(roomId, message.at);
      return;
    case 'recheck':
      void recheckRooms([roomId]).catch(e => {
        console.warn("Could not check who may be in a room:", e?.code ?? e);
        busyRooms.add(roomId);
      });
      return;
    default:
      busyRooms.add(roomId);
      codeRooms.fromOtherServer(roomId, message);
  }
}

/** Rooms where a long drawing is being read. What comes after it waits, or a picture could appear after it was erased. */
const reading = new Map<number, Promise<void>>();
function afterReading(roomId: number, work: () => void | Promise<void>) {
  const done = (reading.get(roomId) ?? Promise.resolve()).then(work).finally(() => {
    if (reading.get(roomId) === done) reading.delete(roomId);
  });
  reading.set(roomId, done);
}

async function sendStored(roomId: number, type: 'chat' | 'update_shape', chatId: number) {
  try {
    const row = await prismaClient.chat.findUnique({ where: { id: chatId }, select: { message: true } });
    if (!row) return; // deleted meanwhile, which is a message of its own
    sendHere(roomId, type === 'chat' ? { type, message: row.message } : { type, shape: JSON.parse(row.message).shape });
  } catch (e) {
    console.warn("Could not read a drawing of another server:", (e as { code?: unknown } | null)?.code ?? e);
    reconnectSoon(roomId);
  }
}

/** When this server last told the others something about a room, also if everyone has left it since. */
const toldAt = new Map<number, number>();
const TOLD_MS = 60 * 60_000;
/** The clocks of two servers are never quite the same, and a message takes a moment. */
const SLACK_MS = 10_000;

function tellOthers(roomId: number, message: BusMessage) {
  if (!bus.on) return;
  toldAt.set(roomId, Date.now());
  bus.send(roomId, message);
}

/** Rooms where people are here, or where we told the others something after `since`. */
const happenedSince = (since: number, roomId: number) => inRoom.has(roomId) || (toldAt.get(roomId) ?? 0) >= since - SLACK_MS;

/** Rooms where we may have missed something of another server, until one says that it did something there. */
const missedIn = new Set<number>();
const MISSED_MS = 30_000;
let forgetMissed: NodeJS.Timeout | undefined;
/** Not everyone at the same moment. */
const SPREAD_MS = 3_000;

/** Redis was away. Drawings were saved all the time, so in rooms that are open on two servers a reload of the board mends it. */
function catchUpWithOthers(since: number) {
  const rooms = [...new Set([...inRoom.keys(), ...toldAt.keys()])].filter(roomId => happenedSince(since, roomId));
  if (!rooms.length) return;
  for (const roomId of inRoom.keys()) missedIn.add(roomId);
  bus.send(null, { kind: 'missed', since, rooms });
  // An empty list too: they may still count someone who has left
  for (const roomId of rooms) bus.send(roomId, { kind: 'people', people: peopleHere(roomId) });
  // The others may not remember that far back
  const tooLong = Date.now() - since > TOLD_MS;
  for (const roomId of [...missedIn]) if (tooLong || elsewhere.has(roomId)) reconnectSoon(roomId);
  clearTimeout(forgetMissed);
  forgetMissed = setTimeout(() => missedIn.clear(), MISSED_MS).unref();
}

/** Another server was cut off. Each of us may have missed what the other did. */
function answerWhoMissed(since: number, rooms: number[]) {
  const shared = rooms.filter(roomId => happenedSince(since, roomId));
  if (!shared.length) return;
  bus.send(null, { kind: 'happened', rooms: shared });
  for (const roomId of shared) {
    bus.send(roomId, { kind: 'people', people: peopleHere(roomId) });
    if (inRoom.has(roomId)) reconnectSoon(roomId);
  }
}

/** Browsers connect again by themselves after this, and then read the whole board and the code again. */
function reconnectSoon(roomId: number) {
  missedIn.delete(roomId);
  // The code is in our memory. If not all windows are closed at the same moment, it would stay as old as it is.
  void codeRooms.refresh(roomId).catch(e => console.warn("Could not read the code of a room again:", e?.code ?? e));
  for (const { ws } of windowsIn(roomId)) setTimeout(() => ws.close(1012), Math.random() * SPREAD_MS).unref();
}

const ANNOUNCE_MS = 25_000;
/** A server that says nothing for this long has stopped without a goodbye. */
const GONE_MS = 70_000;
/** Shared rooms only, so that rooms on one server cost nothing. */
export function announcePeople(now = Date.now()) {
  for (const [roomId, servers] of [...elsewhere]) {
    for (const [server, { at }] of [...servers]) if (now - at > GONE_MS) setElsewhere(roomId, server);
    if (inRoom.has(roomId)) bus.send(roomId, { kind: 'people', people: peopleHere(roomId) });
  }
  for (const roomId of bus.closeUnused(id => inRoom.has(id))) {
    elsewhere.delete(roomId);
    workLocks.delete(roomId);
  }
  for (const [roomId, at] of toldAt) if (now - at > TOLD_MS) toldAt.delete(roomId);
}
if (bus.on) setInterval(() => announcePeople(), ANNOUNCE_MS).unref();

/** Closes a room for everyone who has it open, if it is not in the database any more. */
async function closeIfDeleted(key: string) {
  const opened = [...inRoom].find(([id, windows]) => String(id) === key || [...windows].some(u => u.rooms.get(id) === key))?.[0];
  // Perhaps it is only open on another server. Those know it by its number.
  const parsed = parseRoomKey(key);
  const roomId = opened ?? (bus.on && parsed && "id" in parsed ? parsed.id : undefined);
  if (roomId === undefined || await prismaClient.room.findUnique({ where: { id: roomId }, select: { id: true } })) return;
  await recheckEverywhere(roomId);
}

/**
 * After an account was deleted: closes its windows, and the rooms that went with it for everyone else.
 * Its browser asks for this by trying to connect once more. In case it does not, we look every minute.
 */
let roomsMayBeGone = false;
async function closeAccount(userId: string) {
  for (const user of [...users].filter(u => u.userId === userId)) {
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
  const open = [...inRoom.keys()];
  if (!open.length) return;
  const found = await prismaClient.room.findMany({ where: { id: { in: open } }, select: { id: true } });
  const gone = open.filter(id => !found.some(room => room.id === id));
  await recheckRooms(gone);
}

export async function closeDeletedAccounts() {
  const ids = [...new Set([...users].map(u => u.userId))];
  if (!ids.length) return;
  const deleted = await prismaClient.user.findMany({ where: { id: { in: ids }, password: DELETED_ACCOUNT }, select: { id: true } });
  for (const { id } of deleted) await closeAccount(id);
  if (roomsMayBeGone) await closeGoneRooms();
}
setInterval(() => void closeDeletedAccounts().catch(e => console.warn("Could not look for deleted accounts:", e?.code ?? e)), 60_000).unref();

function leaveRoom(roomId: number, user: User) {
  changePeople(roomId, () => {
    user.rooms.delete(roomId);
    user.inCall.delete(roomId);
    const windows = inRoom.get(roomId);
    windows?.delete(user);
    if (windows?.size === 0) inRoom.delete(roomId);
  });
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
      authorizedParties: loginSites(),
    });
    return {
      userId: decoded.sub,
      email: (decoded as any).email || (decoded as any).email_address || `${decoded.sub}@clerk.com`,
      name: (decoded as any).name || (decoded as any).first_name || null
    };
  } catch (e: any) {
    console.error("WS Auth Failed:", e?.reason ?? e?.name); // not the message, which may repeat the login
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
      if (e instanceof AccountDeletedError) {
        bus.send(null, { kind: 'account', userId: login.userId });
        void closeAccount(login.userId).catch(e => console.warn("Could not close a deleted account:", e?.code ?? e));
      }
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
    if (users.has(self)) enterRoom(roomId, self, key);
    return access;
  }

  /** Opening an unknown name creates that room. Unknown numeric ids do not. */
  async function openRoom(key: string): Promise<Entry> {
    let access = await getRoomAccess(prismaClient, userId, key);
    // From here on we hear what other servers change. Before that, we may have missed it.
    if (access.status === "ok" && await bus.open(access.roomId)) access = await getRoomAccess(prismaClient, userId, key);
    if (access.status === "ok" && access.role === "CANDIDATE") {
      const times = await prismaClient.interview.findUnique({ where: { roomId: access.roomId }, select: interviewTimes });
      if (candidatePhase(access.role, times) === "closed") return { status: "finished" };
      setWorkLock(access.roomId, (times && workLocksAt(times))?.getTime() ?? null);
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
      await bus.open(room.id);
      return { status: "ok", roomId: room.id, role: "OWNER", canEdit: true };
    } catch (e) {
      if (e instanceof AccountDeletedError) throw e;
      // Someone else may have created it at the same moment
      const other = await getRoomAccess(prismaClient, userId, key);
      if (other.status === "ok") await bus.open(other.roomId);
      return other;
    }
  }

  const tellAccess = (key: string, { roomId, role, canEdit }: Extract<RoomAccess, { status: 'ok' }>) =>
    ws.send(JSON.stringify({ type: "room_access", roomId: key, id: roomId, role, canEdit, answers: true }));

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
      leaveRoom(roomId, self);
      ws.send(JSON.stringify({ type: "room_denied", roomId: key, reason: now.status === "missing" ? "deleted" : now.status }));
    }
  }

  const self: User = { userId, rooms: new Map(), ws, name, inCall: new Set(), recheck };
  users.add(self);

  ws.on('close', () => {
    codeRooms.leave(ws);
    [...self.rooms.keys()].forEach(roomId => leaveRoom(roomId, self));
    users.delete(self);
  });

  async function handleMessage(data: any) {
    let parsedData: any;
    const answer = (outcome: Outcome) => {
      if (!Number.isInteger(parsedData?.n)) return; // an older site
      const { n } = parsedData;
      const message: SaveAnswer = outcome === "saved" ? { type: "saved", n } : { type: "save_failed", n, again: outcome === "away" };
      ws.send(JSON.stringify(message));
    };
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
        return answer("refused");
      }
      const event = result.data;
      nameWork(event.type);
      if (!getsSaved(event)) return void await processMessage(event);
      const attempt: Attempt = { at: 0, tries: 0, shapeId: shapeIdOf(event) };
      const outcome = await saves.save(attempt.shapeId ?? ws, { type: event.type, from: ws, size: data.length, kept: event.n !== undefined },
        (at, tries) => processMessage(event, Object.assign(attempt, { at, tries })));
      answer(outcome);
    } catch (e) {
      answer("refused");
      console.error("Error processing WS message:", e);
      // The room is gone. Without this, they would go on drawing on a board that saves nothing.
      if ((e as { code?: unknown } | null)?.code === "P2003" && "roomId" in parsedData) await closeIfDeleted(String(parsedData.roomId)).catch(() => {});
    }
  }

  /** One change that is being saved. Whoever was let in once is not asked again, or a change could be refused only because it took long. */
  interface Attempt { at: number, tries: number, shapeId?: string, access?: Awaited<ReturnType<typeof accessFor>> }

  // Messages are handled side by side, so a change can arrive while its new shape is still being saved
  const saving = new Set<Promise<unknown>>();
  ws.on('message', data => {
    const work = watchMessage(() => handleMessage(data)).finally(() => working.delete(work));
    working.add(work);
  });

  async function processMessage(event: ClientMessage, attempt: Attempt = { at: Date.now(), tries: 1 }): Promise<'refused' | void> {
    if (event.type === "join_room") {
      if (!joined.has(event.roomId)) joined.set(event.roomId, null);
      // Someone who only watches sends nothing else, so a failed lookup is retried here.
      for (let tries = 1; ; tries++) {
        try {
          await accessFor(event.roomId);
          break;
        } catch (e) {
          const mayComeBack = isDatabaseAway(e) && Date.now() - attempt.at < TRY_FOR_MS && ws.readyState === WebSocket.OPEN;
          if (tries >= 3 && !mayComeBack) {
            ws.send(JSON.stringify({ type: "room_error", roomId: event.roomId }));
            throw e;
          }
          await new Promise(resolve => setTimeout(resolve, pauseAfter(tries)));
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
      [...self.rooms].forEach(([id, key]) => {
        if (key !== event.roomId) return;
        // Still open under its other key, so they stay among the people in it
        const other = [...roomOf].find(([k, room]) => room === id && joined.has(k))?.[0];
        if (other) self.rooms.set(id, other);
        else leaveRoom(id, self);
      });
      return;
    }

    // From someone who is not in it any more, because nobody can be. The database decides if it is true.
    if (event.type === "room_deleted") return closeIfDeleted(event.roomId);

    // Nothing below runs for a room this connection was not let into.
    const access = attempt.access ??= await accessFor(event.roomId);
    if (!access) {
      // In quotes, so that the log leaves it out: it can be a name that somebody chose
      console.warn(`Ignored ${event.type} from ${userId}: not in room "${event.roomId}"`);
      return 'refused';
    }
    const { roomId } = access;
    busyRooms.add(roomId);
    if (!access.canEdit && WORK_EVENTS.includes(event.type)) return 'refused';
    if (access.role === "CANDIDATE" && WORK_EVENTS.includes(event.type) && attempt.at >= (workLocks.get(roomId) ?? Infinity)) return 'refused';
    /** It may be saved already. Not asked for the others, because it takes time. */
    const maybeSaved = attempt.tries > 1 || ('again' in event && event.again !== undefined);

    switch (event.type) {
      case "chat": {
        const shapeId = attempt.shapeId!;
        const create: Promise<{ id: number }> = maybeSaved
          ? saveOnce(roomId, userId, shapeId, event.message, event.again !== undefined)
          : prismaClient.chat.create({ data: { roomId, message: event.message, userId, shapeId }, select: { id: true } });
        saving.add(create);
        try {
          const { id } = await create;
          broadcastDrawing(roomId, "chat", id, event.message, { message: event.message });
          history.add(roomId, 'shape_added');
        } finally {
          saving.delete(create);
        }
        return;
      }

      case "delete_shape": {
        const deleted = await prismaClient.chat.deleteMany({
          where: rowOf(roomId, event.shapeId)
        });
        broadcast(roomId, { type: "delete_shape", shapeId: event.shapeId });
        if (deleted.count) history.add(roomId, 'shape_deleted');
        return;
      }

      case "update_shape": {
        await Promise.allSettled(saving);
        const existing = await prismaClient.chat.findFirst({
          where: rowOf(roomId, event.shape.id),
          select: { id: true }
        });
        // Someone deleted it. Others would get a shape that is gone after a reload.
        if (!existing) return;
        const message = JSON.stringify({ shape: event.shape });
        await prismaClient.chat.update({
          where: { id: existing.id },
          data: { message, shapeId: event.shape.id },
          select: { id: true }
        });
        broadcastDrawing(roomId, "update_shape", existing.id, message, { shape: event.shape });
        history.add(roomId, 'shape_changed');
        return;
      }

      case "group_message": {
        const createdAt = new Date(attempt.at);
        const before = event.again === undefined ? createdAt : { gte: new Date(attempt.at - event.again - SAID_SLACK_MS) };
        const known = maybeSaved && await prismaClient.roomMessage.findFirst({ where: { roomId, userId, message: event.message, createdAt: before }, select: { id: true } });
        const saved = known || await prismaClient.roomMessage.create({
          data: { roomId, message: event.message, userId, createdAt }
        });
        broadcast(roomId, { type: "group_message", message: event.message, userId, name, id: saved.id });
        return;
      }

      case "call_presence": {
        if (!users.has(self)) return;
        const changed = changePeople(roomId, () => {
          if (event.inCall) self.inCall.add(roomId);
          else self.inCall.delete(roomId);
        });
        // The sender always gets an answer, because a page that just opened asks this way
        if (!changed) ws.send(JSON.stringify({ type: "call_people", roomId: event.roomId, people: peopleInCall(roomId) }));
        return;
      }

      case "laser_pointer":
        broadcastBriefly(roomId, { type: "laser_pointer", userId, name, x: event.x, y: event.y }, ws);
        return;

      case "room_people":
        if (self.rooms.has(roomId)) tellHowMany(roomId, [self]);
        return;

      case "pointer":
        // Not to the sender's other windows either: nobody needs to see their own pointer
        broadcastBriefly(roomId, { type: "pointer", userId, name, x: event.x, y: event.y }, ws, userId);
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
        changeWorkLock(roomId, workLocksAt(state));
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
        changeWorkLock(roomId, workLocksAt(state));
        broadcast(roomId, { type: "interview_state", ...state, serverNow: now });
        return;
      }

      case "member_removed":
        if (!canControlInterview(access.role)) return;
        await recheckEverywhere(roomId);
        return;

      case "sharing_changed":
        if (access.role === "OWNER") await recheckEverywhere(roomId);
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
