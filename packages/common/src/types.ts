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
    })
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
