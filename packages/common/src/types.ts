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

function isShapeMessage(message: string) {
    try {
        return z.object({ shape }).safeParse(JSON.parse(message)).success;
    } catch {
        return false;
    }
}

/** Largest code document a room may store, and so the largest single update. */
export const MAX_CODE_BYTES = 1024 * 1024;
const MAX_STATE_VECTOR_BYTES = 64 * 1024;
const MAX_AWARENESS_BYTES = 4 * 1024;

/** Base64 holding at most maxBytes. The length is checked first, so huge strings are never scanned. */
const base64 = (maxBytes: number) =>
    z.string().superRefine((value, ctx) => {
        const maxLength = Math.ceil(maxBytes / 3) * 4;
        const fail = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
        if (value.length > maxLength) return fail("too_large");
        const padding = value.indexOf("=");
        const valid = value.length > 0
            && value.length % 4 === 0
            && !/[^A-Za-z0-9+/=]/.test(value)
            && (padding === -1 || /^={1,2}$/.test(value.slice(padding)));
        if (!valid) fail("invalid");
    });

/**
 * Every message a browser may send over the WebSocket. Shapes and voice signals
 * keep fields not listed here, so new shape types are not silently cut down.
 */
export const ClientMessageSchema = z.discriminatedUnion("type", [
    z.object({ type: z.literal("join_room"), roomId: roomKey }),
    z.object({ type: z.literal("leave_room"), roomId: roomKey }),
    z.object({
        type: z.literal("chat"),
        roomId: roomKey,
        // A drawn shape, sent as JSON text. Anything else would be saved but could not
        // be loaded or erased.
        message: z.string().refine(isShapeMessage)
    }),
    z.object({
        type: z.literal("update_shape"),
        roomId: roomKey,
        shape
    }),
    z.object({ type: z.literal("delete_shape"), roomId: roomKey, shapeId }),
    z.object({
        type: z.literal("group_message"),
        roomId: roomKey,
        message: z.string().min(1).max(10000)
    }),
    z.object({ type: z.literal("voice_query"), roomId: roomKey }),
    z.object({ type: z.literal("voice_ready"), roomId: roomKey }),
    z.object({ type: z.literal("voice_left"), roomId: roomKey }),
    z.object({ type: z.literal("voice_request"), roomId: roomKey }),
    z.object({ type: z.literal("voice_accept"), roomId: roomKey, targetUserId: userKey }),
    z.object({
        type: z.literal("voice_signal"),
        roomId: roomKey,
        targetUserId: userKey,
        signal: z.object({}).passthrough()
    }),
    z.object({
        type: z.literal("laser_pointer"),
        roomId: roomKey,
        x: z.number(),
        y: z.number()
    }),
    // Shared code editor. The payloads are Yjs binary formats; the server decodes and checks them.
    z.object({ type: z.literal("code_sync"), roomId: roomKey, stateVector: base64(MAX_STATE_VECTOR_BYTES) }),
    z.object({ type: z.literal("code_update"), roomId: roomKey, update: base64(MAX_CODE_BYTES) }),
    z.object({ type: z.literal("code_awareness"), roomId: roomKey, update: base64(MAX_AWARENESS_BYTES) })
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
