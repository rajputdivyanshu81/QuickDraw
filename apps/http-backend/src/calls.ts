import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
    EARLY_JOIN_MINUTES, EndCallSchema, JoinCallSchema, RECORDING_DAYS, RecordCallSchema, RecordingKeySchema,
    ShareRecordingSchema,
    type CallInfo, type CallTicket, type Recording, type RecordingList
} from '@repo/common/call';
import { prismaClient } from '@repo/db/client';
import { getRoomAccess, parseRoomKey, type RoomAccessRole } from '@repo/db/access';
import { candidatePhase, canControlInterview, interviewMode, interviewTimes } from '@repo/db/interview-access';
import { isVoiceReady, takeOutOfVoice } from './ai-interviewer.js';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { boardName } from './room-name.js';
import { limitOf } from './shared.js';
import {
    CALL_TYPE, MAX_CALL_MS, callToken, deleteFile, endCall, enterCall, fileLink, isVideoReady, listFiles, removePerson,
    startRecording, stopRecording
} from './video.js';

const HOUR_MS = 60 * 60_000;
const KEPT_MS = RECORDING_DAYS * 24 * HOUR_MS;
/** A recording lasts as long as a call at most, and then the file needs some time. */
const FILE_READY_MS = MAX_CALL_MS + HOUR_MS;
/** Stream starts a new file every two hours, so after one this long there may be another. */
const LONG_FILE_MS = 1.9 * HOUR_MS;
const CALLS_AT_ONCE = 10;
const MAX_CALLS = 200;
const NOT_FOUND = 'Recording not found';

const iso = (at: Date | null) => at && at.toISOString();

function needsVideo(_req: Request, res: Response, next: NextFunction) {
    if (isVideoReady()) next();
    else res.status(501).json({ message: 'Video calls are not set up on this server yet' });
}

async function enterRoom(req: Request) {
    const userId = userIdOf(req);
    const access = await getRoomAccess(prismaClient, userId, req.params.roomId as string);
    if (access.status === 'missing') throw new HttpError(404, 'Room not found');
    if (access.status === 'denied') throw new HttpError(403, 'You do not have access to this room');
    return { userId, roomId: access.roomId, host: canControlInterview(access.role) };
}

/**
 * For the recordings of a room. The link to one that was shared with the room works for everyone who has it,
 * also when they were never let into the board. It never does in a company interview.
 */
async function enterForRecordings(req: Request) {
    const where = keyOf(req) && parseRoomKey(req.params.roomId as string);
    const room = where && await prismaClient.room.findFirst({ where: { ...where, visibility: 'LINK' }, select: { id: true } });
    return room ? { userId: userIdOf(req), roomId: room.id } : enterRoom(req);
}

async function enterAsHost(req: Request) {
    const viewer = await enterRoom(req);
    if (!viewer.host) throw new HttpError(403, 'Only an interviewer can do this');
    return viewer;
}

const findOpenCall = (roomId: number) =>
    prismaClient.roomCall.findUnique({ where: { openRoomId: roomId }, select: { id: true, createdAt: true } });

/** Frees the room for its next call. */
const closeRow = (id: string, roomId: number) =>
    prismaClient.roomCall.updateMany({ where: { id, openRoomId: roomId }, data: { openRoomId: null } });

/** null when someone else opened one first. */
async function openCall(roomId: number) {
    try {
        return await prismaClient.roomCall.create({ data: { roomId, openRoomId: roomId }, select: { id: true } });
    } catch (e) {
        if ((e as { code?: unknown } | null)?.code !== 'P2002') throw e;
        return null;
    }
}

/** What stops this person from joining, if anything. Only company interviews have such rules. */
async function entryRules(roomId: number, host: boolean, open: { createdAt: Date } | null, isInside = false): Promise<{ opensAt: Date | null; closed: string | null }> {
    const interview = await prismaClient.interview.findUnique({
        where: { roomId },
        select: { ...interviewTimes, startsAt: true, cancelledAt: true, room: { select: { visibility: true } } }
    });
    if (!interview || interviewMode(interview.room.visibility) !== 'company') return { opensAt: null, closed: null };
    const { startsAt, startedAt, endedAt, cancelledAt } = interview;
    if (cancelledAt) return { opensAt: null, closed: 'This interview was cancelled' };
    if (host) return { opensAt: null, closed: null };
    // A call can stay open without anyone in it, or go on with only the interviewers
    const isTooLate = !isInside && (candidatePhase('CANDIDATE', interview) === 'closed' || (endedAt && !open));
    // The interviewers opened this one for themselves. The candidate was never in it.
    const isAnotherCall = endedAt && open && open.createdAt > endedAt;
    if (isTooLate || isAnotherCall) return { opensAt: null, closed: 'This interview has ended' };
    // An interviewer may start early, and then nobody has to wait for the clock
    const opensAt = startsAt && !startedAt ? new Date(startsAt.getTime() - EARLY_JOIN_MINUTES * 60_000) : null;
    return { opensAt: opensAt && opensAt.getTime() > Date.now() ? opensAt : null, closed: null };
}

async function join(req: Request): Promise<CallTicket> {
    const { userId, roomId, host } = await enterRoom(req);
    const { callId } = parse(JoinCallSchema, req.body ?? {});
    const user = await prismaClient.user.findUnique({ where: { id: userId }, select: { name: true } });
    const name = user?.name ?? 'Guest';
    const ticket = (id: string) => ({ ...callToken(userId), callType: CALL_TYPE, callId: id, userId, name, host });

    // Again when the call ended, or someone else opened one, at the same moment
    for (let attempt = 1; attempt <= 3; attempt++) {
        const open = await findOpenCall(roomId);
        if (callId && open?.id !== callId) throw new HttpError(409, 'This call has ended');
        const { opensAt, closed } = await entryRules(roomId, host, open, !!callId);
        if (closed) throw new HttpError(403, closed);
        if (opensAt) throw new HttpError(403, `The call opens ${EARLY_JOIN_MINUTES} minutes before the interview`);
        if (callId) return ticket(callId);

        const call = open ?? await openCall(roomId);
        if (!call) continue;
        if (await enterCall(call.id, { userId, name, host }) === 'ended') {
            await closeRow(call.id, roomId); // Stream ended it at the time limit
            continue;
        }

        // Someone may have ended the call, or removed this person, while Stream was answering
        const [now, access] = await Promise.all([findOpenCall(roomId), getRoomAccess(prismaClient, userId, String(roomId))]);
        if (access.status !== 'ok') {
            void removePerson(call.id, userId).catch(() => {}); // it logs its own failure
            throw new HttpError(403, 'You do not have access to this room');
        }
        if (now?.id !== call.id) {
            void endCall(call.id).catch(() => {});
            throw new HttpError(409, 'This call has just ended. Join again to open a new one.');
        }
        return ticket(call.id);
    }
    throw new HttpError(409, 'The call could not be opened. Try again.');
}

async function removeFromVideo(roomId: number, userId: string): Promise<void> {
    const call = await findOpenCall(roomId);
    if (call) await removePerson(call.id, userId);
}

/** After someone lost their place in a room. Never throws, because they are already out of the room itself. */
export async function removeFromCall(roomId: number, userId: string): Promise<void> {
    // The AI interviewer has a call of its own
    const removed = await Promise.allSettled([isVideoReady() && removeFromVideo(roomId, userId), isVoiceReady() && takeOutOfVoice(userId, roomId)]);
    for (const result of removed) {
        if (result.status === 'rejected') console.error('Could not remove someone from a call:', result.reason instanceof Error ? result.reason.message : result.reason);
    }
}

/** After an interview was cancelled. Never throws, because that is already saved. */
export async function endRoomCall(roomId: number): Promise<void> {
    if (!isVideoReady()) return;
    try {
        const call = await findOpenCall(roomId);
        if (!call) return;
        await closeRow(call.id, roomId);
        await endCall(call.id);
    } catch (e) {
        console.error('Could not end the call of a cancelled interview:', e instanceof Error ? e.message : e);
    }
}

const recordingFields = { id: true, startedAt: true, endedAt: true, shared: true } as const;
const roomFields = { id: true, slug: true, title: true, visibility: true, track: true, interview: { select: { title: true } } } as const;
interface RecordingRow { id: number; startedAt: Date; endedAt: Date; shared: boolean }
interface RoomRow {
    id: number; slug: string; title: string | null; visibility: 'LINK' | 'PRIVATE'; track: 'HLD' | 'LLD' | null; interview: { title: string | null } | null;
}

/** Candidates read this too, so it never names the problem. */
function titleOf({ id, slug, title, visibility, track, interview }: RoomRow): string {
    if (interview?.title) return interview.title;
    const isCompany = interviewMode(visibility) === 'company';
    if (interview && track) return `${track} ${isCompany ? 'interview' : 'practice'}`;
    if (interview && isCompany) return 'Interview';
    return boardName({ title, slug }) ?? `Room ${id}`;
}

const view = (row: RecordingRow, room: RoomRow, callId: string, host: boolean): Recording => ({
    id: row.id,
    roomId: room.id,
    title: titleOf(room),
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt.toISOString(),
    keptUntil: new Date(row.endedAt.getTime() + KEPT_MS).toISOString(),
    canManage: host,
    ...(host && { shared: row.shared, audience: interviewMode(room.visibility) === 'company' ? 'candidate' as const : 'room' as const, key: callId })
});

/** The numbers of rooms and recordings can be guessed, so someone who is not a member also needs the id of the call. */
const hasKey = (role: RoomAccessRole, callId: string, key: string | undefined) => !['GUEST', 'EDITOR', 'VIEWER'].includes(role) || key === callId;
/** One that is not valid counts as none, so the answer does not differ. */
const keyOf = (req: Request) => RecordingKeySchema.safeParse(req.query.key).data;

const isKept = ({ endedAt }: { endedAt: Date }) => endedAt.getTime() + KEPT_MS > Date.now();

/** Writes down the files that were finished since the last look, and returns all of them. */
async function saveNewFiles(callId: string): Promise<RecordingRow[]> {
    const files = await listFiles(callId);
    // Rows that exist stay as they are, so what was shared stays shared
    if (files.length) {
        await prismaClient.callRecording.createMany({ data: files.map(file => ({ callId, ...file })), skipDuplicates: true });
    }
    return prismaClient.callRecording.findMany({ where: { callId }, select: recordingFields });
}

/** Deletes the file, and then forgets about it. */
async function deleteRecording(row: { id: number; callId: string; sessionId: string; filename: string }) {
    await deleteFile(row.callId, row.sessionId, row.filename);
    await prismaClient.$transaction(async tx => {
        const { count } = await tx.callRecording.deleteMany({ where: { id: row.id } });
        // Otherwise the list would wait for this file. One recording can have several files, so stop at zero.
        if (count) {
            await tx.roomCall.updateMany({
                where: { id: row.callId, recordingsStarted: { gt: 0 } }, data: { recordingsStarted: { decrement: 1 } }
            });
        }
    });
}

/** Everything the calls of a room left behind. Refused while a file is still being made. */
async function finishedFiles(roomId: number) {
    const calls = await prismaClient.roomCall.findMany({
        where: { roomId }, select: { id: true, openRoomId: true, recordingsStarted: true, recordedAt: true }
    });
    const files: Parameters<typeof deleteRecording>[0][] = [];
    for (const { id, recordingsStarted, recordedAt } of calls) {
        if (!recordedAt) continue;
        await saveNewFiles(id);
        const rows = await prismaClient.callRecording.findMany({
            where: { callId: id }, select: { id: true, callId: true, sessionId: true, filename: true, startedAt: true, endedAt: true }
        });
        // A long file is never the last one of its recording, so it does not count.
        const finished = rows.filter(({ startedAt, endedAt }) => endedAt.getTime() - startedAt.getTime() <= LONG_FILE_MS).length;
        // The missing file would come later, and then nobody could delete it
        if (finished < recordingsStarted && recordedAt.getTime() + FILE_READY_MS > Date.now()) {
            throw new HttpError(409, 'A recording of this board is not finished yet. Stop it or wait until it is ready, and then delete the board.');
        }
        files.push(...rows);
    }
    return { calls, files };
}

/** Throws when deleteRoomRecordings would refuse now. Deletes nothing. */
export async function checkRoomRecordings(roomId: number): Promise<void> {
    if (isVideoReady()) await finishedFiles(roomId);
}

/** Before a room is deleted: ends its call and deletes the files. If this fails, the room must stay, so that it can be tried again. */
export async function deleteRoomRecordings(roomId: number): Promise<void> {
    if (!isVideoReady()) return;
    const { calls, files } = await finishedFiles(roomId);
    const open = calls.find(call => call.openRoomId !== null);
    if (open) {
        await closeRow(open.id, roomId);
        await endCall(open.id).catch(async e => {
            // Open again, or the next try would not know that there is a call to end. A newer call takes its place.
            await prismaClient.roomCall.updateMany({ where: { id: open.id }, data: { openRoomId: roomId } }).catch(() => {});
            throw e;
        });
    }
    for (const file of files) await deleteRecording(file);
}

type WhichRooms = { id: number } | { OR: [{ adminId: string }, { members: { some: { userId: string } } }] };

async function listRecordings(userId: string, room: WhichRooms, key?: string): Promise<RecordingList> {
    const rows = await prismaClient.roomCall.findMany({
        // recordedAt is when the last recording started, so it can be a whole call older than the file
        where: { room, recordedAt: { gte: new Date(Date.now() - KEPT_MS - MAX_CALL_MS) } },
        orderBy: { recordedAt: 'desc' },
        take: MAX_CALLS,
        select: {
            id: true, recordingsStarted: true, recordedAt: true, recordings: { select: recordingFields },
            room: { select: { ...roomFields, adminId: true, members: { where: { userId }, select: { role: true } } } }
        }
    });
    const calls = rows.map(row => {
        const role: RoomAccessRole = row.room.adminId === userId ? 'OWNER' : row.room.members[0]?.role ?? 'GUEST';
        return { ...row, role, files: row.recordings as RecordingRow[], host: canControlInterview(role) };
    }).filter(({ id, role }) => hasKey(role, id, key));

    let incomplete = false;
    const unsure = calls.filter(({ host, files, recordingsStarted }) => host // new files are not shared, so nobody else would see them
        && (files.length < recordingsStarted || files.some(f => f.endedAt.getTime() - f.startedAt.getTime() > LONG_FILE_MS)));
    for (let i = 0; i < unsure.length; i += CALLS_AT_ONCE) {
        // One call that fails must not hide the recordings of all the others
        const results = await Promise.allSettled(unsure.slice(i, i + CALLS_AT_ONCE).map(async call => {
            call.files = await saveNewFiles(call.id);
        }));
        if (results.some(r => r.status === 'rejected')) incomplete = true;
    }

    return {
        recordings: calls
            .flatMap(({ id, files, room, host }) => files.filter(f => isKept(f) && (host || f.shared)).map(f => view(f, room, id, host)))
            .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
        processing: calls
            .filter(({ host, files, recordingsStarted, recordedAt }) =>
                host && files.length < recordingsStarted && recordedAt!.getTime() + FILE_READY_MS > Date.now())
            .map(({ room, recordedAt }) => ({ roomId: room.id, title: titleOf(room), startedAt: recordedAt!.toISOString() })),
        incomplete
    };
}

/** A recording this person may watch. Anything else looks as if it does not exist. */
async function findRecording(req: Request) {
    const id = rowId(req.params.id as string, NOT_FOUND);
    const row = await prismaClient.callRecording.findUnique({
        where: { id },
        select: { ...recordingFields, callId: true, sessionId: true, filename: true, call: { select: { room: { select: roomFields } } } }
    });
    if (!row) throw new HttpError(404, NOT_FOUND);
    const access = await getRoomAccess(prismaClient, userIdOf(req), String(row.call.room.id));
    const role = access.status === 'ok' ? access.role : row.call.room.visibility === 'LINK' ? 'GUEST' : null;
    const host = !!role && canControlInterview(role);
    if (!role || (!host && !row.shared) || !hasKey(role, row.callId, keyOf(req))) throw new HttpError(404, NOT_FOUND);
    return { row, room: row.call.room, host };
}

async function findOwnRecording(req: Request) {
    const found = await findRecording(req);
    if (!found.host) throw new HttpError(403, 'Only an interviewer can do this');
    return found;
}

/** Video calls and their recordings. They work in every room, with or without an interview. */
export function createCallsRouter(): Router {
    const router = Router();
    // On each route, because this router sits at the root and must not ask others for a login
    const ready = [middleware, needsVideo];

    const joinLimiter = limitOf('join-call', {
        windowMs: 60 * 1000,
        limit: 20,
        keyGenerator: userIdOf,
        message: { message: 'Too many attempts, please try again in a minute' }
    });

    router.get('/rooms/:roomId/call', middleware, handle(async (req): Promise<CallInfo> => {
        const { roomId, host } = await enterRoom(req);
        const rules = await entryRules(roomId, host, await findOpenCall(roomId));
        return { available: isVideoReady(), host, opensAt: iso(rules.opensAt), closed: !!rules.closed };
    }));

    router.post('/rooms/:roomId/call', ready, joinLimiter, handle(async (req, res) => {
        res.set('Cache-Control', 'no-store');
        return join(req);
    }));

    router.delete('/rooms/:roomId/call', ready, handle(async req => {
        const { roomId } = await enterAsHost(req);
        const { callId } = parse(EndCallSchema, req.body ?? {});
        // A second try, after Stream did not answer the first, must not end a newer call
        const call = await prismaClient.roomCall.findFirst({
            where: { roomId, ...(callId && { id: callId }) }, orderBy: { createdAt: 'desc' }, select: { id: true }
        });
        if (call) {
            await closeRow(call.id, roomId); // first, so nobody can join a call that is about to end
            await endCall(call.id);
        }
        return { success: true };
    }));

    router.put('/rooms/:roomId/call/recording', ready, handle(async req => {
        const { roomId } = await enterAsHost(req);
        const { recording } = parse(RecordCallSchema, req.body);
        const call = await findOpenCall(roomId);
        if (!recording) {
            if (call) await stopRecording(call.id);
            return { recording };
        }
        if (!call) throw new HttpError(409, 'Join the call before you record it');
        if (await startRecording(call.id)) {
            try {
                await prismaClient.roomCall.update({
                    where: { id: call.id },
                    data: { recordingsStarted: { increment: 1 }, recordedAt: new Date() },
                    select: { id: true }
                });
            } catch (e) {
                // Nobody would ever find this file, so do not go on filming people
                await stopRecording(call.id).catch(() => {});
                throw e;
            }
        }
        return { recording };
    }));

    router.get('/rooms/:roomId/recordings', ready, handle(async req => {
        const { userId, roomId } = await enterForRecordings(req);
        return listRecordings(userId, { id: roomId }, keyOf(req));
    }));

    router.get('/recordings', ready, handle(async req => {
        const userId = userIdOf(req);
        return listRecordings(userId, { OR: [{ adminId: userId }, { members: { some: { userId } } }] });
    }));

    router.get('/recordings/:id/link', ready, handle(async (req, res) => {
        const { row } = await findRecording(req);
        const url = isKept(row) ? await fileLink(row.callId, row.filename) : undefined;
        if (!url) throw new HttpError(404, NOT_FOUND);
        res.set('Cache-Control', 'no-store');
        return { url };
    }));

    router.put('/recordings/:id/share', ready, handle(async req => {
        const { row, room, host } = await findOwnRecording(req);
        const { shared } = parse(ShareRecordingSchema, req.body);
        const { count } = await prismaClient.callRecording.updateMany({ where: { id: row.id }, data: { shared } });
        if (count === 0) throw new HttpError(404, NOT_FOUND);
        return { recording: view({ ...row, shared }, room, row.callId, host) };
    }));

    router.delete('/recordings/:id', ready, handle(async req => {
        const { row } = await findOwnRecording(req);
        await deleteRecording(row);
        return { success: true };
    }));

    return router;
}
