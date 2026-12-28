import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from './http.js';

/** What was done, in order. */
const order = vi.hoisted(() => [] as string[]);
const table = vi.hoisted(() => () => ({
    count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn(), update: vi.fn(), upsert: vi.fn()
}));
const db = vi.hoisted(() => {
    const names = ['user', 'room', 'roomMessage', 'roomMember', 'roomInvite', 'roomCall', 'callRecording', 'interview', 'interviewQuestion', 'interviewNote',
        'interviewReview', 'dsaProgress', 'dsaSubmission', 'dsaDay', 'emailUse', 'chat', 'payment', 'voiceCall', 'team', 'teamMember', 'teamInvite', 'candidate', 'blockedEmail'] as const;
    return { ...Object.fromEntries(names.map(n => [n, table()])) as Record<typeof names[number], ReturnType<typeof table>>, $transaction: vi.fn(), $queryRaw: vi.fn() };
});
const steps = vi.hoisted(() => ({
    cancelForDeletion: vi.fn(), checkRoomRecordings: vi.fn(), syncRemindersLater: vi.fn(), deleteRoomRecordings: vi.fn(), removeFromCall: vi.fn(), deleteRows: vi.fn(), stopReminders: vi.fn(), syncReminders: vi.fn(),
    forgetPerson: vi.fn(), isVideoReady: vi.fn(), getUser: vi.fn(), deleteUser: vi.fn()
}));
vi.mock('@repo/db/client', async (load: () => Promise<{ Prisma: object }>) => ({ prismaClient: db, Prisma: (await load()).Prisma }));
const fromCopy = vi.hoisted(() => vi.fn());
vi.mock('@repo/db/read-copy', () => ({ fromCopy }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t, name: t }; },
    createClerkClient: () => ({ users: { getUser: steps.getUser, deleteUser: steps.deleteUser } })
}));
const pick = vi.hoisted(() => (...names: (keyof typeof steps)[]) => async (load: () => Promise<object>) =>
    ({ ...await load(), ...Object.fromEntries(names.map(n => [n, steps[n]])) }));
vi.mock('./interviews.js', pick('cancelForDeletion'));
vi.mock('./calls.js', pick('checkRoomRecordings', 'deleteRoomRecordings', 'removeFromCall'));
vi.mock('./rooms.js', pick('deleteRows'));
vi.mock('./reminders.js', pick('stopReminders', 'syncReminders', 'syncRemindersLater'));
vi.mock('./video.js', pick('forgetPerson', 'isVideoReady'));

const { finishDeletions, without, withoutPerson } = await import('./account.ts');
let server: Server, base: string, who = 0, me: string;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); });

const asCandidate = (change = {}) => ({
    id: 90, roomId: 9, title: 'Backend, Asha Rao', candidateNotes: 'Mail asha@x.test', candidateEmail: 'asha@x.test' as string | null, room: { members: [] as object[], invites: [] as object[] }, ...change
});
let own: { id: number; interview: { id: number } | null }[], tombstone: boolean;
beforeEach(() => {
    vi.resetAllMocks();
    order.length = 0;
    me = `me${++who}`; // limits and the memory of users are per person
    own = [{ id: 1, interview: null }, { id: 2, interview: { id: 20 } }];
    tombstone = false;
    fromCopy.mockImplementation(async read => read(db)); // as without DATABASE_READ_URL
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.user.findUnique.mockImplementation(async () => ({ password: tombstone ? 'deleted-account' : '' }));
    db.user.upsert.mockImplementation(async () => { if (tombstone) throw Object.assign(new Error('unique'), { code: 'P2002' }); });
    db.user.update.mockImplementation(async () => { tombstone = true; order.push('tombstone'); });
    db.room.findMany.mockImplementation(async () => [...own]);
    db.room.count.mockImplementation(async () => own.length);
    db.roomCall.findMany.mockResolvedValue([{ roomId: 2 }, { roomId: 9 }]);
    db.interview.findMany.mockResolvedValue([asCandidate()]);
    db.interview.findUnique.mockResolvedValue({ title: 'Backend, Asha Rao', candidateNotes: 'Mail asha@x.test' });
    db.interview.updateMany.mockResolvedValue({ count: 1 });
    db.teamMember.findMany.mockResolvedValue([]);
    db.candidate.findMany.mockResolvedValue([]);
    db.$queryRaw.mockImplementation(async () => { order.push('lock'); });
    db.$transaction.mockImplementation(async (work: any) => (typeof work === 'function' ? work(db) : Promise.all(work)));
    steps.isVideoReady.mockReturnValue(true);
    steps.syncReminders.mockResolvedValue(true);
    steps.cancelForDeletion.mockImplementation(async (_: string, id: number, onNotTold: (email: string) => void) => { order.push(`cancel ${id}`); onNotTold('late@x.test'); });
    steps.deleteRoomRecordings.mockImplementation(async (id: number) => { order.push(`files ${id}`); });
    steps.deleteRows.mockImplementation(async (id: number) => { order.push(`rows ${id}`); own = own.filter(r => r.id !== id); });
    steps.forgetPerson.mockImplementation(async () => { order.push('video name'); });
    steps.getUser.mockResolvedValue({
        firstName: 'Asha', lastName: 'Rao',
        emailAddresses: [{ emailAddress: 'Asha@x.test', verification: { status: 'verified' } }, { emailAddress: 'boss@x.test', verification: { status: 'unverified' } }]
    });
    steps.deleteUser.mockImplementation(async () => { order.push('login'); });
});

async function call(path: string, method = 'GET', body?: unknown, user = me) {
    const res = await fetch(base + path, { method, headers: { Authorization: user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}
const remove = () => call('/account/delete', 'POST', { confirm: 'DELETE' });

describe('deleting', () => {
    it('takes the recordings first and the login last', async () => {
        expect(await remove()).toEqual({ status: 200, body: { state: 'done', notTold: ['late@x.test'] } });
        expect(order.slice(0, 2)).toEqual(['files 2', 'files 9']);
        for (const [first, then] of [['cancel 2', 'rows 2'], ['rows 1', 'lock'], ['rows 2', 'lock'], ['lock', 'tombstone'], ['tombstone', 'video name'], ['video name', 'login']] as const) {
            expect(order.indexOf(first)).toBeGreaterThanOrEqual(0);
            expect(order.indexOf(first)).toBeLessThan(order.indexOf(then));
        }
        expect(order.at(-1)).toBe('login');
        expect(steps.deleteUser).toHaveBeenCalledExactlyOnceWith(me);
    });

    it('only ever names the person who asks', async () => {
        await call('/account/delete', 'POST', { confirm: 'DELETE', userId: 'someone', adminId: 'someone' });
        expect(steps.deleteUser.mock.calls).toEqual([[me]]);
        for (const name of ['roomMessage', 'dsaSubmission', 'dsaProgress', 'dsaDay', 'emailUse'] as const) {
            for (const [query] of db[name].deleteMany.mock.calls) expect(query).toEqual({ where: { userId: me } });
        }
        expect(db.interviewQuestion.deleteMany).toHaveBeenCalledWith({ where: { ownerId: me } });
        expect(db.interviewNote.deleteMany).toHaveBeenCalledWith({ where: { authorId: me } });
        for (const [query] of db.room.findMany.mock.calls) expect(query.where).toEqual({ adminId: me });
        expect(db.teamMember.findMany).toHaveBeenCalledWith({ where: { userId: me }, select: { teamId: true } });
        expect(db.user.update.mock.calls[0]![0].where).toEqual({ id: me });
        expect(db.chat.deleteMany).not.toHaveBeenCalled(); // drawings on boards of others stay
    });

    it('keeps scorecards, and the place of a candidate, without a name', async () => {
        await remove();
        expect(db.interviewReview.deleteMany).not.toHaveBeenCalled();
        expect(db.interviewReview.updateMany).toHaveBeenCalledWith({ where: { authorId: me }, data: { authorId: null } });
        expect(db.roomMember.deleteMany).toHaveBeenCalledWith({ where: { userId: me, role: { not: 'CANDIDATE' } } });
        const { data } = db.user.update.mock.calls[0]![0];
        expect(data).toMatchObject({ name: 'Deleted account', photo: null });
        expect(data.email).toMatch(/^pending-[\w-]{36}@deleted\.invalid$/);
    });

    it('clears the page a team has about them, and not one that is about somebody else by now', async () => {
        db.candidate.findMany.mockResolvedValue([{ id: 5 }, { id: 6 }]);
        db.candidate.findFirst.mockResolvedValueOnce({ name: 'Asha R.', email: 'work@x.test', notes: 'Asha was good. Write to work@x.test' }).mockResolvedValue(null);
        await remove();
        const [first] = db.candidate.findFirst.mock.calls[0]!;
        expect(first.where).toEqual({ id: 5, ...db.candidate.findMany.mock.calls[0]![0].where });
        expect(db.candidate.updateMany).toHaveBeenCalledExactlyOnceWith({
            where: { id: 5 }, data: { name: 'Deleted candidate', email: null, notes: 'the candidate was good. Write to the candidate' }
        });
    });

    it('takes name and address out of interviews where they were the candidate', async () => {
        await remove();
        const query = db.interview.findMany.mock.calls[0]![0].where;
        expect(query.OR[1]).toEqual({ candidateEmail: { in: ['asha@x.test'] } }); // and not the address that is not confirmed
        expect(db.interview.updateMany.mock.calls).toEqual([
            [{ where: { id: 90, candidateEmail: 'asha@x.test' }, data: { invitedAt: null, candidateAddedAt: expect.any(Date) } }],
            [{ where: { id: 90, candidateEmail: 'asha@x.test' }, data: { candidateEmail: null } }],
            [{ where: { id: 90 }, data: { title: 'Backend, the candidate', candidateNotes: 'Mail the candidate' } }]
        ]);
        expect(db.roomInvite.deleteMany).toHaveBeenCalledWith({ where: { roomId: 9, emailed: true, usedAt: null } });
        expect(steps.stopReminders).toHaveBeenCalledWith(90);
        expect(steps.syncReminders).toHaveBeenCalledWith(90);
        expect(steps.removeFromCall).toHaveBeenCalledWith(9, me);
    });

    it.each([
        ['another candidate was booked', { members: [{ userId: 'other' }], invites: [{ id: 'used' }] }],
        ['nobody used the link in our email', { members: [], invites: [] }]
    ])('leaves the address, invitation and reminders of someone else alone: %s', async (_, room) => {
        db.interview.findMany.mockResolvedValue([asCandidate({ candidateEmail: 'other@x.test', room })]);
        expect((await remove()).body.state).toBe('done');
        expect(db.interview.updateMany).toHaveBeenCalledExactlyOnceWith({ where: { id: 90 }, data: { title: 'Backend, the candidate', candidateNotes: 'Mail the candidate' } });
        expect([db.roomInvite.deleteMany.mock.calls, steps.stopReminders.mock.calls, steps.syncReminders.mock.calls]).toEqual([[], [], []]);
    });

    it('takes an address they do not sign in with, when they came with the link we sent there', async () => {
        db.interview.findMany.mockResolvedValue([asCandidate({ candidateEmail: 'work@x.test', room: { members: [], invites: [{ id: 'used' }] } })]);
        await remove();
        expect(db.interview.updateMany).toHaveBeenCalledWith({ where: { id: 90, candidateEmail: 'work@x.test' }, data: { candidateEmail: null } });
    });

    it('touches nothing of the person who is invited instead at that moment', async () => {
        db.interview.updateMany.mockImplementation(async ({ where }: any) => ({ count: 'candidateEmail' in where ? 0 : 1 }));
        expect((await remove()).body.state).toBe('done');
        expect([db.roomInvite.deleteMany.mock.calls, steps.stopReminders.mock.calls]).toEqual([[], []]);
    });

    it('gives that person their reminders back when it is a little later', async () => {
        db.interview.updateMany.mockImplementation(async ({ data }: any) => ({ count: data.candidateEmail === null ? 0 : 1 }));
        await remove();
        expect(steps.syncRemindersLater).toHaveBeenCalledWith(90);
    });

    it('keeps what the interviewer wrote meanwhile', async () => {
        db.interview.findUnique.mockResolvedValue({ title: 'New title', candidateNotes: 'Asha Rao is nice' });
        await remove();
        expect(db.interview.updateMany).toHaveBeenCalledWith({ where: { id: 90 }, data: { title: 'New title', candidateNotes: 'the candidate is nice' } });
    });

    it('keeps the address until the reminders are taken back, and is not done before', async () => {
        steps.syncReminders.mockResolvedValueOnce(false);
        expect((await remove()).status).toBe(502);
        expect(db.interview.updateMany.mock.calls.some(([q]) => 'candidateEmail' in q.data)).toBe(false);
        expect((await remove()).body.state).toBe('done');
    });

    it('changes nothing while a recording is not ready', async () => {
        steps.checkRoomRecordings.mockImplementation(async (id: number) => { if (id === 9) throw new HttpError(409, 'not finished'); });
        const { status, body } = await remove();
        expect([status, body.message]).toEqual([409, expect.stringContaining('not ready yet')]);
        expect([order, db.interview.updateMany.mock.calls, steps.deleteUser.mock.calls]).toEqual([[], [], []]);
    });

    it('refuses when recordings exist and the video service is not set up', async () => {
        steps.isVideoReady.mockReturnValue(false);
        expect((await remove()).status).toBe(502);
        expect(order).toEqual([]);
    });

    const failures: [string, () => { mockRejectedValueOnce(e: Error): unknown }][] = [
        ['reading the login', () => steps.getUser],
        ['the recordings', () => steps.deleteRoomRecordings],
        ['cancelling', () => steps.cancelForDeletion],
        ['the rows of a room', () => steps.deleteRows],
        ['the reminders', () => steps.stopReminders],
        ['the interviews as a candidate', () => db.interview.updateMany],
        ['the messages', () => db.roomMessage.deleteMany],
        ['the user', () => db.user.update],
        ['the name at the video service', () => steps.forgetPerson],
        ['the login', () => steps.deleteUser]
    ];
    it.each(failures)('does not report success when %s fails, and finishes the next time', async (_, step) => {
        step().mockRejectedValueOnce(new Error('down'));
        expect((await remove()).status).toBeGreaterThanOrEqual(500);
        expect(order).not.toContain('login');
        // The login is still there, so they can ask again, even when everything else is gone
        const second = await remove();
        expect(second.body).toEqual({ state: 'done', notTold: ['late@x.test'] }); // also what the first try found out
        expect(own).toEqual([]);
        expect(order.at(-1)).toBe('login');
    });

    it('is done when the login was deleted already', async () => {
        const gone = Object.assign(new Error('not found'), { status: 404 });
        steps.getUser.mockRejectedValue(gone);
        steps.deleteUser.mockRejectedValue(gone);
        expect((await remove()).body.state).toBe('done');
    });

    it('is finished by the daily job when only the login was left', async () => {
        steps.deleteUser.mockRejectedValueOnce(new Error('down'));
        expect((await remove()).status).toBe(502);
        expect(db.user.updateMany).not.toHaveBeenCalled(); // still marked as not finished
        db.user.findMany.mockResolvedValue([{ id: me }]);
        steps.deleteUser.mockRejectedValueOnce(new Error('down'));
        expect(await finishDeletions()).toBe(1);
        expect(await finishDeletions()).toBe(0);
        expect(steps.deleteUser).toHaveBeenLastCalledWith(me);
        expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { password: 'deleted-account', email: { startsWith: 'pending-' } } }));
        expect(db.user.updateMany).toHaveBeenCalledExactlyOnceWith({ where: { id: me, password: 'deleted-account' }, data: { email: expect.stringMatching(/^[\w-]{36}@deleted\.invalid$/) } });
    });

    it('deletes recordings also when checking them took all the time', async () => {
        const real = Date.now;
        let late = 0;
        vi.spyOn(Date, 'now').mockImplementation(() => real() + late);
        steps.checkRoomRecordings.mockImplementation(async () => { late += 20_000; });
        await remove();
        expect(order).toContain('files 2');
        vi.mocked(Date.now).mockRestore();
    });

    it('runs once for a double click', async () => {
        steps.getUser.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 200, null)));
        const [a, b] = await Promise.all([remove(), remove()]);
        expect([a.body.state, b.body.state]).toEqual(['done', 'done']);
        expect(steps.deleteUser).toHaveBeenCalledTimes(1);
    });

    it('stops in time when there is a lot, and says how much is left', async () => {
        own = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, interview: null }));
        const real = Date.now;
        let late = 0;
        vi.spyOn(Date, 'now').mockImplementation(() => real() + late);
        steps.deleteRows.mockImplementation(async (id: number) => { late += 4_000; own = own.filter(r => r.id !== id); });
        const first = await remove();
        expect(first.body.state).toBe('working');
        expect(first.body.left).toBeGreaterThan(0);
        expect(first.body.left).toBeLessThan(12);
        expect(tombstone).toBe(false);
        steps.deleteRows.mockImplementation(async (id: number) => { own = own.filter(r => r.id !== id); });
        expect((await remove()).body.state).toBe('done');
        vi.mocked(Date.now).mockRestore();
    });

    it('also deletes a room that appears just before the end', async () => {
        let isNew = true;
        db.$queryRaw.mockImplementation(async (sql: TemplateStringsArray) => { if (isNew && sql.join('').includes('"User"')) { isNew = false; own.push({ id: 5, interview: null }); } });
        expect((await remove()).body.state).toBe('done');
        expect(own).toEqual([]);
        expect(order.indexOf('rows 5')).toBeLessThan(order.indexOf('login'));
    });

    it.each([{}, { confirm: 'delete' }, { confirm: 'DELETE ' }, { confirm: true }])('needs the word, not %j', async body => {
        expect((await call('/account/delete', 'POST', body)).status).toBe(400);
        expect(order).toEqual([]);
    });

    it('needs a login, and has a limit for each person', async () => {
        expect((await call('/account/delete', 'POST', { confirm: 'DELETE' }, '')).status).toBe(403);
        const all: number[] = [];
        for (let i = 0; i < 11; i++) all.push((await call('/account/delete', 'POST', {})).status);
        expect(all).toEqual([...Array(10).fill(400), 429]);
        expect((await call('/account/delete', 'POST', {}, 'somebody-else')).status).toBe(400);
    });
});

it('lets a deleted account do nothing but finish the deletion', async () => {
    tombstone = true;
    expect((await call('/rooms')).status).toBe(410);
    expect((await call('/interviews')).status).toBe(410);
    expect((await call('/account/data')).status).toBe(410);
    expect(await call('/account')).toEqual({ status: 200, body: { started: true } });
    expect((await remove()).body.state).toBe('done');
});

it('counts only what belongs to this person', async () => {
    for (const name of ['room', 'dsaProgress', 'dsaSubmission', 'interviewQuestion', 'roomMessage', 'interview', 'callRecording'] as const) db[name].count.mockResolvedValue(3);
    for (const name of ['team', 'teamMember', 'candidate'] as const) db[name].count.mockResolvedValue(3);
    const { body } = await call('/account');
    expect(body).toMatchObject({ started: false, counts: { boards: 3, planned: 3, candidateIn: 3, recordings: 3 } });
    expect(Object.keys(body.counts)).toHaveLength(13);
    for (const name of ['room', 'dsaProgress', 'interview', 'callRecording', 'team', 'candidate'] as const) for (const [query] of db[name].count.mock.calls) expect(JSON.stringify(query)).toContain(`"${me}"`);
});

it.each([
    ['Call with Asha Rao', 'Call with the candidate'],
    ['ASHA RAO / asha@x.test', 'the candidate / the candidate'],
    ['Asha Raoul, natasha@x.test.org', 'Asha Raoul, natasha@x.test.org'],
    ['jo.asha@x.test, asha@x.test.au, x-asha@x.test', 'jo.asha@x.test, asha@x.test.au, x-asha@x.test'],
    ['Mail (asha@x.test) or asha@x.test.', 'Mail (the candidate) or the candidate.'],
    [null, null]
])('takes the person out of %j', (text, result) => {
    expect(without(text, { emails: ['asha@x.test'], names: ['Asha Rao'] })).toBe(result);
});

it('takes parts of the name out of the page about someone, and gives the same when it is done twice', () => {
    const person = { emails: ['asha@x.test'], names: ['Asha Rao'], words: ['Asha', 'Rao'] };
    const page = { name: 'asha will', email: null, notes: 'Asha Rao: ASHA RAO. Asha will do it, Will said. The candidate and the Raoul team like Rao.' };
    const once = withoutPerson(page, person);
    expect(once).toBe('the candidate: the candidate. the candidate do it, the candidate said. The candidate and the Raoul team like the candidate.');
    expect(withoutPerson({ name: 'Deleted candidate', email: null, notes: once }, person)).toBe(once);
    // One letter, and words that we write ourselves, are not names
    expect(withoutPerson({ name: 'A Candidate', email: null, notes: 'A Candidate, the A team' }, { emails: [], names: [] })).toBe('the candidate, the A team');
    expect(withoutPerson({ name: 'C++ (Dan)', email: null, notes: 'Knows C++ and Dan' }, { emails: [], names: [] })).toBe('Knows C++ and the candidate');
});

it('leaves a text alone when nothing is known about the person', () => {
    expect(without('Asha Rao', { emails: [], names: [] })).toBe('Asha Rao');
});

describe('the copy of the data', () => {
    beforeEach(() => { for (const t of Object.values(db)) if ('findMany' in t) t.findMany.mockResolvedValue([]); db.$queryRaw.mockResolvedValue([]); });

    it('asks only for what is theirs, and leaves out what others wrote', async () => {
        const { status, body } = await call('/account/data');
        expect([status, body.next]).toEqual([200, 'rooms:0']);
        const candidate = db.interview.findMany.mock.calls[0]![0];
        expect(candidate.select.reviews.where).toEqual({ shared: true });
        expect(candidate.select.reviews.select).not.toHaveProperty('authorId');
        expect(candidate.select).not.toHaveProperty('notes');
        expect(candidate.select).not.toHaveProperty('setup');
        expect(db.interviewNote.findMany.mock.calls[0]![0].where.authorId).toBe(me);
        // The address in our own table can be made up, so it is the confirmed one of the login
        expect(db.user.findUnique.mock.calls.at(-1)![0].select).toEqual({ name: true });
        expect(body.data.profile[0]).toMatchObject({ email: 'asha@x.test', otherEmails: [] });
    });

    it('makes no copy without the real address', async () => {
        steps.getUser.mockRejectedValue(new Error('offline'));
        expect((await call('/account/data')).status).toBe(502);
    });

    it('names a room of someone else only while they are in it', async () => {
        const row = (id: number, roomId: number) => ({ id, roomId, message: 'hi', createdAt: new Date() });
        db.roomMessage.findMany.mockResolvedValue([row(1, 9), row(2, 10)]);
        db.room.findMany.mockResolvedValue([{ id: 9, slug: 'x', title: null, interview: { title: 'Round one' } }]);
        const { body } = await call('/account/data?from=messages:0');
        expect(body.data.messages.map((m: any) => m.roomName)).toEqual(['Round one', undefined]);
        expect(db.room.findMany.mock.calls[0]![0].where).toEqual({ id: { in: [9, 10] }, OR: [{ adminId: me }, { members: { some: { userId: me } } }] });
    });

    it('goes through rooms, messages and drawings, and ends', async () => {
        const seen: string[] = [];
        for (let next: string | null = 'rooms:0'; next;) {
            seen.push(next);
            const { status, body } = await call(`/account/data?from=${next}`);
            expect(status).toBe(200);
            next = body.next;
            if (!next) expect(next).toBeNull();
        }
        expect(seen).toEqual(['rooms:0', 'messages:0', 'drawings:0']);
        const [, filter] = db.$queryRaw.mock.calls.at(-1)!;
        expect([filter.sql, filter.values]).toEqual(['c."userId" = ? AND r."adminId" <> ?', [me, me]]);
    });

    it('sends a very large board in several parts, with every shape', async () => {
        const chats = [1, 2, 3, 4].map(id => ({ id, roomId: 4, message: JSON.stringify({ shape: { id, data: 'x'.repeat(id === 2 ? 27_000_000 : 5_000_000) } }) }));
        db.room.findMany.mockImplementation(async ({ where }: any) => [{ id: 4 }, { id: 6 }].filter(r => r.id > where.id.gt));
        db.room.count.mockResolvedValue(1);
        db.room.findUnique.mockImplementation(async ({ where }: any) => ({ id: where.id, slug: 'b', title: 'Big', createdAt: new Date(), visibility: 'LINK', track: null, problemId: null, document: '', codeDocument: null, interview: null }));
        db.$queryRaw.mockImplementation(async (_: unknown, filter: { values: unknown[] }, after: number) =>
            chats.filter(c => c.roomId === filter.values[0] && c.id > after).map(c => ({ id: c.id, chars: c.message.length })));
        db.chat.findMany.mockImplementation(async ({ where }: any) => chats.filter(c => where.id.in.includes(c.id)));
        const ids: number[] = [], starts: string[] = [];
        for (let next = 'rooms:0'; !next.startsWith('messages');) {
            starts.push(next);
            const { body } = await call(`/account/data?from=${next}`);
            expect(body.owner).toBe(me);
            for (const part of [...body.data.rooms ?? [], ...body.data.moreShapes ?? []]) ids.push(...part.shapes.map((s: any) => s.id));
            next = body.next;
        }
        expect(ids).toEqual([1, 2, 3, 4]);
        expect(starts[0]).toBe('rooms:0');
        expect(starts[1]).toMatch(/^shapes:4:/);
        expect(starts).toContain('rooms:4');
    });

    describe('with a second database for reading', () => {
        const shape = (roomId: number, id: string) => ({ roomId, message: JSON.stringify({ shape: { id } }) });
        /** It has drawings and nothing else, so any other question to it fails. */
        const copy = { $queryRaw: vi.fn(), chat: { findMany: vi.fn() } };
        beforeEach(() => {
            fromCopy.mockImplementation(async read => read(copy));
            copy.$queryRaw.mockResolvedValue([{ id: 1, chars: 9 }]);
            copy.chat.findMany.mockResolvedValue([shape(5, 'from-copy')]);
            db.room.findMany.mockImplementation(async ({ where }: any) => (where.adminId ? [{ id: 5 }] : [{ id: 9, slug: 'x', title: 'Shared', interview: null }]));
            db.room.findUnique.mockResolvedValue({ id: 5, slug: 'b', title: 'Mine', createdAt: new Date(), visibility: 'LINK', track: null, problemId: null, document: '', codeDocument: null, interview: null });
        });

        it('takes the drawings from there, and whose rooms they are from the main one', async () => {
            const { body } = await call('/account/data?from=rooms:0');
            expect(body.data.rooms[0]).toMatchObject({ name: 'Mine', shapes: [{ id: 'from-copy' }] });
            expect([db.chat.findMany.mock.calls, db.$queryRaw.mock.calls]).toEqual([[], []]);
            // The copy is asked if it has everything until now. So the rooms have to be known before that.
            expect(db.room.findMany.mock.invocationCallOrder[0]).toBeLessThan(fromCopy.mock.invocationCallOrder[0]!);
        });

        it('takes the names of rooms of others from the main one, where they may have been removed', async () => {
            copy.chat.findMany.mockResolvedValue([shape(9, 'a'), shape(10, 'b')]);
            const { body } = await call('/account/data?from=drawings:0');
            expect(body.data.drawingsOnOtherBoards.map((d: any) => [d.shape.id, d.roomName])).toEqual([['a', 'Shared'], ['b', undefined]]);
        });

        it('does not ask it for a board that is not theirs any more, or for an account that is deleted', async () => {
            db.room.count.mockResolvedValue(0);
            await call('/account/data?from=shapes:5:0');
            tombstone = true;
            await call('/account/data?from=rooms:0');
            expect(fromCopy).not.toHaveBeenCalled();
        });
    });

    it('gives an address for a stored picture, also from a board they cannot open any more', async () => {
        const keys = { R2_ENDPOINT: 'https://store.test', R2_BUCKET: 'pics', R2_ACCESS_KEY_ID: 'a', R2_SECRET_ACCESS_KEY: 'b' };
        const picture = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
        db.$queryRaw.mockResolvedValue([{ id: 1, chars: 9 }]);
        db.chat.findMany.mockResolvedValue([{ roomId: 9, message: JSON.stringify({ shape: { id: 'p', type: 'image', picture } }) }]);
        for (const [key, value] of Object.entries(keys)) vi.stubEnv(key, value);
        try {
            const [drawing] = (await call('/account/data?from=drawings:0')).body.data.drawingsOnOtherBoards;
            expect(drawing).toMatchObject({ room: 9, shape: { picture, pictureUrl: expect.stringContaining(`https://store.test/pics/rooms/9/${picture}?`) } });
        } finally {
            vi.unstubAllEnvs();
        }
        expect((await call('/account/data?from=drawings:0')).body.data.drawingsOnOtherBoards[0].shape).toEqual({ id: 'p', type: 'image', picture });
    });

    it('does not continue the board of somebody else', async () => {
        db.room.count.mockResolvedValue(0);
        expect((await call('/account/data?from=shapes:7:0')).body).toEqual({ owner: me, data: {}, next: 'rooms:7' });
        expect(db.room.count).toHaveBeenCalledWith({ where: { id: 7, adminId: me } });
    });

    it.each(['users:0', 'rooms:', 'rooms:-1', 'rooms:1;'])('refuses the start %s', async from => {
        expect((await call(`/account/data?from=${from}`)).status).toBe(400);
    });
});
