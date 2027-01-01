import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { AccountDataSchema, DeleteAccountSchema, type AccountSummary, type DeleteAccountResult } from '@repo/common/account';
import { prismaClient } from '@repo/db/client';
import { DELETED_ACCOUNT, forgetUser } from '@repo/db/user-sync';
import { accountData } from './account-data.js';
import { deleteLogin, personOf, type Person } from './account-login.js';
import { forgetBlocks } from './email.js';
import { checkRoomRecordings, deleteRoomRecordings, removeFromCall } from './calls.js';
import { HttpError, handle, parse, userIdOf } from './http.js';
import { cancelForDeletion, stillPlanned } from './interviews.js';
import { takeOutOfTeam } from './leave-team.js';
import { middlewareForDeletion } from './middleware.js';
import { stopReminders, syncReminders, syncRemindersLater } from './reminders.js';
import { practiceRooms } from './room-name.js';
import { deleteRows } from './rooms.js';
import { forgetPerson, isVideoReady } from './video.js';
import { limitOf, forget, oneAtATime, remember } from './shared.js';

/** One request works this long at most. The browser asks again until everything is gone. */
const WORK_MS = 15_000;
const MIN_WORK_MS = 5_000;
const ROOMS_AT_ONCE = 4;
const ROOMS_PER_LOOK = 40;
const NOBODY = 'Deleted account';
/** At the start of the made-up address while the login is not deleted yet. */
const PENDING = 'pending-';
const NO_CANDIDATE = 'Deleted candidate';

const isDeleted = async (id: string) =>
    (await prismaClient.user.findUnique({ where: { id }, select: { password: true } }))?.password === DELETED_ACCOUNT;

/** Interviews of others where this person is the candidate. */
const asCandidate = (userId: string) => ({ adminId: { not: userId }, members: { some: { userId, role: 'CANDIDATE' as const } } });
/** Rounds of a team with other people in it. They stay there, and somebody else takes them over. */
const teamRounds = (userId: string) => ({ interview: { team: { members: { some: { userId: { not: userId } } } } } });
/** What goes with the account. */
const ownRooms = (userId: string) => ({ adminId: userId, NOT: teamRounds(userId) });
/** Calls that have a file, or may still get one. The video service deletes every file after two weeks. */
const recorded = () => ({
    recordedAt: { not: null },
    OR: [{ recordings: { some: {} } }, { recordingsStarted: { gt: 0 }, recordedAt: { gt: new Date(Date.now() - 15 * 86_400_000) } }]
});

async function summary(userId: string): Promise<AccountSummary> {
    if (await isDeleted(userId)) return { started: true };
    const own = ownRooms(userId);
    /** Nobody else is in it, so it goes too */
    const alone = { members: { every: { userId }, some: {} } };
    const [teams, ownTeams, candidates, boards, problems, submissions, questions, messages, interviews, planned, practiceRounds, candidateIn, recordings] = await Promise.all([
        prismaClient.teamMember.count({ where: { userId, team: { members: { some: { userId: { not: userId } } } } } }),
        prismaClient.team.count({ where: alone }),
        prismaClient.candidate.count({ where: { team: alone } }),
        prismaClient.room.count({ where: { adminId: userId, interview: null, NOT: practiceRooms } }),
        prismaClient.dsaProgress.count({ where: { userId } }),
        prismaClient.dsaSubmission.count({ where: { userId } }),
        prismaClient.interviewQuestion.count({ where: { ownerId: userId, NOT: { team: { members: { some: { userId: { not: userId } } } } } } }),
        prismaClient.roomMessage.count({ where: { userId } }),
        prismaClient.interview.count({ where: { room: { ...own, visibility: 'PRIVATE' } } }),
        prismaClient.interview.count({ where: { ...stillPlanned(), room: { ...own, visibility: 'PRIVATE' } } }),
        prismaClient.interview.count({ where: { room: { ...own, visibility: 'LINK' } } }),
        prismaClient.interview.count({ where: { room: asCandidate(userId) } }),
        prismaClient.callRecording.count({ where: { call: { room: { OR: [own, asCandidate(userId)] } } } })
    ]);
    return { started: false, counts: { teams, ownTeams, candidates, boards, problems, submissions, questions, messages, interviews, planned, practiceRounds, candidateIn, recordings } };
}

/**
 * First of all, because this is what can be refused: a file that is not ready cannot be deleted yet. All rooms are
 * checked before the first file goes, so usually nothing is gone then. false when the time ran out.
 */
async function deleteRecordings(userId: string, until: number): Promise<boolean> {
    const calls = await prismaClient.roomCall.findMany({
        where: { ...recorded(), room: { OR: [ownRooms(userId), asCandidate(userId)] } }, select: { roomId: true }, distinct: ['roomId']
    });
    if (calls.length && !isVideoReady()) throw new HttpError(502, 'The video service is not set up, so your call recordings cannot be deleted now.');
    const orNotReady = (e: unknown) => {
        if (!(e instanceof HttpError && e.status === 409)) throw e;
        throw new HttpError(409, 'The recording of one of your calls is not ready yet, so it cannot be deleted. Stop it, or try again when it is ready. That can take a few minutes.');
    };
    for (let i = 0; i < calls.length; i += ROOMS_AT_ONCE) {
        await Promise.all(calls.slice(i, i + ROOMS_AT_ONCE).map(({ roomId }) => checkRoomRecordings(roomId))).catch(orNotReady);
    }
    // However long that took, every request deletes something. Otherwise the next one would start at the same place.
    const end = Math.max(until, Date.now() + MIN_WORK_MS);
    for (const { roomId } of calls) {
        if (Date.now() > end) return false;
        await deleteRoomRecordings(roomId).catch(orNotReady);
    }
    return true;
}

/** Before their rooms go, so that the rounds, scores and questions of a team are not among them. */
async function leaveTeams(userId: string): Promise<void> {
    const teams = await prismaClient.teamMember.findMany({ where: { userId }, select: { teamId: true } });
    for (const { teamId } of teams) {
        const left = await takeOutOfTeam(teamId, userId, { by: userId, accountDeleted: true });
        for (const roomId of left?.roomIds ?? []) await removeFromCall(roomId, userId);
        // What fails here is tried again by the daily run
        for (const id of left?.reminderIds ?? []) await syncReminders(id).catch(e => console.error('Could not update the reminders of an interview:', e instanceof Error ? e.message : e));
    }
}

/** Teams that had this person as a candidate keep the rounds and the decision, and no longer know who it was. */
async function leaveCandidatePages(userId: string, person: Person): Promise<void> {
    // And teams that invited them by email forget the address
    await prismaClient.teamInvite.deleteMany({ where: { email: { in: person.emails } } });
    await forgetBlocks(person.emails);
    const isTheirs = { OR: [{ email: { in: person.emails } }, { interviews: { some: { room: { members: { some: { userId, role: 'CANDIDATE' as const } } } } } }] };
    const pages = await prismaClient.candidate.findMany({ where: isTheirs, select: { id: true } });
    for (const { id } of pages) {
        await prismaClient.$transaction(async tx => {
            await tx.$queryRaw`SELECT "id" FROM "Candidate" WHERE "id" = ${id} FOR UPDATE`;
            // The team may have given the page to somebody else since we looked
            const page = await tx.candidate.findFirst({ where: { id, ...isTheirs }, select: { name: true, email: true, notes: true } });
            if (!page) return;
            await tx.candidate.updateMany({ where: { id }, data: { name: NO_CANDIDATE, email: null, notes: withoutPerson(page, person) } });
        });
    }
}

/** false when the time ran out before everything was gone. */
async function deleteOwnRooms(userId: string, until: number, notTold: Set<string>): Promise<boolean> {
    for (;;) {
        const rooms = await prismaClient.room.findMany({
            where: { adminId: userId }, orderBy: { id: 'asc' }, take: ROOMS_PER_LOOK, select: { id: true, interview: { select: { id: true } } }
        });
        if (!rooms.length) return true;
        const work = async () => {
            for (let room = rooms.shift(); room; room = rooms.shift()) {
                if (Date.now() > until) return;
                if (room.interview) await cancelForDeletion(userId, room.id, email => notTold.add(email));
                await deleteRoomRecordings(room.id);
                await deleteRows(room.id);
            }
        };
        // All of them finish before an error goes on, so that nothing is still running behind the answer
        const results = await Promise.allSettled(Array.from({ length: ROOMS_AT_ONCE }, work));
        const failed = results.find(r => r.status === 'rejected');
        if (failed) throw failed.reason;
        if (Date.now() > until) return !await prismaClient.room.count({ where: { adminId: userId } });
    }
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** What we write in place of a name */
const SOMEONE = 'the candidate';
/** Takes a name or an address out of a text that others wrote. */
export function without(text: string | null, { emails, names }: Person): string | null {
    const replace = (from: string, known: string[], before: string, after: string) =>
        known.length ? from.replace(new RegExp(`(?<!${before})(?:${known.map(escaped).join('|')})(?!${after})`, 'giu'), SOMEONE) : from;
    if (!text) return text;
    // jo.ann@x.test and ann@x.test.au are the addresses of others, but a full stop can follow
    const withoutEmails = replace(text, emails, '[\\p{L}\\p{N}._%+-]', '[\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}]');
    return replace(withoutEmails, names, '[\\p{L}\\p{N}]', '[\\p{L}\\p{N}]');
}

/** The notes on the page of a candidate, without that person. "Asha" alone is this candidate too, and not any word. */
export function withoutPerson(page: { name: string; email: string | null; notes: string }, person: Person): string {
    // A page that was cleared before has no name to look for
    const name = page.name === NO_CANDIDATE ? '' : page.name;
    const notes = without(page.notes, {
        emails: [...person.emails, ...(page.email ? [page.email] : [])], names: [...person.names, ...(name.includes(' ') ? [name] : [])]
    }) ?? '';
    // Our own words must stay, and one letter says nothing. Longer ones first, so that Ann does not cut Ann-Marie.
    const words = [name, ...person.words ?? []].flatMap(part => part.split(/[^\p{L}\p{M}\p{N}'’-]+/u))
        .filter(word => [...word].length > 1 && !SOMEONE.split(' ').includes(word.toLowerCase()))
        .flatMap(word => [word, word[0]!.toUpperCase() + word.slice(1)])
        .sort((a, b) => b.length - a.length);
    // Not in every spelling: "will" is a word, and Will is a name
    return words.length ? notes.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...new Set(words)].map(escaped).join('|')})(?![\\p{L}\\p{N}])`, 'gu'), SOMEONE) : notes;
}

/** The interview stays with its scores and the work. Whoever ran it no longer sees who it was. */
async function leaveInterviewsAsCandidate(userId: string, person: Person) {
    const booked = person.emails.length ? [{ candidateEmail: { in: person.emails } }] : [];
    const interviews = await prismaClient.interview.findMany({
        where: { room: { adminId: { not: userId } }, OR: [{ room: { members: { some: { userId, role: 'CANDIDATE' } } } }, ...booked] },
        select: {
            id: true, roomId: true, candidateEmail: true,
            room: {
                select: {
                    members: { where: { role: 'CANDIDATE', userId: { not: userId } }, select: { userId: true }, take: 1 },
                    invites: { where: { emailed: true, usedAt: { not: null } }, select: { id: true }, take: 1 }
                }
            }
        }
    });
    for (const { id, roomId, candidateEmail, room } of interviews) {
        // There can be two candidates, and the address of the other one stays. When the link we sent to this address was
        // used and there is only this candidate, it was sent to them, even if they sign in with another address.
        let isTheirs = !!candidateEmail && (person.emails.includes(candidateEmail) || (!room.members.length && room.invites.length > 0));
        if (isTheirs) {
            isTheirs = await prismaClient.$transaction(async tx => {
                // Whoever changes the address at this moment waits, or was first: then nothing here is theirs any more
                const { count } = await tx.interview.updateMany({ where: { id, candidateEmail }, data: { invitedAt: null, candidateAddedAt: new Date() } });
                if (count) await tx.roomInvite.deleteMany({ where: { roomId, emailed: true, usedAt: null } });
                return count > 0;
            });
        }
        if (isTheirs) {
            await stopReminders(id);
            // The address goes only after this, because it is how we find the interview again
            if (!await syncReminders(id)) throw new HttpError(502, 'The email service did not take back the reminders of an interview. Try again in a moment.');
        }
        if (isTheirs) {
            const { count } = await prismaClient.interview.updateMany({ where: { id, candidateEmail }, data: { candidateEmail: null } });
            // Someone else was invited meanwhile, and we may have stopped their reminders
            if (!count) syncRemindersLater(id);
        }
        await prismaClient.$transaction(async tx => {
            // The interviewer may have written something since we looked
            await tx.$queryRaw`SELECT "id" FROM "Interview" WHERE "id" = ${id} FOR UPDATE`;
            const now = await tx.interview.findUnique({ where: { id }, select: { title: true, candidateNotes: true } });
            if (now) await tx.interview.updateMany({ where: { id }, data: { title: without(now.title, person), candidateNotes: without(now.candidateNotes, person) } });
        });
        await removeFromCall(roomId, userId);
    }
}

/** From here on nobody can save anything for this account. */
async function deleteRest(userId: string): Promise<void> {
    // Before the transaction, because this can be a lot
    await prismaClient.roomMessage.deleteMany({ where: { userId } });
    await prismaClient.dsaSubmission.deleteMany({ where: { userId } });
    await prismaClient.$transaction(async tx => {
        // Whoever adds a row that belongs to this account waits here until we are done
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
        for (const table of [tx.roomMessage, tx.dsaSubmission, tx.dsaProgress, tx.dsaDay, tx.emailUse] as { deleteMany(q: object): Promise<unknown> }[]) {
            await table.deleteMany({ where: { userId } });
        }
        // The minutes were used, so they still count for the month. Not whose they were.
        await tx.voiceCall.updateMany({ where: { userId }, data: { userId: null, roomId: null } });
        await tx.interviewQuestion.deleteMany({ where: { ownerId: userId } });
        await tx.interviewNote.deleteMany({ where: { authorId: userId } });
        await tx.interviewReview.updateMany({ where: { authorId: userId }, data: { authorId: null } });
        // As a candidate they stay in the interview, without a name. Every other membership goes.
        await tx.roomMember.deleteMany({ where: { userId, role: { not: 'CANDIDATE' } } });
        await tx.user.update({
            where: { id: userId },
            data: { name: NOBODY, email: `${PENDING}${randomUUID()}@deleted.invalid`, photo: null, password: DELETED_ACCOUNT },
            select: { id: true }
        });
    }, { timeout: 20_000, maxWait: 10_000 });
}

/** Kept until the end, because an interview that is gone cannot tell us again after a failure. */
const notToldYet = new Map<string, Set<string>>();
const notToldName = (userId: string) => `not-told:${userId}`;
/** Longer than one round of the work can take. */
const LONGEST_ROUND_MS = 2 * 60_000;
/** Before we say that another server is still busy with it. The page asks again at once. */
const BUSY_MS = 7_000;

/**
 * Every step can be done again, so a failure anywhere is mended by asking once more. The login goes last:
 * without it nobody could ask.
 */
async function deleteAccount(userId: string): Promise<DeleteAccountResult> {
    const until = Date.now() + WORK_MS;
    const notTold = notToldYet.get(userId) ?? new Set<string>();
    notToldYet.set(userId, notTold);
    for (const email of await remember(notToldName(userId), [])) notTold.add(email);
    const working = () => stillWorking(userId, notTold);

    const person = await personOf(userId);
    if (!await deleteRecordings(userId, until)) return working();
    await leaveTeams(userId);
    if (!await deleteOwnRooms(userId, until, notTold)) return working();
    await leaveCandidatePages(userId, person);
    await leaveInterviewsAsCandidate(userId, person);
    await deleteRest(userId);
    forgetUser(userId);
    // What another window, or a request that was already on its way, saved until then
    await leaveTeams(userId);
    if (!await deleteOwnRooms(userId, Date.now() + WORK_MS, notTold)) return working();
    await deleteRest(userId);
    await forgetPerson(userId, NOBODY);
    await deleteLogin(userId);
    await prismaClient.user.updateMany({ where: { id: userId, password: DELETED_ACCOUNT }, data: { email: `${randomUUID()}@deleted.invalid` } });
    notToldYet.delete(userId);
    await forget(notToldName(userId));
    return { state: 'done', notTold: [...notTold] };
}

const stillWorking = async (userId: string, notTold: Iterable<string>): Promise<DeleteAccountResult> =>
    ({ state: 'working', left: await prismaClient.room.count({ where: { adminId: userId } }), notTold: [...notTold] });

/** The next round may be done by another server, and one that failed halfway too. */
async function deleteRound(userId: string): Promise<DeleteAccountResult> {
    const result = await oneAtATime(`delete:${userId}`, LONGEST_ROUND_MS, async () => {
        try {
            return await deleteAccount(userId);
        } finally {
            const notTold = notToldYet.get(userId);
            if (notTold?.size) await remember(notToldName(userId), [...notTold]);
        }
    });
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, BUSY_MS));
    return stillWorking(userId, await remember(notToldName(userId), []));
}

const running = new Map<string, Promise<DeleteAccountResult>>();
/** A double click, or a second window, waits for the one that is running. */
function deleteOnce(userId: string) {
    let work = running.get(userId);
    if (!work) {
        work = deleteRound(userId).finally(() => running.delete(userId));
        running.set(userId, work);
    }
    return work;
}

/**
 * For people who closed the page when only their login, or their name at the video service, was left. The daily
 * job calls this. Gives back how many are still not finished.
 */
export async function finishDeletions(): Promise<number> {
    const left = await prismaClient.user.findMany({
        where: { password: DELETED_ACCOUNT, email: { startsWith: PENDING } }, take: 20, select: { id: true }
    });
    let failed = 0;
    for (const { id } of left) {
        const result = await deleteOnce(id).catch(e => {
            console.error('Could not finish the deletion of an account:', e instanceof Error ? e.message : e);
            return null;
        });
        if (result?.state !== 'done') failed++;
    }
    return failed;
}

/** Everything here is about the person who asks, and nobody else can be named. */
export function createAccountRouter(): Router {
    const router = Router();
    router.use(middlewareForDeletion);
    const limit = (name: string, max: number, minutes: number) => limitOf(`account-${name}`, {
        windowMs: minutes * 60_000,
        limit: max,
        keyGenerator: userIdOf,
        message: { message: 'Too many attempts. Wait a few minutes and try again.' }
    });

    router.get('/', limit('look', 20, 1), handle(async (req): Promise<AccountSummary> => summary(userIdOf(req))));

    router.get('/data', limit('data', 200, 10), handle(async req => {
        const { from } = parse(AccountDataSchema, req.query);
        if (await isDeleted(userIdOf(req))) throw new HttpError(410, 'Your data is already deleted');
        return accountData(userIdOf(req), from);
    }));

    router.post('/delete', limit('delete', 10, 1), handle(async req => {
        parse(DeleteAccountSchema, req.body);
        return deleteOnce(userIdOf(req));
    }));

    return router;
}
