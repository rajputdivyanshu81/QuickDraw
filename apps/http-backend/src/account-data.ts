import type { AccountDataPart } from '@repo/common/account';
import { prismaClient } from '@repo/db/client';
import { boardName, isPracticeRoom } from './room-name.js';

/** A part ends after this many characters, so that no answer needs much memory. Pictures on boards are large. */
const PART_CHARS = 8_000_000;
/** The most of one board. More than this is a board that no browser opens well either. */
const BOARD_CHARS = 25_000_000;
const ROWS = 200;

function shapeOf(message: string): unknown {
    try {
        return (JSON.parse(message) as { shape?: unknown }).shape ?? null;
    } catch {
        return null;
    }
}

async function drawingOf(roomId: number) {
    const shapes: unknown[] = [];
    let chars = 0;
    for (let after = 0; ;) {
        const rows = await prismaClient.chat.findMany({ where: { roomId, id: { gt: after } }, orderBy: { id: 'asc' }, take: ROWS, select: { id: true, message: true } });
        for (const row of rows) {
            chars += row.message.length;
            if (chars > BOARD_CHARS) return { shapes, chars, incomplete: true };
            shapes.push(shapeOf(row.message));
        }
        if (rows.length < ROWS) return { shapes, chars, incomplete: false };
        after = rows[rows.length - 1]!.id;
    }
}

/** A room this person made, with everything in it that is theirs. What others wrote about a candidate is not. */
async function ownRoom(userId: string, id: number) {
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
    const { shapes, chars, incomplete } = await drawingOf(id);
    const { interview, codeDocument } = room;
    const code = codeDocument && Buffer.from(codeDocument.state).toString('base64');
    return {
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
            shapes,
            ...(incomplete && { incomplete })
        }
    };
}

async function basics(userId: string): Promise<Record<string, unknown[]>> {
    const [profile, questions, practice, submissions, days, candidate, scorecards, payments] = await Promise.all([
        prismaClient.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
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
        prismaClient.payment.findMany({ where: { userId }, select: { txnId: true, amount: true, status: true, createdAt: true } })
    ]);
    const notes = await prismaClient.interviewNote.findMany({
        where: { authorId: userId, interview: { room: { adminId: { not: userId } } } },
        select: { body: true, updatedAt: true, interview: { select: { title: true } } }
    });
    return {
        profile: profile ? [profile] : [],
        questions,
        practice,
        submissions,
        practiceDays: days.map(({ day }) => day.toISOString().slice(0, 10)),
        interviewsAsCandidate: candidate,
        scorecardsForOthers: scorecards,
        notesForOthers: notes,
        payments
    };
}

/** What this person made or what is about them, one part at a time. Nothing that is private to somebody else. */
export async function accountData(userId: string, from?: string): Promise<AccountDataPart> {
    if (!from) return { data: await basics(userId), next: 'rooms:0' };
    const [section, after] = [from.split(':')[0]!, Math.min(Number(from.split(':')[1]), 2147483647)];

    if (section === 'rooms') {
        const rooms: unknown[] = [];
        let chars = 0;
        const ids = await prismaClient.room.findMany({ where: { adminId: userId, id: { gt: after } }, orderBy: { id: 'asc' }, take: 20, select: { id: true } });
        for (const { id } of ids) {
            const room = await ownRoom(userId, id);
            if (room) {
                rooms.push(room.view);
                chars += room.chars;
            }
            if (chars > PART_CHARS) return { data: { rooms }, next: `rooms:${id}` };
        }
        return { data: { rooms }, next: ids.length ? `rooms:${ids[ids.length - 1]!.id}` : 'messages:0' };
    }

    const page = { orderBy: { id: 'asc' as const }, take: ROWS };
    if (section === 'messages') {
        const rows = await prismaClient.roomMessage.findMany({ ...page, where: { userId, id: { gt: after } }, select: { id: true, roomId: true, message: true, createdAt: true } });
        return {
            data: { messages: rows.map(({ roomId, message, createdAt }) => ({ room: roomId, message, createdAt })) },
            next: rows.length === ROWS ? `messages:${rows[ROWS - 1]!.id}` : 'drawings:0'
        };
    }
    // Few rows at a time, because one can hold a picture
    const rows = await prismaClient.chat.findMany({ ...page, take: 20, where: { userId, id: { gt: after }, room: { adminId: { not: userId } } }, select: { id: true, roomId: true, message: true } });
    return {
        data: { drawingsOnOtherBoards: rows.map(({ roomId, message }) => ({ room: roomId, shape: shapeOf(message) })) },
        next: rows.length === 20 ? `drawings:${rows[19]!.id}` : null
    };
}
