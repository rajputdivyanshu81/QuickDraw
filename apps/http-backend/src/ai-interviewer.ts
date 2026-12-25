import { RoomServiceClient, ServerError } from 'livekit-server-sdk';
import { prismaClient } from '@repo/db/client';
import type { RoomAccessRole } from '@repo/db/access';
import { loadCandidatePhase } from '@repo/db/interview-access';
import { problemOf } from './problem.js';

export const AI_OFF_MESSAGE = 'The AI interviewer is off for this interview';

/** The LiveKit room that holds the AI interviewer. Nothing else uses it. */
export const aiRoomName = (roomId: number) => `interview-${roomId}`;

function liveKitRooms() {
    const url = process.env.LIVEKIT_URL;
    if (!url) throw new Error('LIVEKIT_URL is missing in environment');
    return new RoomServiceClient(url, process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
}

async function isAiEnabled(roomId: number) {
    const interview = await prismaClient.interview.findUnique({
        where: { roomId },
        select: { aiEnabled: true }
    });
    return interview?.aiEnabled === true;
}

export type AiInterviewerSetup =
    | { allowed: false }
    /** `metadata` is signed into the voice token. It is undefined when the agent needs nothing extra. */
    | { allowed: true; metadata?: string };

/**
 * Decides whether the AI interviewer may be used in a room, and what the agent is told.
 *
 * Everything comes from the database. Browsers can read the metadata but not change it,
 * so never put notes or answers in it.
 */
export async function prepareAiInterviewer(roomId: number, role: RoomAccessRole): Promise<AiInterviewerSetup> {
    const room = await prismaClient.room.findUnique({
        where: { id: roomId },
        select: { track: true, problemId: true, visibility: true, interview: { select: { setup: true } } }
    });
    if (!room || role === 'VIEWER') return { allowed: false };

    // PRIVATE is the test for a company interview, not the Interview row: solo rooms
    // get an Interview row too, with aiEnabled false, once they have a review.
    const isPrivate = room.visibility === 'PRIVATE';
    if (isPrivate) {
        if (!(await isAiEnabled(roomId))) return { allowed: false };
        // The metadata names the problem, and locked work needs no interviewer
        if (await loadCandidatePhase(prismaClient, role, roomId) !== 'open') return { allowed: false };

        // A token cannot be taken back, so the agent also needs a permission that can be.
        // Only the server can write room metadata, and it goes away with the room.
        const rooms = liveKitRooms();
        const name = aiRoomName(roomId);
        const metadata = JSON.stringify({ aiEnabled: true });
        const created = await rooms.createRoom({ name, metadata });
        if (created.metadata !== metadata) await rooms.updateRoomMetadata(name, metadata);

        // It may have been turned off while the room was being created.
        if (!(await isAiEnabled(roomId))) {
            await stopAiInterviewer(roomId);
            return { allowed: false };
        }
    }

    // An own question is not built into the agent. Only what the candidate reads goes in here.
    const { brief } = problemOf({ setup: room.interview?.setup, room });
    if (!isPrivate && room.track !== 'LLD') return { allowed: true };
    return {
        allowed: true,
        metadata: JSON.stringify({ track: room.track, problemId: room.problemId, private: isPrivate, role, ...(brief && { brief }) })
    };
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
        if (e instanceof ServerError && e.code === 'not_found') return;
        throw e;
    }
}
