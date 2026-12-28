import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Request } from 'express';
import {
    AcceptInviteSchema, AiPauseSchema, AiToggleSchema, CancelInterviewSchema, ChooseQuestionSchema, ClueSchema,
    CreateInterviewSchema, CreateInviteSchema, EditScheduleSchema, InterviewNoteSchema, ListInterviewsSchema, OWN_QUESTION_ID,
    RevealHintSchema, ScorecardSchema, SendInvitationSchema, ShareReviewSchema, ShowProblemSchema, type Schedule, type Setup
} from '@repo/common/interview';
import type { TeamRound } from '@repo/common/team';
import { calledIn, fullWhen } from '@repo/common/invitation';
import { prismaClient } from '@repo/db/client';
import { getRoomAccess, parseRoomKey } from '@repo/db/access';
import type { RoomAccessRole } from '@repo/db/access';
import { newShareKey } from '@repo/db/share-key';
import { lockTeam, teamRole } from '@repo/db/team-access';
import { holdAccount } from '@repo/db/user-sync';
import { candidatePhase, canControlInterview, interviewMode, workLocksAt } from '@repo/db/interview-access';
import { AI_OFF_MESSAGE, isVoiceReady } from './ai-interviewer.js';
import { endRoomCall, removeFromCall } from './calls.js';
import { DAILY_EMAILS, EmailError, countDailyEmail, isEmailReady, returnDailyEmail, sendEmail, siteUrl } from './email.js';
import { invitationEmail, queueEmail } from './email-tasks.js';
import { checkInterviewers, prepareRound } from './candidates.js';
import { HttpError, handle, parse, rowId, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { cluesFor, problemOf, readCluesUsed, readSetup } from './problem.js';
import { loadReadyQuestion } from './questions.js';
import { FOOTER, stopReminders, syncReminders, syncRemindersLater } from './reminders.js';
import { averageScore, pickScores } from './scores.js';
import { isVideoReady } from './video.js';
import { verifiedEmails } from './verified-emails.js';
import { interviewMinutes } from './voice-minutes.js';
import { limitOf } from './shared.js';

interface InterviewsRouterOptions {
    /** Called each time the AI is switched off. Remove it from the live call here. */
    onAiDisabled?: (roomId: number) => void | Promise<void>;
    /** Called when the problem or the pause changed. Tell the live call here. */
    onAiChanged?: (roomId: number) => Promise<void>;
}

const PAGE_SIZE = 50;
const MAX_UPCOMING = 100;
const HOUR_MS = 60 * 60_000;
/** Between two invitations for one interview, against double clicks */
const INVITE_AGAIN_MS = 10 * 60_000;
/** The longest an ordinary link lasts. For a planned interview it is made to last until the day after. */
const EMAILED_LINK_HOURS = 168;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const errorCode = (e: unknown) => (e as { code?: unknown } | null)?.code;

const interviewFields = {
    id: true, roomId: true, stage: true, stageEndsAt: true, startedAt: true, endedAt: true,
    aiEnabled: true, aiPaused: true, revealedHints: true, createdAt: true, pausedSeconds: true, setup: true, cluesUsed: true,
    title: true, startsAt: true, candidateEmail: true, candidateNotes: true, cancelledAt: true,
    invitedAt: true, timeZone: true, reminderBatch: true, teamId: true, candidateId: true,
    room: { select: { track: true, problemId: true, visibility: true, adminId: true } }
} as const;

function findInterview(roomId: number) {
    return prismaClient.interview.findUnique({ where: { roomId }, select: interviewFields });
}
type InterviewRow = NonNullable<Awaited<ReturnType<typeof findInterview>>>;

interface Viewer {
    userId: string;
    roomId: number;
    role: RoomAccessRole;
    mode: 'company' | 'solo';
    interview: InterviewRow;
}

async function enter(req: Request): Promise<Viewer> {
    const userId = userIdOf(req);
    const roomKey = req.params.roomId as string;
    const parsed = parseRoomKey(roomKey);
    // Both at once to save a round trip. Nothing is returned until access is confirmed.
    const [access, byId] = await Promise.all([
        getRoomAccess(prismaClient, userId, roomKey),
        parsed && 'id' in parsed ? findInterview(parsed.id) : null
    ]);
    if (access.status === 'missing') throw new HttpError(404, 'Interview not found');
    if (access.status === 'denied') throw new HttpError(403, 'You do not have access to this interview');

    const interview = parsed && 'id' in parsed ? byId : await findInterview(access.roomId);
    if (!interview) throw new HttpError(404, 'Interview not found');
    return {
        userId, roomId: access.roomId, role: access.role, interview,
        mode: interviewMode(interview.room.visibility)
    };
}

async function enterAsController(req: Request): Promise<Viewer> {
    const viewer = await enter(req);
    if (!canControlInterview(viewer.role)) throw new HttpError(403, 'Only an interviewer can do this');
    return viewer;
}

async function enterAsCompanyInterviewer(req: Request): Promise<Viewer> {
    const viewer = await enterAsController(req);
    if (viewer.mode !== 'company') throw new HttpError(409, 'Solo practice does not have this');
    return viewer;
}

/** The text of follow-ups that are not revealed yet stays here. */
function followUpsOf(interview: InterviewRow, revealed: number) {
    const { followUps } = problemOf(interview);
    return { followUps: followUps.slice(0, Math.max(0, revealed)).map(f => f.prompt), followUpCount: followUps.length };
}

const CLUE_STAGES = ['CLARIFY', 'ENTITIES', 'DIAGRAM', 'CODE', 'EXTEND'] as const;

/** Safe for everyone who may enter the room, including candidates and guests. */
function publicView(interview: InterviewRow, role: RoomAccessRole) {
    // An invite is often opened days early. Nothing about the problem goes out before the start.
    const phase = candidatePhase(role, interview);
    const secret = phase === 'waiting';
    const mode = interviewMode(interview.room.visibility);
    const used = readCluesUsed(interview.cluesUsed);
    return {
        roomId: interview.roomId,
        mode,
        role,
        track: interview.room.track,
        problemId: secret ? null : interview.room.problemId,
        question: secret ? null : problemOf(interview).brief,
        // A chosen question takes its place
        shownProblem: secret || interview.room.track ? null : readSetup(interview.setup).shown ?? null,
        roundMinutes: readSetup(interview.setup).roundMinutes,
        stage: interview.stage,
        stageEndsAt: interview.stageEndsAt,
        startedAt: interview.startedAt,
        endedAt: interview.endedAt,
        pausedSeconds: interview.pausedSeconds,
        workLocksAt: workLocksAt(interview),
        roomClosed: phase === 'closed',
        aiEnabled: interview.aiEnabled,
        aiPaused: interview.aiPaused,
        revealedHints: interview.revealedHints,
        ...(secret ? { followUps: [], followUpCount: 0 } : followUpsOf(interview, interview.revealedHints)),
        // Only for the person practising. In a company interview they would be answers.
        ...(mode === 'solo' && role === 'OWNER' && {
            clues: Object.fromEntries(CLUE_STAGES.map(stage => {
                const all = cluesFor(interview, stage, interview.revealedHints);
                return [stage, { shown: all.slice(0, used[stage] ?? 0), total: all.length }];
            }))
        }),
        createdAt: interview.createdAt,
        title: interview.title,
        startsAt: interview.startsAt,
        candidateNotes: interview.candidateNotes,
        cancelledAt: interview.cancelledAt,
        ...(canControlInterview(role) && {
            candidateEmail: interview.candidateEmail,
            invitedAt: interview.invitedAt,
            // Never for the candidate, who could learn from it that there is a page about them
            teamId: interview.teamId,
            candidateId: interview.candidateId,
            // Whether this server can send email at all
            canEmail: mode === 'company' && isEmailReady()
        })
    };
}

/** For lists: the caller's own role, and who the candidate is. */
const listFields = {
    ...interviewFields,
    room: {
        select: { ...interviewFields.room.select, members: { select: { userId: true, role: true, user: { select: { name: true } } } } }
    }
} as const;

function listView(row: InterviewRow & {
    room: { adminId: string; members: { userId: string; role: Exclude<RoomAccessRole, 'GUEST'>; user: { name: string } }[] }
}, userId: string) {
    const { adminId, members } = row.room;
    const role = adminId === userId ? 'OWNER' : members.find(m => m.userId === userId)?.role ?? 'GUEST';
    return {
        ...publicView(row, role),
        ...(canControlInterview(role) && { candidateName: members.find(m => m.role === 'CANDIDATE')?.user.name ?? null })
    };
}

/**
 * True while an interviewer has not scored yet. Reading what the others think first would
 * colour their own opinion. The owner sees everything, except in a round of a team that they got from someone who
 * left: there they can still be one of the interviewers.
 */
async function mustScoreFirst({ role, mode, userId, interview }: Viewer): Promise<boolean> {
    if (mode !== 'company' || (role !== 'INTERVIEWER' && !(role === 'OWNER' && interview.teamId))) return false;
    if (role === 'OWNER') {
        const place = await prismaClient.roomMember.findUnique({ where: { roomId_userId: { roomId: interview.roomId, userId } }, select: { role: true } });
        if (place?.role !== 'INTERVIEWER') return false;
    }
    const own = await prismaClient.interviewReview.findFirst({
        where: { interviewId: interview.id, author: 'HUMAN', authorId: userId }, select: { id: true }
    });
    return !own;
}

/** Leaves out other people's scorecards while `scoreFirst` is true. */
async function loadReviews(viewer: Viewer, scoreFirst: boolean) {
    if (viewer.role !== 'CANDIDATE' && !canControlInterview(viewer.role)) return [];
    const filter = viewer.role === 'CANDIDATE' ? { shared: true } : scoreFirst ? { author: 'AI' as const } : {};

    const rows = await prismaClient.interviewReview.findMany({
        where: { interviewId: viewer.interview.id, ...filter },
        orderBy: { id: 'asc' },
        select: {
            id: true, author: true, authorId: true, scores: true, summary: true, shared: true,
            createdAt: true, user: { select: { name: true } }
        }
    });
    return rows.map(row => {
        const review = {
            id: row.id,
            author: row.author,
            scores: pickScores(row.author, row.scores),
            summary: row.summary,
            createdAt: row.createdAt
        };
        if (viewer.role === 'CANDIDATE') return review;
        return { ...review, shared: row.shared, authorId: row.authorId, authorName: row.user?.name ?? null };
    });
}

async function loadNotes(viewer: Viewer, scoreFirst: boolean) {
    const rows = await prismaClient.interviewNote.findMany({
        where: { interviewId: viewer.interview.id, ...(scoreFirst && { authorId: viewer.userId }) },
        orderBy: { id: 'asc' },
        select: { authorId: true, body: true, updatedAt: true, author: { select: { name: true } } }
    });
    return rows.map(row => ({
        authorId: row.authorId, authorName: row.author.name, body: row.body, updatedAt: row.updatedAt
    }));
}

async function loadMembers(roomId: number) {
    const rows = await prismaClient.roomMember.findMany({
        where: { roomId },
        orderBy: { createdAt: 'asc' },
        select: { userId: true, role: true, user: { select: { name: true } } }
    });
    return rows.map(row => ({ userId: row.userId, name: row.user.name, role: row.role }));
}

/** How long the AI could talk in this interview, for the list beside its switch. null when this server has no voice for it. */
async function loadVoice({ userId, roomId, role, mode, interview: { room, setup } }: Viewer) {
    if (mode !== 'company' || !canControlInterview(role)) return undefined;
    return isVoiceReady() ? interviewMinutes(userId, roomId, { adminId: room.adminId, roundMinutes: readSetup(setup).roundMinutes }) : null;
}

async function acceptInvite(userId: string, token: string) {
    const invite = await prismaClient.roomInvite.findUnique({
        where: { tokenHash: hashToken(token) },
        select: { id: true, roomId: true, role: true }
    });
    // Unknown, revoked, expired and used links all look the same from outside.
    const invalid = new HttpError(410, 'This invite link is not valid. It may have expired or been used.');
    if (!invite) throw invalid;

    // A member keeps the role they have and the link stays unused. That covers an
    // owner checking their own link and a second click on one that already worked.
    const existingRole = async () => {
        const access = await getRoomAccess(prismaClient, userId, String(invite.roomId));
        if (access.status !== 'ok' || access.role === 'GUEST') return null;
        // Moving to interviewer would show a candidate the notes written about them.
        if (access.role === 'CANDIDATE' && invite.role === 'INTERVIEWER') {
            throw new HttpError(409, 'You already joined this interview as the candidate');
        }
        return { roomId: invite.roomId, role: access.role, joined: false };
    };

    const before = await existingRole();
    if (before) return before;

    try {
        return await prismaClient.$transaction(async tx => {
            const now = new Date();
            const claimed = await tx.roomInvite.updateMany({
                where: { id: invite.id, usedAt: null, expiresAt: { gt: now } },
                data: { usedAt: now }
            });
            if (claimed.count !== 1) throw invalid;
            // Fails if they joined through another link meanwhile, which also undoes the claim.
            await tx.roomMember.create({ data: { roomId: invite.roomId, userId, role: invite.role } });
            return { roomId: invite.roomId, role: invite.role, joined: true };
        });
    } catch (e) {
        if (e !== invalid && errorCode(e) !== 'P2002') throw e;
        const now = await existingRole();
        if (now) return now;
        throw e;
    }
}

/** Nobody ended the older ones, but they are not coming up any more. */
function stillComing() {
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR_MS);
    return {
        endedAt: null,
        cancelledAt: null,
        // Without a time, for as long as an invite link can last
        OR: [{ startsAt: { gte: hoursAgo(12) } }, { startsAt: null, createdAt: { gte: hoursAgo(7 * 24) } }]
    };
}

/**
 * Gives someone their place in the interviews that were booked for their email address, so
 * they are in the list without an invite link. Never throws: the list is useful without it.
 */
async function joinByEmail(userId: string): Promise<void> {
    try {
        const emails = await verifiedEmails(userId);
        if (!emails?.length) return;
        const booked = await prismaClient.interview.findMany({
            where: { ...stillComing(), candidateEmail: { in: emails }, candidateAddedAt: null, room: { visibility: 'PRIVATE' } },
            take: MAX_UPCOMING,
            select: { id: true, roomId: true, room: { select: { adminId: true, members: { where: { userId }, select: { userId: true } } } } }
        });
        for (const { id, roomId, room } of booked) {
            await prismaClient.$transaction(async tx => {
                // Checked again by the update: another tab, or an interviewer who changed the address, may be first
                const { count } = await tx.interview.updateMany({
                    where: { id, candidateAddedAt: null, candidateEmail: { in: emails } }, data: { candidateAddedAt: new Date() }
                });
                if (count !== 1 || room.adminId === userId || room.members.length) return;
                await tx.roomMember.create({ data: { roomId, userId, role: 'CANDIDATE' } });
            }).catch(e => {
                if (errorCode(e) !== 'P2002') throw e; // they used an invite link at the same moment
            });
        }
    } catch (e) {
        console.error('Could not add someone to the interviews booked for them:', e instanceof Error ? e.message : e);
    }
}

async function saveScorecard(
    viewer: Viewer, input: { scores: Record<string, number>; summary: string }, attempt = 1
): Promise<{ id: number; shared: boolean }> {
    const { userId, interview } = viewer;
    // Saving clears `shared`: the candidate only sees a version someone chose to share.
    const data = { scores: input.scores, summary: input.summary, shared: false };
    try {
        // The table has no unique key per author. Serializable stops two saves making two rows.
        return await prismaClient.$transaction(async tx => {
            const existing = await tx.interviewReview.findFirst({
                where: { interviewId: interview.id, author: 'HUMAN', authorId: userId },
                select: { id: true }
            });
            const select = { id: true, shared: true } as const;
            return existing
                ? tx.interviewReview.update({ where: { id: existing.id }, data, select })
                : tx.interviewReview.create({
                    data: { ...data, interviewId: interview.id, author: 'HUMAN', authorId: userId }, select
                });
        }, { isolationLevel: 'Serializable' });
    } catch (e) {
        // Postgres refused one of two saves that overlapped. Trying again is the documented fix.
        if (errorCode(e) !== 'P2034') throw e;
        if (attempt === 3) throw new HttpError(409, 'Your scorecard was not saved. Try again.');
        return saveScorecard(viewer, input, attempt + 1);
    }
}

interface NewInterview {
    mode: 'company' | 'solo';
    /** Both are empty when the interviewer chooses the question later. */
    track?: 'HLD' | 'LLD';
    problemId?: string;
    aiEnabled: boolean;
    setup: Setup;
    schedule?: Schedule;
    team?: TeamRound;
    /** For the next candidate of the same team */
    teamId?: number | null;
}

const scheduleData = ({ title, startsAt, candidateEmail, candidateNotes }: Schedule) =>
    ({ title, startsAt: startsAt === null ? null : new Date(startsAt), candidateEmail, candidateNotes });

async function createInterview(userId: string, { mode, track, problemId, aiEnabled, setup, schedule, team, teamId }: NewInterview) {
    if (team) await checkInterviewers(userId, team);
    // One nested write, so the room, owner and interview are saved together or not at all.
    const room = await prismaClient.$transaction(async tx => {
        await holdAccount(tx, userId);
        const round = team && await prepareRound(tx, userId, team);
        if (teamId) await lockTeam(tx, teamId);
        const keepsTeam = teamId && await teamRole(tx, userId, teamId) ? teamId : null;
        return tx.room.create({
            data: {
                // Not "interview-...": the voice route strips that prefix from room names.
                slug: `${track?.toLowerCase() ?? 'room'}-${randomUUID()}`,
                adminId: userId,
                track,
                problemId,
                visibility: mode === 'company' ? 'PRIVATE' : 'LINK',
                // Practice is for one person, until they share it
                ...(mode === 'solo' && { shareKey: newShareKey(), linkAccess: 'NONE' as const }),
                members: { create: [{ userId, role: 'OWNER' }, ...(round?.interviewers ?? []).map(id => ({ userId: id, role: 'INTERVIEWER' as const }))] },
                interview: {
                    create: {
                        aiEnabled, setup, ...(schedule && scheduleData(schedule)), teamId: team?.teamId ?? keepsTeam,
                        // The address of the candidate is the one on their page
                        ...(round && { candidateId: team.candidateId, candidateEmail: round.candidateEmail })
                    }
                }
            },
            select: { id: true, interview: { select: interviewFields } }
        });
    });
    return { interview: publicView(room.interview!, 'OWNER') };
}

type Transaction = Parameters<Parameters<typeof prismaClient.$transaction>[0]>[0];

/**
 * Changes the plan of an interview that has not started. `setup` holds the round length and the
 * question, which two people may be changing at once, so it is read again once the row is locked.
 */
async function changePlan(
    viewer: Viewer,
    fields: (ReturnType<typeof scheduleData> & { candidateAddedAt?: null; invitedAt?: null }) | { revealedHints: number },
    newSetup: (current: Setup) => Setup,
    alsoChange: (tx: Transaction) => Promise<unknown>,
    /** The reminders say something else now */
    newReminders = false
) {
    const { interview: { id }, roomId, role } = viewer;
    await prismaClient.$transaction(async tx => {
        // Checked by the update itself, so a start at the same moment wins
        const { count } = await tx.interview.updateMany({ where: { id, startedAt: null }, data: fields });
        if (count === 0) throw new HttpError(409, 'This interview has already started');
        const current = await tx.interview.findUnique({ where: { id }, select: { setup: true, reminderBatch: true } });
        const old = newReminders && current?.reminderBatch;
        await tx.interview.update({
            where: { id },
            data: { setup: newSetup(readSetup(current?.setup)), ...(old && { reminderBatch: null, oldReminders: { push: old } }) },
            select: { id: true }
        });
        await alsoChange(tx);
    });
    return { interview: publicView((await findInterview(roomId))!, role) };
}

/** An invite for a planned interview has to work on the day itself, and for someone who is late. */
function inviteNeededUntil(startsAt: Date | null, roundMinutes: number): Date | null {
    return startsAt && new Date(startsAt.getTime() + roundMinutes * 60_000 + 24 * HOUR_MS);
}

async function createInvite({ roomId, userId, interview }: Viewer, role: 'INTERVIEWER' | 'CANDIDATE', hours: number, emailed = false) {
    const token = randomBytes(32).toString('base64url');
    const asked = new Date(Date.now() + hours * HOUR_MS);
    const needed = inviteNeededUntil(interview.startsAt, readSetup(interview.setup).roundMinutes);
    const invite = await prismaClient.roomInvite.create({
        data: { roomId, role, tokenHash: hashToken(token), expiresAt: needed && needed > asked ? needed : asked, createdById: userId, emailed },
        select: { id: true, role: true, expiresAt: true }
    });
    return { id: invite.id, role: invite.role, expiresAt: invite.expiresAt, token };
}

/** For when the emailed links must not let that person in any more. Links that were copied by hand stay good. */
const stopEmailedLinks = (tx: Transaction, roomId: number) => tx.roomInvite.deleteMany({ where: { roomId, emailed: true, usedAt: null } });

/** Emails a new link to the saved address of the candidate, in our own words. */
async function sendInvitation(viewer: Viewer, timeZone: string) {
    const { userId, roomId, role, interview } = viewer;
    const { id, candidateEmail, invitedAt, startsAt, title } = interview;
    if (!isEmailReady()) throw new HttpError(501, 'This server cannot send email. Copy the invitation and send it yourself.');
    if (!candidateEmail) throw new HttpError(409, 'Add the email address of the candidate first');
    if (interview.startedAt || interview.cancelledAt) throw new HttpError(409, 'This interview has started or was cancelled');
    const before = new Date(Date.now() - INVITE_AGAIN_MS);
    const tooSoon = new HttpError(409, 'This invitation was sent a few minutes ago. Wait 10 minutes before you send it again.');
    if (invitedAt && invitedAt > before) throw tooSoon;

    // Counted first, so that many requests at once cannot get past the limit
    if (!await countDailyEmail(userId)) {
        throw new HttpError(429, `You have sent ${DAILY_EMAILS} emails today, which is the limit. Copy the invitation and send it yourself, or try again tomorrow.`);
    }
    const now = new Date();
    const claimed = await prismaClient.interview.updateMany({
        // The time and title as well, because the email says them
        where: { id, candidateEmail, startsAt, title, startedAt: null, cancelledAt: null, OR: [{ invitedAt: null }, { invitedAt: { lt: before } }] },
        data: { invitedAt: now, timeZone }
    });
    if (claimed.count === 0) {
        await returnDailyEmail(userId);
        const now = await prismaClient.interview.findUnique({ where: { id }, select: { invitedAt: true } });
        if (now?.invitedAt && now.invitedAt > before) throw tooSoon;
        throw new HttpError(409, 'This interview was just changed. Look at it again before you send the invitation.');
    }

    let inviteId: string | undefined;
    try {
        const invite = await createInvite(viewer, 'CANDIDATE', EMAILED_LINK_HOURS, true);
        inviteId = invite.id;
        const link = { url: `${siteUrl()}/invite#${invite.token}`, expiresAt: invite.expiresAt.toISOString(), videoCall: isVideoReady(), timeZone };
        const isQueued = await queueEmail({
            kind: 'invitation', to: candidateEmail, interviewId: id, inviteId, userId, invitedAt: now.toISOString(), before: invitedAt && invitedAt.toISOString(), link
        });
        if (!isQueued) await sendEmail({ to: candidateEmail, ...invitationEmail(interview, link) });
    } catch (e) {
        await prismaClient.interview.updateMany({ where: { id, invitedAt: now }, data: { invitedAt } });
        if (!(e instanceof EmailError)) throw e;
        console.error('Could not send an invitation:', e.message);
        // It may have arrived, so its link stays good
        if (e.maybeSent) throw new HttpError(502, 'The email service did not answer, so the invitation may not have been sent. Ask the candidate, or copy the invitation and send it yourself.');
        await Promise.all([returnDailyEmail(userId), prismaClient.roomInvite.deleteMany({ where: { id: inviteId, usedAt: null } })]);
        if (e.never === 'blocked') throw new HttpError(409, 'This address does not take our emails. Check it, or copy the invitation and send it yourself.');
        throw new HttpError(502, 'The invitation could not be sent. Try again later, or copy it and send it yourself.');
    }
    // With the reminders for the plan as it is now. An earlier invitation may have set some up already.
    syncRemindersLater(id);
    return { interview: publicView((await findInterview(roomId))!, role) };
}

type Told = 'sent' | 'failed' | 'limit';

/** Tells a candidate who was invited by email about a change. undefined when there is nobody to tell. `now` waits for the email service. */
async function tellCandidate(viewer: Viewer, after: InterviewRow, change: 'moved' | 'cancelled' | 'back', now = false): Promise<Told | undefined> {
    const { candidateEmail, title, startsAt, timeZone } = after;
    if (!isEmailReady() || !after.invitedAt || !candidateEmail) return undefined;
    const called = calledIn(title);
    const when = (at: Date | null) => at ? fullWhen(at.toISOString(), timeZone ?? 'UTC') : 'no fixed time';
    // It may have run out, or been used or deleted. Signing in with the saved address always works.
    const link = change === 'cancelled' ? null : await prismaClient.roomInvite.findFirst({
        where: { roomId: viewer.roomId, emailed: true, usedAt: null, expiresAt: { gt: new Date() } }, select: { id: true }
    }).catch(() => null);
    const page = link
        ? `Your invitation link still works. If you have used it already, find the interview at ${siteUrl()}/interviews.`
        : `You find the interview at ${siteUrl()}/interviews. Sign in with the account you used before, or with this email address.`;
    const [subject, text] = {
        moved: [`New time: ${called}`, `Your interview has a new time: ${called}.\n\nNew: ${when(startsAt)}\nBefore: ${when(viewer.interview.startsAt)}\n\n${page}`],
        cancelled: [`Cancelled: ${called}`, `Your interview was cancelled: ${called}.\n\nIt was planned for: ${when(startsAt)}\n\nYou do not need to do anything.`],
        back: [`Not cancelled any more: ${called}`, `Your interview takes place after all: ${called}.\n\nWhen: ${when(startsAt)}\n\n${page}`]
    }[change] as [string, string];
    try {
        if (!await countDailyEmail(viewer.userId)) return 'limit';
        const email = { to: candidateEmail, subject, text: text + FOOTER };
        const plan = { interviewId: after.id, startsAt: startsAt && startsAt.toISOString(), cancelled: change === 'cancelled' };
        if (now || !await queueEmail({ kind: 'news', ...plan, ...email })) await sendEmail(email);
        return 'sent';
    } catch (e) {
        // The change itself is saved, so the interviewer hears about this and nothing is undone
        console.error('Could not tell a candidate about a change:', e instanceof Error ? e.message : e);
        return 'failed';
    }
}

/** Not started, not cancelled, and not in the past. */
export const stillPlanned = () => ({ startedAt: null, endedAt: null, cancelledAt: null, OR: [{ startsAt: null }, { startsAt: { gt: new Date() } }] });

/**
 * Before an interview is deleted with the account of its owner: cancels it if it was still to come, tells the
 * candidate as usual, and takes back the reminders. Names a candidate who got no email about it, before anything
 * after that can fail: the next try finds the interview cancelled.
 */
export async function cancelForDeletion(userId: string, roomId: number, onNotTold: (email: string) => void): Promise<void> {
    const interview = await findInterview(roomId);
    if (!interview) return;
    const { id, candidateEmail } = interview;
    const cancelledAt = new Date();
    const { count } = await prismaClient.interview.updateMany({ where: { id, ...stillPlanned() }, data: { cancelledAt } });
    const viewer: Viewer = { userId, roomId, role: 'OWNER', mode: interviewMode(interview.room.visibility), interview };
    // Not through the queue: soon nobody is left who could hear that it failed
    const told = count ? await tellCandidate(viewer, { ...interview, cancelledAt }, 'cancelled', true) : undefined;
    if (count && candidateEmail && told !== 'sent') onNotTold(candidateEmail);
    await stopReminders(id);
    // Once the row is gone, nobody would know what to take back
    if (!await syncReminders(id)) throw new HttpError(502, 'The email service did not take back the reminders of an interview. Try again in a moment.');
}

/**
 * Every emailed plan is counted, and brings new reminders with it. Without this, someone at the limit
 * could move the interview again and again, and each time the reminders would go out once more.
 */
const forgetInvitation = (id: number) => prismaClient.interview.updateMany({ where: { id, invitedAt: { not: null } }, data: { invitedAt: null } });

/**
 * The editor for shared notes puts the brief of a system design problem in the notes, and leaves
 * a brief that is there alone. Without this the candidate would read the problem that was replaced.
 */
const withoutBrief = (notes: string) =>
    notes.replace(/<div[^>]*contenteditable="false"[^>]*>\s*<div[^>]*>[^]*?<\/div>[^]*?<\/div>/, '');

export function createInterviewsRouter({ onAiDisabled = () => {}, onAiChanged = async () => {} }: InterviewsRouterOptions = {}): Router {
    const router = Router();
    router.use(middleware);

    /** Not waited for: the change is saved, however slow the voice service is. */
    const tellAi = (roomId: number) => {
        onAiChanged(roomId).catch(e => console.error('Could not tell the AI interviewer about a change:', e instanceof Error ? e.message : e));
    };

    // Per account, because behind a proxy every user can share one IP address.
    const acceptLimiter = limitOf('accept-interview', {
        windowMs: 60 * 1000,
        limit: 10,
        keyGenerator: userIdOf,
        message: { message: 'Too many attempts, please try again in a minute' }
    });

    // Each change can mean several requests to the email service
    const planLimiter = limitOf('plan-interview', {
        windowMs: 60 * 1000,
        limit: 30,
        keyGenerator: userIdOf,
        message: { message: 'Too many changes, please try again in a minute' }
    });

    router.post('/', handle(async (req, res) => {
        const input = parse(CreateInterviewSchema, req.body);
        const userId = userIdOf(req);
        const question = input.questionId === undefined ? undefined : await loadReadyQuestion(userId, input.questionId);
        const created = await createInterview(userId, {
            mode: input.mode, track: input.track, aiEnabled: input.aiEnabled, schedule: input.schedule, team: input.team,
            problemId: question ? OWN_QUESTION_ID : input.problemId,
            setup: { roundMinutes: input.roundMinutes, ...(question && { question }) }
        });
        res.status(201);
        return created;
    }));

    // The next candidate gets the same problem and rules, in a new empty room.
    router.post('/:roomId/again', handle(async (req, res) => {
        const { interview, mode } = await enterAsController(req);
        const { track, problemId } = interview.room;
        if (!track || !problemId) throw new HttpError(409, 'This room has no problem to use again');
        const created = await createInterview(userIdOf(req), {
            mode, track, problemId, aiEnabled: interview.aiEnabled, setup: readSetup(interview.setup), teamId: interview.teamId
        });
        res.status(201);
        return created;
    }));

    router.get('/', handle(async req => {
        const { before } = parse(ListInterviewsSchema, req.query);
        const userId = userIdOf(req);
        const rows = await prismaClient.interview.findMany({
            where: {
                ...(before ? { id: { lt: before } } : {}),
                // Practice that somebody shared is with the boards
                room: { OR: [{ adminId: userId }, { members: { some: { userId, role: { notIn: ['EDITOR', 'VIEWER'] } } } }] }
            },
            orderBy: { id: 'desc' },
            take: PAGE_SIZE + 1,
            select: {
                ...listFields,
                // Scores someone gave themselves after practising
                reviews: { where: { author: 'HUMAN', authorId: userId }, select: { scores: true }, take: 1 }
            }
        });
        const page = rows.slice(0, PAGE_SIZE);
        return {
            interviews: page.map(row => ({ ...listView(row, userId), ownScore: averageScore(row.reviews[0]?.scores) })),
            nextBefore: rows.length > PAGE_SIZE ? page[page.length - 1]!.id : null
        };
    }));

    // Before /:roomId, which would take "upcoming" for the name of a room.
    router.get('/upcoming', handle(async req => {
        const userId = userIdOf(req);
        await joinByEmail(userId);
        const rows = await prismaClient.interview.findMany({
            where: {
                ...stillComing(),
                room: { visibility: 'PRIVATE', OR: [{ adminId: userId }, { members: { some: { userId } } }] }
            },
            orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
            take: MAX_UPCOMING,
            select: listFields
        });
        return { interviews: rows.map(row => listView(row, userId)) };
    }));

    // The token travels in the body so it stays out of request logs.
    router.post('/invites/accept', acceptLimiter, handle(async req => {
        const { token } = parse(AcceptInviteSchema, req.body);
        return acceptInvite(userIdOf(req), token);
    }));

    router.get('/:roomId', handle(async req => {
        const viewer = await enter(req);
        const interview = publicView(viewer.interview, viewer.role);
        // It started early, so a reminder an hour before would only confuse
        const { id, startedAt, startsAt, reminderBatch } = viewer.interview;
        if (reminderBatch && startedAt && startsAt && startsAt.getTime() - HOUR_MS > Date.now()) syncRemindersLater(id, true);
        // A room opens with just this, and loads the rest afterwards.
        if (req.query.only === 'interview') return { interview };
        const scoreFirst = await mustScoreFirst(viewer);
        const [reviews, members, voice] = await Promise.all([
            loadReviews(viewer, scoreFirst),
            canControlInterview(viewer.role) ? loadMembers(viewer.roomId) : undefined,
            loadVoice(viewer)
        ]);
        return { interview: { ...interview, voice }, reviews, ...(members && { members, scoreFirst }) };
    }));

    router.get('/:roomId/report', handle(async req => {
        const viewer = await enterAsController(req);
        const scoreFirst = await mustScoreFirst(viewer);
        const [members, notes, reviews, code, room] = await Promise.all([
            loadMembers(viewer.roomId), loadNotes(viewer, scoreFirst), loadReviews(viewer, scoreFirst),
            prismaClient.codeDocument.findUnique({ where: { roomId: viewer.roomId }, select: { state: true } }),
            prismaClient.room.findUnique({ where: { id: viewer.roomId }, select: { document: true } })
        ]);
        return {
            interview: publicView(viewer.interview, viewer.role), members, notes, reviews, scoreFirst,
            // Yjs state, which the browser can read
            code: code ? Buffer.from(code.state).toString('base64') : null,
            document: room?.document ?? ''
        };
    }));

    router.post('/:roomId/invites', handle(async (req, res) => {
        const viewer = await enterAsCompanyInterviewer(req);
        const input = parse(CreateInviteSchema, req.body);
        const invite = await createInvite(viewer, input.role, input.expiresInHours);
        res.status(201);
        return invite;
    }));

    router.post('/:roomId/invitation', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        return sendInvitation(viewer, parse(SendInvitationSchema, req.body).timeZone);
    }));

    // The answer key. Someone practising alone gets it once they have finished.
    router.get('/:roomId/guide', handle(async req => {
        const viewer = await enterAsController(req);
        if (viewer.mode === 'solo' && !viewer.interview.endedAt) throw new HttpError(409, 'Finish your practice first');
        const { answer, followUps, ownNotes, brief } = problemOf(viewer.interview);
        return { guide: answer ?? null, ownGuide: brief ? { notes: ownNotes, followUps } : null };
    }));

    router.post('/:roomId/clues', handle(async req => {
        const viewer = await enterAsController(req);
        if (viewer.mode !== 'solo') throw new HttpError(409, 'Clues are only for practice');
        const { stage, current } = parse(ClueSchema, req.body);
        const all = cluesFor(viewer.interview, stage, viewer.interview.revealedHints);
        const used = readCluesUsed(viewer.interview.cluesUsed);
        // A second click or another tab gets what is already there
        const count = (used[stage] ?? 0) === current ? Math.min(current + 1, all.length) : used[stage] ?? 0;
        if (count !== (used[stage] ?? 0)) {
            await prismaClient.interview.update({
                where: { id: viewer.interview.id }, data: { cluesUsed: { ...used, [stage]: count } }, select: { id: true }
            });
        }
        return { shown: all.slice(0, count), total: all.length };
    }));

    router.put('/:roomId/schedule', planLimiter, handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { roundMinutes, ...schedule } = parse(EditScheduleSchema, req.body);
        const fields = scheduleData(schedule);
        const old = viewer.interview;
        // A new address is for someone else, who has not had their place or their invitation yet
        const isNew = fields.candidateEmail !== old.candidateEmail;
        const moved = fields.startsAt?.getTime() !== old.startsAt?.getTime();
        const change = { ...fields, ...(isNew && { candidateAddedAt: null, invitedAt: null }) };
        const saved = await changePlan(viewer, change, current => ({ ...current, roundMinutes }), async tx => {
            // The old address may have been mistyped
            if (isNew) {
                // The same person with a corrected address, so their page changes too
                if (old.candidateId && old.teamId) {
                    // An interviewer can be from outside. Without waiting for changes in the team, because those wait for this interview.
                    if (!await teamRole(tx, viewer.userId, old.teamId)) throw new HttpError(403, 'Only people of the team can change the address of its candidate');
                    await tx.candidate.updateMany({ where: { id: old.candidateId, teamId: old.teamId }, data: { email: fields.candidateEmail } });
                }
                await stopEmailedLinks(tx, viewer.roomId);
                // `emailed` is about the address that is saved now. Who used an older link is not the person who has it.
                await tx.roomInvite.updateMany({ where: { roomId: viewer.roomId, emailed: true }, data: { emailed: false } });
            }
            // Links that were already sent have to last until the new time
            const needed = inviteNeededUntil(fields.startsAt, roundMinutes);
            if (!needed) return;
            await tx.roomInvite.updateMany({
                where: { roomId: viewer.roomId, usedAt: null, expiresAt: { gt: new Date(), lt: needed } },
                data: { expiresAt: needed }
            });
        }, isNew || moved || fields.title !== old.title).catch(e => {
            if (errorCode(e) === 'P2002') throw new HttpError(409, 'Your team already has a candidate with this email address. Plan a round with that one instead.');
            throw e;
        });
        const told = moved && !isNew && !old.cancelledAt ? await tellCandidate(viewer, { ...old, ...fields }, 'moved') : undefined;
        if (told === 'limit') await forgetInvitation(old.id);
        syncRemindersLater(old.id);
        return { interview: { ...saved.interview, ...(told === 'limit' && { invitedAt: null }) }, told };
    }));

    router.put('/:roomId/question', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { track, problemId, questionId } = parse(ChooseQuestionSchema, req.body);
        const question = questionId === undefined ? undefined : await loadReadyQuestion(viewer.userId, questionId);
        // Follow-ups revealed for the old question would show the same number of the new one
        return changePlan(viewer, { revealedHints: 0 }, ({ roundMinutes }) => ({ roundMinutes, ...(question && { question }) }), async tx => {
            const where = { id: viewer.roomId };
            const notes = (await tx.room.findUnique({ where, select: { document: true } }))?.document ?? '';
            await tx.room.update({
                where,
                data: { track, problemId: question ? OWN_QUESTION_ID : problemId, document: withoutBrief(notes) },
                select: { id: true }
            });
        });
    }));

    // Without a chosen question the interviewer can show built-in problems, one after the other, also after the start.
    // Afterwards the caller sends `interview_refresh` over the socket, so that the candidate sees it at once.
    router.put('/:roomId/shown-problem', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { shown } = parse(ShowProblemSchema, req.body);
        if (viewer.interview.room.track) throw new HttpError(409, 'This interview already has a question');
        const { id } = viewer.interview;
        const setup = await prismaClient.$transaction(async tx => {
            // Someone may be changing the round length, which is in `setup` too. This write makes one wait for the
            // other. Built-in problems shown this way have no follow-ups, so there is nothing to lose.
            await tx.interview.updateMany({ where: { id }, data: { revealedHints: 0 } });
            const current = await tx.interview.findUnique({ where: { id }, select: { setup: true } });
            const next: Setup = { ...readSetup(current?.setup), shown: shown ?? undefined };
            await tx.interview.update({ where: { id }, data: { setup: next }, select: { id: true } });
            return next;
        });
        // When it is taken away, the AI keeps the last one
        if (shown) tellAi(viewer.roomId);
        return { interview: publicView({ ...viewer.interview, revealedHints: 0, setup }, viewer.role) };
    }));

    router.put('/:roomId/cancelled', planLimiter, handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { cancelled } = parse(CancelInterviewSchema, req.body);
        const cancelledAt = cancelled ? viewer.interview.cancelledAt ?? new Date() : null;
        const { count } = await prismaClient.interview.updateMany({
            // Checked by the update itself, so a start at the same moment wins. Undoing always works.
            where: { id: viewer.interview.id, ...(cancelled && { startedAt: null }) }, data: { cancelledAt }
        });
        if (count === 0) throw new HttpError(409, 'This interview has already started');
        if (cancelled) void endRoomCall(viewer.roomId);
        const interview = { ...viewer.interview, cancelledAt };
        // Pressed twice, or in two windows, is still one change
        const changed = cancelled !== !!viewer.interview.cancelledAt;
        const told = changed && !interview.startedAt ? await tellCandidate(viewer, interview, cancelled ? 'cancelled' : 'back') : undefined;
        // After a cancellation there is nothing to remind of, and undoing it has to tell them again
        const isOver = !cancelled && told === 'limit';
        if (isOver) await forgetInvitation(interview.id);
        syncRemindersLater(interview.id, cancelled || isOver);
        return { interview: publicView({ ...interview, ...(isOver && { invitedAt: null }) }, viewer.role), told };
    }));

    // Afterwards the caller sends `member_removed` over the socket, which closes the room for that person.
    router.delete('/:roomId/members/:userId', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const userId = req.params.userId as string;
        // Whoever took over a round of their team can also be one of its interviewers
        if (userId === viewer.userId) throw new HttpError(404, 'You cannot remove this person');
        const { id, candidateEmail } = viewer.interview;
        // Someone booked by email would be back in the list at once. Not knowing whose address it is counts as theirs.
        const emails = candidateEmail && await verifiedEmails(userId);
        const isBooked = candidateEmail && (!emails || emails.includes(candidateEmail));
        await prismaClient.$transaction(async tx => {
            const { count } = await tx.roomMember.deleteMany({
                where: { roomId: viewer.roomId, userId, role: viewer.role === 'OWNER' ? { not: 'OWNER' } : 'CANDIDATE' }
            });
            if (count === 0) throw new HttpError(404, 'You cannot remove this person');
            if (isBooked) {
                await tx.interview.updateMany({ where: { id, candidateAddedAt: null }, data: { candidateAddedAt: new Date() } });
                // Nothing more by email for someone who was removed, unless they are invited again
                await tx.interview.updateMany({ where: { id, invitedAt: { not: null } }, data: { invitedAt: null } });
                await stopEmailedLinks(tx, viewer.roomId);
            }
        });
        if (isBooked) syncRemindersLater(id, true);
        // Not waited for: the caller still has to close the room for them, however slow the video service is
        void removeFromCall(viewer.roomId, userId);
        return { success: true };
    }));

    router.get('/:roomId/invites', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const rows = await prismaClient.roomInvite.findMany({
            where: { roomId: viewer.roomId },
            orderBy: { createdAt: 'desc' },
            select: { id: true, role: true, expiresAt: true, usedAt: true, createdAt: true, emailed: true }
        });
        return {
            invites: rows.map(row => ({
                id: row.id, role: row.role, expiresAt: row.expiresAt, usedAt: row.usedAt, createdAt: row.createdAt, emailed: row.emailed
            }))
        };
    }));

    router.delete('/:roomId/invites/:inviteId', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { count } = await prismaClient.roomInvite.deleteMany({
            where: { id: req.params.inviteId as string, roomId: viewer.roomId, usedAt: null }
        });
        if (count === 0) throw new HttpError(404, 'No unused invite with this id');
        return { success: true };
    }));

    router.get('/:roomId/notes', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        return { notes: await loadNotes(viewer, await mustScoreFirst(viewer)) };
    }));

    router.put('/:roomId/notes', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { body } = parse(InterviewNoteSchema, req.body);
        const key = { interviewId: viewer.interview.id, authorId: viewer.userId };
        const note = await prismaClient.interviewNote.upsert({
            where: { interviewId_authorId: key },
            update: { body },
            create: { ...key, body },
            select: { updatedAt: true }
        });
        return { updatedAt: note.updatedAt };
    }));

    router.put('/:roomId/scorecard', handle(async req => {
        // In practice you score yourself
        const viewer = await enterAsController(req);
        const review = await saveScorecard(viewer, parse(ScorecardSchema, req.body));
        return { id: review.id, shared: review.shared };
    }));

    router.put('/:roomId/reviews/:reviewId/share', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { shared } = parse(ShareReviewSchema, req.body);
        const reviewId = rowId(req.params.reviewId as string, 'Review not found');
        const { count } = await prismaClient.interviewReview.updateMany({
            where: {
                id: reviewId,
                interviewId: viewer.interview.id,
                // An interviewer may share their own scorecard or an AI review. The owner may share any.
                ...(viewer.role === 'OWNER' ? {} : { OR: [{ author: 'AI' as const }, { authorId: viewer.userId }] })
            },
            data: { shared }
        });
        if (count === 0) throw new HttpError(404, 'No review with this id that you can share');
        return { id: reviewId, shared };
    }));

    router.post('/:roomId/hints', handle(async req => {
        const viewer = await enterAsController(req);
        const { current } = parse(RevealHintSchema, req.body);
        const next = followUpsOf(viewer.interview, current + 1);
        if (current >= next.followUpCount) throw new HttpError(409, 'There are no more follow-ups');
        const { count } = await prismaClient.interview.updateMany({
            where: { id: viewer.interview.id, revealedHints: current },
            data: { revealedHints: { increment: 1 } }
        });
        if (count === 0) throw new HttpError(409, 'Another follow-up was just revealed. Reload and try again.');
        return { revealedHints: current + 1, followUps: next.followUps };
    }));

    router.put('/:roomId/ai', handle(async req => {
        const viewer = await enterAsController(req);
        const { enabled } = parse(AiToggleSchema, req.body);
        await prismaClient.interview.update({
            where: { id: viewer.interview.id },
            data: { aiEnabled: enabled, aiPaused: false },
            select: { id: true }
        });
        // Its call may be open already, and paused
        if (enabled && viewer.mode === 'company') tellAi(viewer.roomId);
        if (!enabled) {
            // Runs even if it was already off, so a failed removal can be retried.
            try {
                await onAiDisabled(viewer.roomId);
            } catch (e) {
                console.error('Could not remove the AI from the call:', e);
                throw new HttpError(502, 'The AI is off but may still be in the call. Turn it off again.');
            }
        }
        return { aiEnabled: enabled, aiPaused: false };
    }));

    router.put('/:roomId/ai/paused', handle(async req => {
        const viewer = await enterAsCompanyInterviewer(req);
        const { paused } = parse(AiPauseSchema, req.body);
        const { count } = await prismaClient.interview.updateMany({
            // Checked by the update itself, so turning it off at the same moment wins
            where: { id: viewer.interview.id, aiEnabled: true }, data: { aiPaused: paused }
        });
        if (count === 0) throw new HttpError(409, AI_OFF_MESSAGE);
        try {
            // Runs even if nothing changed, so a pause that did not arrive can be retried.
            await onAiChanged(viewer.roomId);
        } catch (e) {
            console.error('Could not tell the AI interviewer about a pause:', e instanceof Error ? e.message : e);
            throw new HttpError(502, paused
                ? 'The AI interviewer may not have heard that it has to pause. Try again, or turn it off.'
                : 'The AI interviewer may not have heard that it can go on. Try again.');
        }
        return { aiPaused: paused };
    }));

    return router;
}
