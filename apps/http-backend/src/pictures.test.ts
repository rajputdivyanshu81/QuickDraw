import { createHash, createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PICTURE_BYTES } from '@repo/common/limits';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn(), findMany: vi.fn() },
    room: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() },
    chat: { deleteMany: vi.fn() },
    roomMessage: { deleteMany: vi.fn() },
    interview: { findUnique: vi.fn(), findMany: vi.fn() },
    teamInvite: { deleteMany: vi.fn() },
    voiceCall: { deleteMany: vi.fn() },
    $transaction: vi.fn()
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }, createClerkClient: () => ({}) }));

const listen = (server: Server) => new Promise<string>(resolve => server.listen(0, () => resolve(`http://localhost:${(server.address() as AddressInfo).port}`)));
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();
const quoted = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Checks a signature the way S3 does, from what really arrived and without the library that made it. */
function isSigned(req: IncomingMessage, url: URL): boolean {
    const q = url.searchParams, date = q.get('X-Amz-Date') ?? '', scope = `${date.slice(0, 8)}/auto/s3/aws4_request`;
    const sent = Date.parse(date.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'));
    if (q.get('X-Amz-Credential') !== `key-id/${scope}` || !(Date.now() < sent + Number(q.get('X-Amz-Expires')) * 1000)) return false;
    const names = q.get('X-Amz-SignedHeaders')!.split(';');
    const query = [...q].filter(([name]) => name !== 'X-Amz-Signature').map(pair => pair.map(quoted).join('=')).sort().join('&');
    const request = [req.method, url.pathname, query, ...names.map(name => `${name}:${req.headers[name] ?? ''}`), '', names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
    const text = ['AWS4-HMAC-SHA256', date, scope, createHash('sha256').update(request).digest('hex')].join('\n');
    const key = ['auto', 's3', 'aws4_request'].reduce<Buffer>((made, part) => hmac(made, part), hmac('AWS4secret', date.slice(0, 8)));
    return hmac(key, text).toString('hex') === q.get('X-Amz-Signature');
}

/** key → type and bytes */
const files = new Map<string, { type: string; bytes: string }>();
let perList: number, requests: string[], broken: (method: string, key: string) => boolean;
const s3 = createServer((req, res) => {
    const url = new URL(req.url!, 'http://s3.test'), method = req.method!;
    const key = url.pathname.replace(/^\/pics\/?/, '');
    let bytes = '';
    req.on('data', part => { bytes += part; });
    req.on('end', () => {
        const answer = (status: number, body = '', type = 'application/xml') => res.writeHead(status, { 'content-type': type }).end(body);
        requests.push(`${method} ${key}`);
        if (!url.pathname.startsWith('/pics') || !isSigned(req, url)) return answer(403);
        if (broken(method, key)) return answer(503);
        if (method === 'PUT') {
            files.set(key, { type: req.headers['content-type']!, bytes });
            return answer(200);
        }
        if (method === 'DELETE') {
            files.delete(key);
            return answer(204);
        }
        if (key) {
            const file = files.get(key);
            return file ? answer(200, file.bytes, file.type) : answer(404);
        }
        const q = url.searchParams, prefix = q.get('prefix')!, after = q.get('continuation-token') ?? '';
        const found = [...files.keys()].filter(k => k.startsWith(prefix)).sort();
        const names = q.get('delimiter') ? [...new Set(found.map(k => `${prefix}${k.slice(prefix.length).split('/')[0]}/`))] : found;
        const page = names.filter(name => name > after).slice(0, perList);
        const more = names.some(name => name > (page.at(-1) ?? ''));
        const tag = q.get('delimiter') ? (name: string) => `<CommonPrefixes><Prefix>${name}</Prefix></CommonPrefixes>` : (name: string) => `<Contents><Key>${name}</Key></Contents>`;
        answer(200, `<ListBucketResult><Prefix>${prefix}</Prefix>${page.map(tag).join('')}${more && page.length ? `<NextContinuationToken>${page.at(-1)}</NextContinuationToken>` : ''}</ListBucketResult>`);
    });
});

const roles: Record<string, string> = { cand: 'CANDIDATE', editor: 'EDITOR', viewer: 'VIEWER' };
const rooms: Record<string, object> = {
    1: { id: 1, visibility: 'LINK', shareKey: 'k'.repeat(43) },
    2: { id: 2, visibility: 'PRIVATE', shareKey: null },
    12: { id: 12, visibility: 'LINK', shareKey: 'k'.repeat(43) }
};
let app: Server, base: string, bucketAt: string, who = 0;
let deleteStrayPictures: typeof import('./pictures.ts').deleteStrayPictures, deleteRows: typeof import('./rooms.ts').deleteRows, withPictureLink: typeof import('./pictures.ts').withPictureLink;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    // Before the rest loads, because dotenv does not replace what is set
    for (const key of ['STREAM_API_KEY', 'STREAM_API_SECRET', 'REDIS_URL']) process.env[key] = '';
    const { app: express } = await import('./index.ts');
    ({ deleteStrayPictures, withPictureLink } = await import('./pictures.ts'));
    ({ deleteRows } = await import('./rooms.ts'));
    app = express.listen(0);
    base = `http://localhost:${(app.address() as AddressInfo).port}`;
    bucketAt = await listen(s3);
}, 60000);
afterAll(() => { app.close(); s3.close(); });

let times: object, known: number[];
beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.assign(process.env, { R2_ENDPOINT: `${bucketAt}/`, R2_BUCKET: 'pics', R2_ACCESS_KEY_ID: 'key-id', R2_SECRET_ACCESS_KEY: 'secret' });
    files.clear();
    requests = [];
    perList = 1000;
    broken = () => false;
    times = { startedAt: new Date(), stageEndsAt: null, endedAt: null };
    known = [1, 2, 12];
    db.room.findUnique.mockImplementation(async ({ where, select }: any) => {
        const room = rooms[where.id ?? { plan: 1 }[where.slug as string] ?? 0];
        const role = roles[String(select.members.where.userId).replace(/\d+$/, '')];
        return room ? { adminId: 'owner', members: role ? [{ role }] : [], ...room } : null;
    });
    db.interview.findUnique.mockImplementation(async () => times);
    db.room.findFirst.mockImplementation(async () => ({ id: Math.max(...known) }));
    db.room.findMany.mockImplementation(async ({ where }: any) => known.filter(id => where.id.in.includes(id)).map(id => ({ id })));
    db.$transaction.mockResolvedValue([]);
});

async function call(user: string, path: string, method = 'GET', body?: unknown) {
    const res = await fetch(base + path, { method, headers: { Authorization: user && `Bearer ${user}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}
const png = { type: 'image/png', size: 5 };
const askUpload = (user: string, room: number | string = 1, body: object = png) => call(user, `/pictures/${room}`, 'POST', body);
const send = (url: string, body: string, type = 'image/png') => fetch(url, { method: 'PUT', body, headers: { 'Content-Type': type } });
/** Adds a picture and gives back its name. */
async function add(room = 1, user = 'owner') {
    const { body } = await askUpload(user, room);
    expect((await send(body.upload.url, 'bytes')).status).toBe(200);
    return body.upload.picture as string;
}
const fill = (room: number, count: number) => { for (let i = 0; i < count; i++) files.set(`rooms/${room}/${String(i).padStart(5, '0')}`, { type: 'image/png', bytes: '' }); };
const left = (room: number) => [...files.keys()].filter(key => key.startsWith(`rooms/${room}/`)).length;

describe('sending and loading', () => {
    it('goes straight to the bucket, and others in the room can load it', async () => {
        const picture = await add();
        expect([...files]).toEqual([[`rooms/1/${picture}`, { type: 'image/png', bytes: 'bytes' }]]);
        for (const user of ['owner', 'editor', 'viewer']) {
            const { body } = await call(user, `/pictures/1/${picture}`);
            const res = await fetch(body.url);
            expect([res.status, res.headers.get('content-type'), await res.text()]).toEqual([200, 'image/png', 'bytes']);
        }
        // A room can also be opened by its name
        expect((await fetch((await call('owner', `/pictures/plan/${picture}`)).body.url)).status).toBe(200);
    });

    it('the address works only for this size and type, and only for a short time', async () => {
        const { url } = (await askUpload('owner')).body.upload;
        const q = new URL(url).searchParams;
        expect([q.get('X-Amz-SignedHeaders'), q.get('X-Amz-Expires')]).toEqual(['content-length;content-type;host', '120']);
        expect((await send(url, 'far too long')).status).toBe(403);
        expect((await send(url, 'bytes', 'text/html')).status).toBe(403);
        expect((await send(url.replace('/rooms/1/', '/rooms/12/'), 'bytes')).status).toBe(403);
        expect((await fetch(url)).status).toBe(403);
        expect(files.size).toBe(0);
        expect(url).not.toContain('=secret');
    });

    it.each([
        { type: 'image/svg+xml', size: 5 }, { type: 'text/html', size: 5 }, { size: 5 }, { type: 'image/png' }, { type: 'image/png', size: 0 },
        { type: 'image/png', size: 1.5 }, { type: 'image/png', size: '5' }, { type: 'image/png', size: MAX_PICTURE_BYTES + 1 }
    ])('refuses %j', async body => { expect((await askUpload('owner', 1, body)).status).toBe(400); });

    it('takes the largest picture', async () => { expect((await askUpload('owner', 1, { type: 'image/gif', size: MAX_PICTURE_BYTES })).status).toBe(200); });

    it('a picture of another room is not found, and names lead nowhere else', async () => {
        const picture = await add(2);
        const { body } = await call('owner', `/pictures/1/${picture}`);
        expect((await fetch(body.url)).status).toBe(404);
        for (const name of ['..%2F2%2Fx', `..%2F2%2F${picture}`, 'x', picture.toUpperCase()]) expect((await call('owner', `/pictures/1/${name}`)).status).toBe(404);
    });
});

describe('who may', () => {
    it('needs a login, a room and access to it', async () => {
        const picture = await add();
        for (const [user, room, status] of [['', 1, 403], ['stranger', 1, 403], ['stranger', 2, 403], ['owner', 99, 404]] as const) {
            expect([user, room, (await askUpload(user, room)).status]).toEqual([user, room, status]);
            expect([user, room, (await call(user, `/pictures/${room}/${picture}`)).status]).toEqual([user, room, status]);
        }
    });

    it('someone who may only look adds nothing', async () => {
        expect(await askUpload('viewer')).toEqual({ status: 403, body: { message: 'You can only look at this board' } });
    });

    // The same as for the shapes, which GET /chats/:roomId gives them before the start too
    it.each([
        ['waiting', null, null, 409, 200], ['running', new Date(), null, 200, 200],
        ['finished', new Date(0), new Date(Date.now() - 60_000), 409, 200], ['closed', new Date(0), new Date(Date.now() - 16 * 60_000), 403, 403]
    ])('a candidate of a %s interview', async (_, startedAt, endedAt, adds, looks) => {
        const picture = await add(2);
        times = { startedAt, stageEndsAt: null, endedAt };
        expect((await askUpload('cand', 2)).status).toBe(adds);
        expect((await call('cand', `/pictures/2/${picture}`)).status).toBe(looks);
        expect((await call('cand', '/chats/2')).status === 403).toBe(looks === 403);
        expect((await askUpload('owner', 2)).status).toBe(200);
    });

    it('counts uploads for each person', async () => {
        const all = await Promise.all(Array.from({ length: 61 }, () => askUpload('editor7')));
        expect(all.filter(r => r.status === 429)).toHaveLength(1);
        expect((await askUpload('editor8')).status).toBe(200);
    });
});

describe('without the settings', () => {
    it.each(['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'])('pictures stay inside the drawing when %s is empty', async key => {
        process.env[key] = ' ';
        const user = `editor${100 + who++}`;
        // More than the limit, which is not for them
        const all = await Promise.all(Array.from({ length: 62 }, () => askUpload(user)));
        expect(new Set(all.map(r => JSON.stringify(r)))).toEqual(new Set(['{"status":200,"body":{"upload":null}}']));
        expect((await call('owner', '/pictures/1/1b4e28ba-2fa1-41d2-883f-0016d3cca427')).status).toBe(404);
        await deleteRows(1);
        expect(db.$transaction).toHaveBeenCalledTimes(1);
        expect(await deleteStrayPictures()).toBe(0);
        expect(db.room.findFirst).not.toHaveBeenCalled();
        expect(requests).toEqual([]);
    });
});

describe('deleting a room', () => {
    it('takes all its pictures, also more than one list, and those of no other room', async () => {
        perList = 100;
        fill(1, 230);
        fill(12, 3);
        db.$transaction.mockImplementation(async () => { expect(left(1)).toBe(0); });
        await deleteRows(1);
        expect(db.$transaction).toHaveBeenCalledTimes(1);
        expect([left(1), left(12)]).toEqual([0, 3]);
    });

    it('keeps the room when a picture cannot be deleted, and the next try finishes', async () => {
        fill(1, 60);
        broken = (method, key) => method === 'DELETE' && key.endsWith('00040');
        await expect(deleteRows(1)).rejects.toMatchObject({ status: 502 });
        expect(db.$transaction).not.toHaveBeenCalled();
        expect(files.has('rooms/1/00040')).toBe(true);
        broken = () => false;
        await deleteRows(1);
        expect(left(1)).toBe(0);
        expect(db.$transaction).toHaveBeenCalledTimes(1);
    });

    it('says so to the person who deletes the board', async () => {
        fill(1, 1);
        db.room.findFirst.mockResolvedValue({ id: 1 });
        broken = method => method === 'DELETE';
        expect(await call('owner', '/rooms/1', 'DELETE')).toEqual({ status: 502, body: { message: 'The pictures on a board could not be deleted now. Try again in a moment.' } });
        broken = () => false;
        expect((await call('owner', '/rooms/1', 'DELETE')).status).toBe(200);
        expect(files.size).toBe(0);
    });

    it('keeps the room when the bucket does not answer', async () => {
        fill(1, 1);
        broken = method => method === 'GET';
        await expect(deleteRows(1)).rejects.toMatchObject({ status: 502 });
        expect(db.$transaction).not.toHaveBeenCalled();
    });
});

describe('once a day', () => {
    it('deletes what arrived after its room was deleted', async () => {
        fill(1, 1);
        fill(5, 2);
        fill(12, 1);
        // Newer than every room we know: this may be the wrong database
        fill(13, 1);
        expect(await deleteStrayPictures()).toBe(0);
        expect([1, 5, 12, 13].map(left)).toEqual([1, 0, 1, 1]);
    });

    it('looks at every room, one list after another', async () => {
        perList = 10;
        for (let room = 1; room <= 25; room++) fill(room, 1);
        known = [1, 2000];
        await deleteStrayPictures();
        expect([...files.keys()]).toEqual(['rooms/1/00000']);
    });

    it('is part of the daily job, also on a server without email', async () => {
        fill(5, 1);
        db.user.findMany.mockResolvedValue([]);
        db.interview.findMany.mockResolvedValue([]);
        db.teamInvite.deleteMany.mockResolvedValue({ count: 0 });
        vi.stubEnv('REMINDER_SECRET', 'daily');
        try {
            await call('daily', '/reminders/run', 'POST');
        } finally {
            vi.unstubAllEnvs();
        }
        expect(left(5)).toBe(0);
    });

    it('deletes nothing for an empty database', async () => {
        fill(5, 1);
        db.room.findFirst.mockResolvedValue(null);
        await deleteStrayPictures();
        expect(left(5)).toBe(1);
    });

    it('says what failed, does the rest, and tries again the next day', async () => {
        fill(5, 1);
        fill(6, 1);
        broken = (method, key) => method === 'DELETE' && key.startsWith('rooms/5/');
        expect(await deleteStrayPictures()).toBe(1);
        expect([left(5), left(6)]).toEqual([1, 0]);
        broken = () => true;
        expect(await deleteStrayPictures()).toBe(1);
        broken = () => false;
        expect(await deleteStrayPictures()).toBe(0);
        expect(left(5)).toBe(0);
    });
});

describe('a copy of someone’s data', () => {
    it('has an address for each stored picture, for an hour, and none that somebody drew', async () => {
        const picture = await add(2);
        const { pictureUrl, ...rest } = await withPictureLink(2, { id: 'a', type: 'image', picture, pictureUrl: 'https://evil.test' }) as Record<string, string>;
        expect(rest).toEqual({ id: 'a', type: 'image', picture });
        expect(await (await fetch(pictureUrl!)).text()).toBe('bytes');
        expect(new URL(pictureUrl!).searchParams.get('X-Amz-Expires')).toBe('3600');
        for (const shape of [{ type: 'rect', picture }, { type: 'image', data: 'data:image/png;base64,AA' }, { type: 'image', picture: '../1/x' }]) {
            expect(await withPictureLink(2, { ...shape, pictureUrl: 'https://evil.test' })).toEqual(shape);
        }
        for (const nothing of [null, 'x', 5]) expect(await withPictureLink(2, nothing)).toBe(nothing);
    });
});
