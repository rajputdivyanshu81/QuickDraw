/**
 * Pictures on boards, in a private bucket that speaks S3 (Cloudflare R2). The browser sends and loads the bytes
 * itself, with addresses that we sign and that soon stop working. Without the R2 settings pictures stay inside
 * the drawing, as they did before.
 */
import { randomUUID } from 'node:crypto';
import { AwsV4Signer } from 'aws4fetch';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { MAX_PICTURE_BYTES, PICTURE_ID, PICTURE_TYPES } from '@repo/common/limits';
import { getRoomAccess } from '@repo/db/access';
import { prismaClient } from '@repo/db/client';
import { loadCandidatePhase } from '@repo/db/interview-access';
import { HttpError, handle, parse, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { limitOf } from './shared.js';

/** Long enough to start sending or loading. What has started may take longer. */
const LINK_SECONDS = 2 * 60;
/** For a copy of someone's data, which can take a while to put together. */
const COPY_LINK_SECONDS = 60 * 60;
const ANSWER_MS = 10_000;
const DELETES_AT_ONCE = 25;

const UploadSchema = z.object({
    // No SVG: it can hold scripts. The site keeps it inside the drawing.
    type: z.enum(PICTURE_TYPES),
    size: z.number().int().min(1).max(MAX_PICTURE_BYTES)
});

/** null when pictures stay inside the drawing. Read at each use, because the settings from .env are not there yet while the files load. */
function bucket() {
    const [endpoint, name, accessKeyId, secretAccessKey] =
        ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'].map(key => process.env[key]?.trim());
    if (!endpoint || !name || !accessKeyId || !secretAccessKey) return null;
    return { url: `${endpoint.replace(/\/+$/, '')}/${name}`, accessKeyId, secretAccessKey };
}
type Bucket = NonNullable<ReturnType<typeof bucket>>;
export const hasPictureStore = () => bucket() !== null;

/** With the / at the end, or the pictures of room 12 would be among those of room 1. */
const folderOf = (roomId: number) => `rooms/${roomId}/`;

/** An address that allows this one request, with exactly these headers. */
async function sign({ url, ...keys }: Bucket, method: string, path: string, { query = {}, headers = {}, seconds = LINK_SECONDS }: {
    query?: Record<string, string>; headers?: Record<string, string>; seconds?: number;
} = {}): Promise<string> {
    const address = new URL(`${url}${path && `/${path}`}`);
    for (const [key, value] of Object.entries({ ...query, 'X-Amz-Expires': String(seconds) })) address.searchParams.set(key, value);
    // allHeaders: the type and the length are left out otherwise, and then anything could be sent
    const signed = await new AwsV4Signer({ ...keys, method, url: address.href, headers, service: 's3', region: 'auto', signQuery: true, allHeaders: true }).sign();
    return signed.url.href;
}

async function ask(from: Bucket, method: string, path: string, query?: Record<string, string>): Promise<string> {
    const res = await fetch(await sign(from, method, path, { query }), { method, signal: AbortSignal.timeout(ANSWER_MS) });
    const text = await res.text();
    if (!res.ok) throw new Error(`The bucket answered ${method} with ${res.status}`);
    return text;
}

const all = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map(found => found[1]!.replaceAll('&amp;', '&'));

/** Deletes every picture of a room. Throws when one is left, so that the room stays and it can be tried again. */
export async function deleteRoomPictures(roomId: number): Promise<void> {
    const from = bucket();
    if (!from) return;
    try {
        // A list has 1,000 at most. What was deleted is not in the next one.
        for (;;) {
            const keys = all(await ask(from, 'GET', '', { 'list-type': '2', prefix: folderOf(roomId) }), 'Key');
            if (!keys.length) return;
            for (let i = 0; i < keys.length; i += DELETES_AT_ONCE) {
                await Promise.all(keys.slice(i, i + DELETES_AT_ONCE).map(key => ask(from, 'DELETE', key)));
            }
        }
    } catch (e) {
        console.error('Could not delete the pictures of a room:', e instanceof Error ? e.message : e);
        throw new HttpError(502, 'The pictures on a board could not be deleted now. Try again in a moment.');
    }
}

/**
 * Once a day: deletes the pictures of rooms that are gone. An upload that was allowed just before its room was
 * deleted can arrive after it. Gives back how much is left to do.
 */
export async function deleteStrayPictures(): Promise<number> {
    const from = bucket();
    if (!from) return 0;
    let failed = 0;
    try {
        // Rooms get higher and higher numbers. With an empty or a much older database this stops us from deleting everything.
        const newest = (await prismaClient.room.findFirst({ orderBy: { id: 'desc' }, select: { id: true } }))?.id ?? 0;
        let next: string | undefined;
        do {
            const xml = await ask(from, 'GET', '', { 'list-type': '2', prefix: 'rooms/', delimiter: '/', ...(next && { 'continuation-token': next }) });
            next = all(xml, 'NextContinuationToken')[0];
            const ids = all(xml, 'Prefix').flatMap(folder => /^rooms\/(\d{1,10})\/$/.exec(folder)?.[1] ?? []).map(Number).filter(id => id < newest);
            const rooms = await prismaClient.room.findMany({ where: { id: { in: ids } }, select: { id: true } });
            const known = new Set(rooms.map(room => room.id));
            for (const id of ids) if (!known.has(id)) await deleteRoomPictures(id).catch(() => { failed++; });
        } while (next);
    } catch (e) {
        console.error('Could not look for old pictures:', e instanceof Error ? e.message : e);
        failed++;
    }
    return failed;
}

/**
 * For the copy of someone's data: a shape that they may have, with an address for its picture. They can have left the
 * board meanwhile, so they could not ask for the picture themselves.
 */
export async function withPictureLink(roomId: number, shape: unknown): Promise<unknown> {
    if (typeof shape !== 'object' || shape === null) return shape;
    // Whoever drew it can write anything into a shape, also an address of their own
    const { pictureUrl: _, ...rest } = shape as Record<string, unknown>;
    const from = bucket();
    if (!from || rest.type !== 'image' || typeof rest.picture !== 'string' || !PICTURE_ID.test(rest.picture)) return rest;
    return { ...rest, pictureUrl: await sign(from, 'GET', folderOf(roomId) + rest.picture, { seconds: COPY_LINK_SECONDS }) };
}

/** The room, for someone who may look at its board now. The same rules as for GET /chats/:roomId. */
async function lookedAt(req: Request) {
    const access = await getRoomAccess(prismaClient, userIdOf(req), req.params.roomId as string);
    if (access.status === 'missing') throw new HttpError(404, 'Room not found');
    if (access.status === 'denied') throw new HttpError(403, 'You do not have access to this room');
    const phase = await loadCandidatePhase(prismaClient, access.role, access.roomId);
    if (phase === 'closed') throw new HttpError(403, 'This interview is finished, so its room is closed');
    return { ...access, phase };
}

export function createPicturesRouter(): Router {
    const router = Router();
    const limit = (name: string, max: number, minutes: number, message: string) => limitOf(`picture-${name}`, {
        windowMs: minutes * 60_000,
        limit: max,
        keyGenerator: userIdOf,
        // Nothing is counted while pictures stay inside the drawing
        skip: () => !bucket(),
        message: { message }
    });

    /** Asks to add a picture. `upload` is null when it has to stay inside the drawing. */
    router.post('/:roomId', middleware, limit('upload', 60, 60, 'You have added many pictures. Wait a while and try again.'), handle(async req => {
        const to = bucket();
        if (!to) return { upload: null };
        const { type, size } = parse(UploadSchema, req.body);
        const { roomId, canEdit, phase } = await lookedAt(req);
        if (!canEdit) throw new HttpError(403, 'You can only look at this board');
        if (phase !== 'open') throw new HttpError(409, phase === 'waiting' ? 'The interview has not started' : 'The interview is finished');
        const picture = randomUUID();
        const url = await sign(to, 'PUT', folderOf(roomId) + picture, { headers: { 'content-type': type, 'content-length': String(size) } });
        return { upload: { picture, url } };
    }));

    /** Many, because a board can hold many pictures. */
    router.get('/:roomId/:picture', middleware, limit('look', 600, 1, 'You have opened many pictures. Wait a minute and try again.'), handle(async req => {
        const from = bucket(), picture = req.params.picture as string;
        if (!from || !PICTURE_ID.test(picture)) throw new HttpError(404, 'Picture not found');
        // The folder is that of the room that was checked, so a picture of another room is not found
        const { roomId } = await lookedAt(req);
        return { url: await sign(from, 'GET', folderOf(roomId) + picture) };
    }));

    return router;
}
