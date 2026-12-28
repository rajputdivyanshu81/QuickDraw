import { RoomServiceClient, ServerError } from 'livekit-server-sdk';
import { prismaClient } from '@repo/db/client';
import type { RoomAccessRole } from '@repo/db/access';
import { candidatePhase, canControlInterview, interviewTimes } from '@repo/db/interview-access';
import { problemOf, readSetup, topicOf, type Topic } from './problem.js';

export const AI_OFF_MESSAGE = 'The AI interviewer is off for this interview';
const NOT_STARTED = 'The AI interviewer comes when the interview has started';
const NO_PROBLEM = 'The AI interviewer comes when a problem is shown';
const FINISHED = 'This interview is finished, so the AI interviewer has left';
const ONLY_LOOKING = 'You can only look at this board, so you cannot talk to the AI interviewer here';
/** LiveKit closes a call this long after the last person left, and then the AI forgets what was said. Enough for a reload. */
const WAIT_SECONDS = 120;
/** How often one change is written into a call, when more changes come in the meantime. Each of them does this too. */
const MAX_WRITES = 5;
/** LiveKit's library tries three times. Together that has to be less than the 20 seconds that a browser waits for us. */
const ANSWER_SECONDS = 5;

/** The LiveKit room that holds the AI interviewer. Nothing else uses it. */
export const aiRoomName = (roomId: number) => `interview-${roomId}`;
/** A call without a room is one for each person. */
export const voiceRoomOf = (userId: string, roomId: number | null) => roomId === null ? `interview-${userId}` : aiRoomName(roomId);
export const voiceIdentity = (userId: string) => `User-${userId}`;

/** Whether this server has a voice for the AI at all. */
export const isVoiceReady = () => !!(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);

function liveKitRooms() {
    const url = process.env.LIVEKIT_URL;
    if (!url) throw new Error('LIVEKIT_URL is missing in environment');
    return new RoomServiceClient(url, process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, { requestTimeout: ANSWER_SECONDS });
}

const isNotFound = (e: unknown) => e instanceof ServerError && e.code === 'not_found';

/** Is this person in their voice call now? Throws when LiveKit does not answer. */
export async function isInVoice(userId: string, roomId: number | null): Promise<boolean> {
    try {
        await liveKitRooms().getParticipant(voiceRoomOf(userId, roomId), voiceIdentity(userId));
        return true;
    } catch (e) {
        if (isNotFound(e)) return false;
        throw e;
    }
}

/** Takes one person out of their voice call. Throws when LiveKit does not answer. */
export async function takeOutOfVoice(userId: string, roomId: number | null): Promise<void> {
    try {
        await liveKitRooms().removeParticipant(voiceRoomOf(userId, roomId), voiceIdentity(userId));
    } catch (e) {
        if (!isNotFound(e)) throw e;
    }
}

function findRoom(id: number) {
    return prismaClient.room.findUnique({
        where: { id },
        select: {
            adminId: true, track: true, problemId: true, visibility: true,
            interview: { select: { aiEnabled: true, aiPaused: true, setup: true, ...interviewTimes } }
        }
    });
}
type Room = NonNullable<Awaited<ReturnType<typeof findRoom>>>;
const topicIn = (room: Room) => topicOf({ setup: room.interview?.setup, room });

/**
 * Why the AI cannot take part in this interview now, for anybody in it. null: it can. A missing problem is not in here:
 * when the interviewer takes the problem away, a running call goes on.
 */
function whyNot(room: Room | null): string | null {
    const interview = room?.interview;
    if (!interview?.aiEnabled) return AI_OFF_MESSAGE;
    if (!interview.startedAt) return NOT_STARTED;
    // Also for interviewers: with a candidate who is gone, the AI would only use up minutes
    return interview.endedAt || candidatePhase('CANDIDATE', interview) !== 'open' ? FINISHED : null;
}

// PRIVATE is the test for a company interview, not the Interview row: solo rooms
// get an Interview row too, with aiEnabled false, once they have a review.
const isInterview = (room: Room) => room.visibility === 'PRIVATE';

/** Why the call of this room has to end. null: it can go on. Practice has no such rules. */
export async function whyNoAi(roomId: number): Promise<string | null> {
    const room = await findRoom(roomId);
    return room && isInterview(room) ? whyNot(room) : null;
}

export type AiInterviewerSetup =
    | { allowed: false; reason: string }
    | {
        allowed: true;
        /** null when somebody practises. */
        interview: { adminId: string; roundMinutes: number } | null;
        /** Interviewers only listen: the AI talks with the candidate. */
        canSpeak: boolean;
        /** What the agent is told. It is signed into the voice token. */
        info: Record<string, unknown>;
    };

/**
 * Decides whether the AI interviewer may be used in a room, and what the agent is told.
 *
 * Everything comes from the database. Browsers can read what the agent is told but not change it,
 * so never put notes or answers in it.
 */
export async function prepareAiInterviewer(roomId: number, role: RoomAccessRole): Promise<AiInterviewerSetup> {
    const room = await findRoom(roomId);
    if (!room || role === 'VIEWER') return { allowed: false, reason: ONLY_LOOKING };

    const isPrivate = isInterview(room);
    if (isPrivate) {
        const reason = whyNot(room) ?? (topicIn(room) ? null : NO_PROBLEM);
        if (reason) return { allowed: false, reason };
    }

    // An own question is not built into the agent. Only what the candidate reads goes in here.
    const { brief } = problemOf({ setup: room.interview?.setup, room });
    return {
        allowed: true,
        interview: isPrivate ? { adminId: room.adminId, roundMinutes: readSetup(room.interview?.setup).roundMinutes } : null,
        // Who practises alone is OWNER too
        canSpeak: !isPrivate || !canControlInterview(role),
        info: { track: room.track, problemId: room.problemId, private: isPrivate, role, ...(brief && { brief }) }
    };
}

/**
 * What stands in the voice call of an interview. A token cannot be taken back, so the agent also needs a permission that
 * can be: only the server can write the metadata of a LiveKit room, and it goes away with the room.
 */
const callInfo = (topic: Topic, paused: boolean) => JSON.stringify({ aiEnabled: true, ...topic, paused });

/** What the call is about now, as LiveKit has it. null: there is no call. */
async function topicOfCall(roomId: number): Promise<Topic | null> {
    const [call] = await liveKitRooms().listRooms([aiRoomName(roomId)]);
    const { round, problemId = null }: Partial<Topic> = JSON.parse(call?.metadata || '{}');
    return round ? { round, problemId } : null;
}

/**
 * Writes what the database says into the call. An interviewer can change it faster than LiveKit answers, so this looks
 * again after each write. `isAllowed`: the AI can speak there already, so the call is closed if it must not.
 */
async function writeCallInfo(roomId: number, isAllowed: boolean): Promise<string | null> {
    let written: string | undefined;
    for (let i = 0; i < MAX_WRITES; i++) {
        const room = await findRoom(roomId);
        const reason = whyNot(room);
        if (reason) {
            if (isAllowed) await stopAiInterviewer(roomId);
            return reason;
        }
        // When the interviewer takes the problem away, the AI keeps the last one
        const topic = topicIn(room!) ?? await topicOfCall(roomId);
        const info = topic && callInfo(topic, room!.interview!.aiPaused);
        if (!info || info === written) return null;
        try {
            await liveKitRooms().updateRoomMetadata(aiRoomName(roomId), info);
        } catch (e) {
            if (isNotFound(e)) return null; // there is no call
            throw e;
        }
        written = info;
        isAllowed = true;
    }
    return null;
}

/**
 * Lets the AI into an interview. Gives back the reason when the AI was turned off, the interview finished or the
 * problem was taken away in the meantime.
 */
export async function openAiInterviewer(roomId: number): Promise<string | null> {
    const room = await findRoom(roomId);
    const topic = room && topicIn(room);
    if (!topic) return NO_PROBLEM;
    const metadata = callInfo(topic, !!room.interview?.aiPaused);
    await liveKitRooms().createRoom({ name: aiRoomName(roomId), metadata, departureTimeout: WAIT_SECONDS });
    // Also when it was open already: then LiveKit may not have taken the new text
    return writeCallInfo(roomId, true);
}

/** Tells a running call that the problem or the pause changed. Throws when LiveKit does not answer. */
export async function tellAiInterviewer(roomId: number): Promise<void> {
    await writeCallInfo(roomId, false);
}

/**
 * Removes the AI interviewer from a room straight away by closing its voice call.
 *
 * Save `aiEnabled: false` first. Old tokens can reopen the call, but the reopened
 * room has no permission in it, so the agent will not speak there.
 * Throws if LiveKit could not be reached, because the AI may then still be present.
 */
export async function stopAiInterviewer(roomId: number): Promise<void> {
    try {
        await liveKitRooms().deleteRoom(aiRoomName(roomId));
    } catch (e) {
        if (!isNotFound(e)) throw e;
    }
}
