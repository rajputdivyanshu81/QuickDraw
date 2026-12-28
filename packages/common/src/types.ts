import { z } from 'zod';

export const CreateUserSchema = z.object({
    username: z.string().min(3).max(30),
    password: z.string(),
    name: z.string()
});

export const SigninSchema = z.object({
    username: z.string().min(3).max(30),
    password: z.string()
});
export const CreateRoomSchema = z.object({
    name: z.string().min(3).max(20),
});

const roomKey = z
    .union([z.string(), z.number().int().nonnegative()])
    .transform(String)
    .pipe(z.string().min(1).max(200));

// Shape ids go into a SQL LIKE filter, so wildcards (% and _) must not get through.
const shapeId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
const shape = z.object({ id: shapeId }).passthrough();
const userKey = z.string().min(1).max(200);

/**
 * For what a browser changes. `n` numbers its changes, and the server answers each with `saved` or `save_failed`.
 * `again`: it was sent before, this long ago (ms), and may be saved already. Older sites send neither.
 */
const change = { roomId: roomKey, n: z.number().int().nonnegative().optional(), again: z.number().nonnegative().optional() };

function isShapeMessage(message: string) {
    try {
        return z.object({ shape }).safeParse(JSON.parse(message)).success;
    } catch {
        return false;
    }
}

export const INTERVIEW_STAGES = ["CLARIFY", "ENTITIES", "DIAGRAM", "CODE", "EXTEND", "DONE"] as const;
export type InterviewStage = (typeof INTERVIEW_STAGES)[number];

/** Sent to browsers as `interview_state`. Everyone in the room gets it, so nothing private belongs here. */
export interface InterviewState {
    stage: InterviewStage;
    stageEndsAt: string | null;
    startedAt: string | null;
    endedAt: string | null;
    aiEnabled: boolean;
    /** The AI interviewer is on, but hears and says nothing until an interviewer lets it go on. */
    aiPaused: boolean;
    revealedHints: number;
    /** Seconds left while the timer is paused, otherwise null. */
    pausedSeconds: number | null;
    /** The server's clock, because a browser's own may be wrong. */
    serverNow: string;
}

/** Sent as `call_people` when someone joins or leaves the room's video call. */
export interface CallPeople {
    people: { userId: string; name: string }[];
}

/** Largest code document a room may store, and so the largest single update. */
export const MAX_CODE_BYTES = 1024 * 1024;
const MAX_STATE_VECTOR_BYTES = 64 * 1024;
const MAX_AWARENESS_BYTES = 4 * 1024;

/** Base64 holding at most maxBytes. The length is checked first, so huge strings are never scanned. */
const base64 = (maxBytes: number) =>
    z.string().superRefine((value, ctx) => {
        const maxLength = Math.ceil(maxBytes / 3) * 4;
        const fail = (message: string) => ctx.addIssue({ code: "custom", message });
        if (value.length > maxLength) return fail("too_large");
        const padding = value.indexOf("=");
        const valid = value.length > 0
            && value.length % 4 === 0
            && !/[^A-Za-z0-9+/=]/.test(value)
            && (padding === -1 || /^={1,2}$/.test(value.slice(padding)));
        if (!valid) fail("invalid");
    });

/**
 * Every message a browser may send over the WebSocket. Shapes
 * keep fields not listed here, so new shape types are not silently cut down.
 */
export const ClientMessageSchema = z.discriminatedUnion("type", [
    z.object({ type: z.literal("join_room"), roomId: roomKey }),
    z.object({ type: z.literal("leave_room"), roomId: roomKey }),
    z.object({
        type: z.literal("chat"),
        ...change,
        // A drawn shape, sent as JSON text. Anything else would be saved but could not
        // be loaded or erased.
        message: z.string().refine(isShapeMessage)
    }),
    z.object({
        type: z.literal("update_shape"),
        ...change,
        shape
    }),
    z.object({ type: z.literal("delete_shape"), ...change, shapeId }),
    z.object({
        type: z.literal("group_message"),
        ...change,
        message: z.string().min(1).max(10000)
    }),
    // Whether this browser is in the room's video call. The answer is `call_people`, so send it on opening the room too.
    z.object({ type: z.literal("call_presence"), roomId: roomKey, inCall: z.boolean() }),
    z.object({
        type: z.literal("laser_pointer"),
        roomId: roomKey,
        x: z.number(),
        y: z.number()
    }),
    // Asks how many other people are in the room. The answer is `room_people`, which is also sent when that changes.
    z.object({ type: z.literal("room_people"), roomId: roomKey }),
    // Where someone's mouse is on the board. Never saved.
    z.object({ type: z.literal("pointer"), roomId: roomKey, x: z.number(), y: z.number() }),
    // `minutes` starts a shared countdown. Leave it out for a stage without one.
    z.object({
        type: z.literal("interview_stage"),
        roomId: roomKey,
        stage: z.enum(INTERVIEW_STAGES),
        minutes: z.number().min(0.5).max(180).optional()
    }),
    // Stops the countdown, or carries on from where it stopped.
    z.object({ type: z.literal("interview_pause"), roomId: roomKey, paused: z.boolean() }),
    // Sent after someone was removed. The server looks up their access again and closes the room for them.
    z.object({ type: z.literal("member_removed"), roomId: roomKey, userId: userKey }),
    // Sent after a board was deleted. The server looks, and closes it for everyone who still has it open.
    z.object({ type: z.literal("room_deleted"), roomId: roomKey }),
    // Sent after the owner of a board changed who may do what. The server looks up everyone in it again.
    z.object({ type: z.literal("sharing_changed"), roomId: roomKey }),
    // Asks for the current interview state. From an interviewer it also tells everyone else,
    // for changes made over HTTP: the AI switch, its pause and revealed follow-ups.
    z.object({ type: z.literal("interview_refresh"), roomId: roomKey }),
    // Shared code editor. The payloads are Yjs binary formats; the server decodes and checks them.
    z.object({ type: z.literal("code_sync"), roomId: roomKey, stateVector: base64(MAX_STATE_VECTOR_BYTES) }),
    z.object({ type: z.literal("code_update"), roomId: roomKey, update: base64(MAX_CODE_BYTES) }),
    z.object({ type: z.literal("code_awareness"), roomId: roomKey, update: base64(MAX_AWARENESS_BYTES) })
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
