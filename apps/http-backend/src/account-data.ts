import type { AccountDataPart } from '@repo/common/account';
import { Prisma, prismaClient } from '@repo/db/client';
import { fromCopy, type ReadCopy } from '@repo/db/read-copy';
import { NO_NAME } from '@repo/db/user-sync';
import { HttpError } from './http.js';
import { blocksOf } from './email.js';
import { withPictureLink } from './pictures.js';
import { boardName, isPracticeRoom } from './room-name.js';
import { verifiedEmails } from './verified-emails.js';

/** A part ends after this many characters, so that no answer needs much memory. Pictures on boards are large. */
const PART_CHARS = 8_000_000;
const ROWS = 200;

async function shapeOf({ roomId, message }: { roomId: number; message: string }): Promise<unknown> {
    let shape: unknown;
    try {
        shape = (JSON.parse(message) as { shape?: unknown }).shape ?? null;
    } catch {
        return null;
    }
    return withPictureLink(roomId, shape);
}

/** As many shapes as fit into one part, and at least one. One shape can hold a picture, so their sizes are asked for first. */
async function drawings(db: ReadCopy, filter: Prisma.Sql, after: number) {
    const sizes = await db.$queryRaw<{ id: number; chars: number }[]>`
        SELECT c."id", length(c."message") AS "chars" FROM "Chat" c JOIN "Room" r ON r."id" = c."roomId"
        WHERE ${filter} AND c."id" > ${after} ORDER BY c."id" LIMIT ${ROWS}`;
    let chars = 0;
    const ids: number[] = [];
    for (const size of sizes) {
        if (ids.length && chars + size.chars > PART_CHARS) break;
        chars += size.chars;
        ids.push(size.id);
    }
    const rows = ids.length
        ? await db.chat.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' }, select: { roomId: true, message: true } })
        : [];
    const isAll = ids.length === sizes.length && sizes.length < ROWS;
    return { rows, chars, next: isAll ? null : ids[ids.length - 1]! };
}

/** `next`: the last shape that is in this part, when there are more. */
async function drawingOf(db: ReadCopy, roomId: number, after = 0) {
    const shapes: unknown[] = [];
    let chars = 0, next: number | null = after;
    do {
        const part = await drawings(db, Prisma.sql`c."roomId" = ${roomId}`, next);
        for (const row of part.rows) shapes.push(await shapeOf(row));
        chars += part.chars;
        next = part.next;
    } while (next !== null && chars < PART_CHARS);
    return { shapes, chars, next };
}

/** A room this person made, with everything in it that is theirs. What others wrote about a candidate is not. `db` is only for the drawings. */
async function ownRoom(db: ReadCopy, userId: string, id: number) {
    const room = await prismaClient.room.findUnique({
        where: { id },
        select: {
            id: true, slug: true, title: true, createdAt: true, visibility: true, track: true, problemId: true, document: true,
            codeDocument: { select: { state: true } },
            interview: {
                select: {
                    title: true, startsAt: true, startedAt: true, endedAt: true, cancelledAt: true, candidateNotes: true,
                    notes: { where: { authorId: userId }, select: { body: true } },
                    reviews: { where: { OR: [{ authorId: userId }, { author: 'AI' }] }, select: { author: true, scores: true, summary: true, createdAt: true } }
                }
            }
        }
    });
    if (!room) return null; // deleted a moment ago
    const { shapes, chars, next } = await drawingOf(db, id);
    const { interview, codeDocument } = room;
    const code = codeDocument && Buffer.from(codeDocument.state).toString('base64');
    return {
        next,
        chars: chars + (code?.length ?? 0) + (room.document?.length ?? 0),
        view: {
            room: id,
            kind: interview ? (room.visibility === 'PRIVATE' ? 'interview' : 'practice round') : isPracticeRoom(room) ? 'practice problem' : 'board',
            name: boardName(room),
            createdAt: room.createdAt,
            ...(room.track && { track: room.track, problem: room.problemId }),
            ...(interview && {
                interview: {
                    ...interview,
                    notes: interview.notes.map(n => n.body),
                    // Feedback of the AI is about them only when they practised
                    reviews: interview.reviews.filter(r => r.author === 'HUMAN' || room.visibility === 'LINK')
                }
            }),
            documentHtml: room.document ?? '',
            // The browser turns this into files
            code,
            shapes
        }
    };
}

/** As many of these rooms as fit into one part. */
async function ownRooms(db: ReadCopy, userId: string, ids: number[]) {
    const rooms: unknown[] = [];
    let chars = 0;
    for (const id of ids) {
        const room = await ownRoom(db, userId, id);
        if (room) {
            rooms.push(room.view);
            chars += room.chars;
            if (room.next !== null) return { data: { rooms }, next: `shapes:${id}:${room.next}` };
        }
        if (chars > PART_CHARS) return { data: { rooms }, next: `rooms:${id}` };
    }
    return { data: { rooms }, next: `rooms:${ids[ids.length - 1]!}` };
}

/** What rooms of others are called, for the rooms that this person is still in. */
async function namesFor(userId: string, roomIds: number[]): Promise<(roomId: number) => { roomName: string } | undefined> {
    const rooms = await prismaClient.room.findMany({
        where: { id: { in: [...new Set(roomIds)] }, OR: [{ adminId: userId }, { members: { some: { userId } } }] },
        select: { id: true, slug: true, title: true, interview: { select: { title: true } } }
    });
    const names = new Map(rooms.map(room => [room.id, room.interview?.title ?? boardName(room)]));
    return id => {
        const roomName = names.get(id);
        return roomName ? { roomName } : undefined;
    };
}

async function basics(userId: string): Promise<Record<string, unknown[]>> {
    // The address in our database is made up when the login token has none
    const emails = await verifiedEmails(userId);
    if (!emails) throw new HttpError(502, 'The login service did not answer, so your email address is missing. Try again in a moment.');
    const [teams, profile, questions, practice, submissions, days, candidate, scorecards, payments, voiceCalls] = await Promise.all([
        prismaClient.teamMember.findMany({ where: { userId }, select: { role: true, createdAt: true, team: { select: { name: true } } } }),
        prismaClient.user.findUnique({ where: { id: userId }, select: { name: true } }),
        prismaClient.interviewQuestion.findMany({ where: { ownerId: userId }, select: { content: true, createdAt: true, updatedAt: true } }),
        prismaClient.dsaProgress.findMany({ where: { userId }, select: { problemId: true, triedAt: true, solvedAt: true, language: true } }),
        prismaClient.dsaSubmission.findMany({
            where: { userId }, orderBy: { createdAt: 'asc' },
            select: { problemId: true, language: true, code: true, passed: true, total: true, accepted: true, createdAt: true }
        }),
        prismaClient.dsaDay.findMany({ where: { userId }, orderBy: { day: 'asc' }, select: { day: true } }),
        prismaClient.interview.findMany({
            where: { room: { adminId: { not: userId }, members: { some: { userId, role: 'CANDIDATE' } } } },
            // Only what they can see in the app too. The question can still be secret, and who scored them always is.
            select: {
                title: true, startsAt: true, startedAt: true, endedAt: true, cancelledAt: true, candidateNotes: true,
                reviews: { where: { shared: true }, select: { author: true, scores: true, summary: true, createdAt: true } }
            }
        }),
        prismaClient.interviewReview.findMany({
            where: { authorId: userId, author: 'HUMAN', interview: { room: { adminId: { not: userId } } } },
            select: { scores: true, summary: true, createdAt: true, interview: { select: { title: true } } }
        }),
        prismaClient.payment.findMany({ where: { userId }, select: { txnId: true, amount: true, status: true, createdAt: true } }),
        prismaClient.voiceCall.findMany({ where: { userId }, orderBy: { startedAt: 'asc' }, select: { roomId: true, startedAt: true, endedAt: true, minutes: true } })
    ]);
    const notes = await prismaClient.interviewNote.findMany({
        where: { authorId: userId, interview: { room: { adminId: { not: userId } } } },
        select: { body: true, updatedAt: true, interview: { select: { title: true } } }
    });
    const blocks = await blocksOf(emails);
    return {
        // Only when there is something to say: we stopped writing to one of their addresses
        ...(blocks.length && { emailsStopped: blocks }),
        profile: [{ name: profile && profile.name !== NO_NAME ? profile.name : null, email: emails[0] ?? null, otherEmails: emails.slice(1) }],
        teams: teams.map(({ role, createdAt, team }) => ({ name: team.name, role, joinedAt: createdAt })),
        questions,
        practice,
        submissions,
        practiceDays: days.map(({ day }) => day.toISOString().slice(0, 10)),
        interviewsAsCandidate: candidate,
        scorecardsForOthers: scorecards,
        notesForOthers: notes,
        payments,
        // With the AI interviewer, this month
        voiceCalls: voiceCalls.map(({ roomId, ...call }) => ({ room: roomId, ...call }))
    };
}

/** What this person made or what is about them, one part at a time. Nothing that is private to somebody else. */
export async function accountData(userId: string, from?: string): Promise<AccountDataPart> {
    // The browser checks that all parts are about the same person
    return { owner: userId, ...await partOf(userId, from) };
}

async function partOf(userId: string, from?: string): Promise<Omit<AccountDataPart, 'owner'>> {
    if (!from) return { data: await basics(userId), next: 'rooms:0' };
    const [section, ...numbers] = from.split(':');
    const [after = 0, shape] = numbers.map(n => Math.min(Number(n), 2147483647));

    if (section === 'shapes') {
        const isOwn = await prismaClient.room.count({ where: { id: after, adminId: userId } });
        if (!isOwn) return { data: {}, next: `rooms:${after}` }; // deleted meanwhile
        const { shapes, next } = await fromCopy(db => drawingOf(db, after, shape));
        return { data: { moreShapes: [{ room: after, shapes }] }, next: next === null ? `rooms:${after}` : `shapes:${after}:${next}` };
    }

    if (section === 'rooms') {
        const ids = await prismaClient.room.findMany({ where: { adminId: userId, id: { gt: after } }, orderBy: { id: 'asc' }, take: 20, select: { id: true } });
        if (!ids.length) return { data: { rooms: [] }, next: 'messages:0' };
        return fromCopy(db => ownRooms(db, userId, ids.map(room => room.id)));
    }

    const page = { orderBy: { id: 'asc' as const }, take: ROWS };
    if (section === 'messages') {
        const rows = await prismaClient.roomMessage.findMany({ ...page, where: { userId, id: { gt: after } }, select: { id: true, roomId: true, message: true, createdAt: true } });
        const nameOf = await namesFor(userId, rows.map(row => row.roomId));
        return {
            data: { messages: rows.map(({ roomId, message, createdAt }) => ({ room: roomId, ...nameOf(roomId), message, createdAt })) },
            next: rows.length === ROWS ? `messages:${rows[ROWS - 1]!.id}` : 'drawings:0'
        };
    }
    const { rows, next } = await fromCopy(db => drawings(db, Prisma.sql`c."userId" = ${userId} AND r."adminId" <> ${userId}`, after));
    const nameOf = await namesFor(userId, rows.map(row => row.roomId));
    return {
        data: { drawingsOnOtherBoards: await Promise.all(rows.map(async row => ({ room: row.roomId, ...nameOf(row.roomId), shape: await shapeOf(row) }))) },
        next: next === null ? null : `drawings:${next}`
    };
}
