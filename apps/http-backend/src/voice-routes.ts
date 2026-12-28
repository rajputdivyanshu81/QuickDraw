import { Router } from 'express';
import { AccessToken } from 'livekit-server-sdk';
import { VoiceAliveSchema, VoiceTokenSchema, type VoiceAlive, type VoiceRefusal, type VoiceTicket } from '@repo/common/voice';
import { getRoomAccess } from '@repo/db/access';
import { prismaClient } from '@repo/db/client';
import { openAiInterviewer, prepareAiInterviewer, stopAiInterviewer, voiceIdentity, voiceRoomOf, whyNoAi, type AiInterviewerSetup } from './ai-interviewer.js';
import { HttpError, handle, parse, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { limitOf } from './shared.js';
import { cancelVoiceCall, noteVoiceCall, perPerson, startVoiceCall, type Limit } from './voice-minutes.js';

/** Only for joining. A browser that is in the call gets new ones from LiveKit. */
const TOKEN_SECONDS = 5 * 60;

const msUntil = (end: Date) => Math.max(0, end.getTime() - Date.now());

const NO_MINUTES: Record<Limit, () => string> = {
    person: () => `You have used your ${perPerson()} minutes with the AI interviewer for today.`,
    day: () => 'The voice minutes of today are used up. All people share them.',
    month: () => 'The voice minutes of this month are used up. All people share them.'
};

/** What the person may do in this room. Without a room they talk to the AI alone. */
async function roomFor(userId: string, roomName: string | undefined): Promise<{ roomId: number | null; setup: AiInterviewerSetup }> {
    if (roomName === undefined) return { roomId: null, setup: { allowed: true, interview: null, info: {} } };
    const access = await getRoomAccess(prismaClient, userId, roomName.replace(/^interview-/, ''));
    if (access.status === 'missing') throw new HttpError(404, 'Room not found');
    if (access.status === 'denied') throw new HttpError(403, 'You do not have access to this room');
    return { roomId: access.roomId, setup: await prepareAiInterviewer(access.roomId, access.role) };
}

/** The voice of the AI interviewer. Every call starts here, so this is where its minutes are counted. */
export function createVoiceRouter(): Router {
    const router = Router();
    router.use(middleware);
    // By person and not by address: behind the proxy of our host, many people share one
    const limit = (name: string, max: number, message: string) => limitOf(name, { windowMs: 60_000, limit: max, keyGenerator: userIdOf, message: { message } });

    router.post('/token', limit('voice', 20, 'You have started the voice many times. Wait a minute and try again.'), handle(async (req, res): Promise<VoiceTicket | VoiceRefusal> => {
        const userId = userIdOf(req);
        const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret, LIVEKIT_URL: url } = process.env;
        if (!key || !secret || !url) throw new HttpError(500, 'LiveKit credentials missing in environment');

        const { roomId, setup } = await roomFor(userId, parse(VoiceTokenSchema, req.body ?? {}).roomName);
        if (!setup.allowed) throw new HttpError(403, setup.reason);

        const call = await startVoiceCall({ userId, roomId, interview: setup.interview });
        if ('limit' in call) {
            res.status(429);
            return { message: NO_MINUTES[call.limit](), again: call.again.toISOString() };
        }

        try {
            const reason = setup.interview && roomId !== null ? await openAiInterviewer(roomId) : null;
            if (reason) throw new HttpError(403, reason);
            // The server picks the voice room. Whoever holds this token can listen in.
            const roomName = voiceRoomOf(userId, roomId), identity = voiceIdentity(userId);
            const token = new AccessToken(key, secret, { identity, name: identity, metadata: JSON.stringify({ ...setup.info, endsAt: call.endsAt.toISOString() }), ttl: TOKEN_SECONDS });
            token.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });
            return { token: await token.toJwt(), roomName, url, call: { id: call.id, msLeft: msUntil(call.endsAt) } };
        } catch (e) {
            await cancelVoiceCall(call.id);
            throw e;
        }
    }));

    router.post('/calls/:id/alive', limit('voice-alive', 30, 'Too many requests. Wait a minute and try again.'), handle(async (req): Promise<VoiceAlive> => {
        const { left } = parse(VoiceAliveSchema, req.body ?? {});
        const id = String(req.params.id), userId = userIdOf(req);
        const call = await noteVoiceCall(id, userId, left);
        if (!call) return { msLeft: null };

        // Finish does not reach LiveKit by itself, so the first browser that comes afterwards ends the call for everybody
        const room = call.roomId === null ? null : await prismaClient.room.findUnique({ where: { id: call.roomId }, select: { visibility: true } });
        if (call.roomId !== null && room?.visibility === 'PRIVATE' && await whyNoAi(call.roomId)) {
            await stopAiInterviewer(call.roomId).catch(e => console.error('Could not close the voice call of an interview:', e instanceof Error ? e.message : e));
            if (!left) await noteVoiceCall(id, userId, true);
            return { msLeft: null };
        }
        return { msLeft: left ? null : msUntil(call.endsAt) };
    }));

    return router;
}
