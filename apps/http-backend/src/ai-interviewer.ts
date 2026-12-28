import { RoomServiceClient, ServerError } from 'livekit-server-sdk';
import { prismaClient } from '@repo/db/client';
import type { RoomAccessRole } from '@repo/db/access';
import { candidatePhase, interviewTimes } from '@repo/db/interview-access';
import { problemOf, readSetup } from './problem.js';

export const AI_OFF_MESSAGE = 'The AI interviewer is off for this interview';
const NOT_STARTED = 'The AI interviewer comes when the interview has started';
const FINISHED = 'This interview is finished, so the AI interviewer has left';
const ONLY_LOOKING = 'You can only look at this board, so you cannot talk to the AI interviewer here';
/** LiveKit closes a call this long after the last person left, and then the AI forgets what was said. Enough for a reload. */
const WAIT_SECONDS = 120;

/** The LiveKit room that holds the AI interviewer. Nothing else uses it. */
export const aiRoomName = (roomId: number) => `interview-${roomId}`;
/** A call without a room is one for each person. */
export const voiceRoomOf = (userId: string, roomId: number | null) => roomId === null ? `interview-${userId}` : aiRoomName(roomId);
export const voiceIdentity = (userId: string) => `User-${userId}`;

function liveKitRooms() {
    const url = process.env.LIVEKIT_URL;
    if (!url) throw new Error('LIVEKIT_URL is missing in environment');
    return new RoomServiceClient(url, process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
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

/** Why the AI cannot take part in this interview now, for anybody in it. null: it can. */
export async function whyNoAi(roomId: number): Promise<string | null> {
    const interview = await prismaClient.interview.findUnique({
        where: { roomId },
        select: { aiEnabled: true, ...interviewTimes }
    });
    if (!interview?.aiEnabled) return AI_OFF_MESSAGE;
    if (!interview.startedAt) return NOT_STARTED;
    // Also for interviewers: with a candidate who is gone, the AI would only use up minutes
    return interview.endedAt || candidatePhase('CANDIDATE', interview) !== 'open' ? FINISHED : null;
}

export type AiInterviewerSetup =
    | { allowed: false; reason: string }
    | {
        allowed: true;
        /** null when somebody practises. */
        interview: { adminId: string; roundMinutes: number } | null;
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
    const room = await prismaClient.room.findUnique({
        where: { id: roomId },
        select: { adminId: true, track: true, problemId: true, visibility: true, interview: { select: { setup: true } } }
    });
    if (!room || role === 'VIEWER') return { allowed: false, reason: ONLY_LOOKING };

    // PRIVATE is the test for a company interview, not the Interview row: solo rooms
    // get an Interview row too, with aiEnabled false, once they have a review.
    const isPrivate = room.visibility === 'PRIVATE';
    if (isPrivate) {
        const reason = await whyNoAi(roomId);
        if (reason) return { allowed: false, reason };
    }

    // An own question is not built into the agent. Only what the candidate reads goes in here.
    const { brief } = problemOf({ setup: room.interview?.setup, room });
    return {
        allowed: true,
        interview: isPrivate ? { adminId: room.adminId, roundMinutes: readSetup(room.interview?.setup).roundMinutes } : null,
        info: isPrivate || room.track === 'LLD'
            ? { track: room.track, problemId: room.problemId, private: isPrivate, role, ...(brief && { brief }) }
            : {}
    };
}

/**
 * Lets the AI into an interview. A token cannot be taken back, so the agent also needs a permission that can be:
 * only the server can write the metadata of a LiveKit room, and it goes away with the room.
 * Gives back the reason when the AI was turned off, or the interview finished, in the meantime.
 */
export async function openAiInterviewer(roomId: number): Promise<string | null> {
    const rooms = liveKitRooms();
    const name = aiRoomName(roomId);
    const metadata = JSON.stringify({ aiEnabled: true });
    const created = await rooms.createRoom({ name, metadata, departureTimeout: WAIT_SECONDS });
    if (created.metadata !== metadata) await rooms.updateRoomMetadata(name, metadata);

    const reason = await whyNoAi(roomId);
    if (reason) await stopAiInterviewer(roomId);
    return reason;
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
