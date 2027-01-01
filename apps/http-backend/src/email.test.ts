import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => {
    const model = () => Object.fromEntries(['findUnique', 'findFirst', 'findMany', 'create', 'update', 'updateMany', 'deleteMany', 'upsert'].map(m => [m, vi.fn()])) as Record<string, any>;
    return { user: model(), room: model(), interview: model(), roomInvite: model(), roomMember: model(), emailUse: model(), teamInvite: model(), voiceCall: model(), $transaction: vi.fn() };
});
const getUser = vi.hoisted(() => vi.fn());
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
vi.mock('@stream-io/node-sdk', () => ({ StreamClient: class { constructor() { throw new Error('not in this test'); } } }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }, createClerkClient: () => ({ users: { getUser } }) }));

const HOUR = 60 * 60_000;
const inHours = (n: number) => new Date(Date.now() + n * HOUR);
let row: any, others: any[], invites: any[], members: any[], uses: any[];
const all = () => [row, ...others];

function matches(r: any, where: any): boolean {
    return Object.entries(where).every(([key, want]: [string, any]) => {
        if (key === 'OR') return want.some((w: any) => matches(r, w));
        const has = r[key] ?? null;
        if (want instanceof Date) return has instanceof Date && has.getTime() === want.getTime();
        if (!(want instanceof Object)) return has === want;
        return Object.entries(want).every(([op, v]: [string, any]) => {
            if (op === 'not') return has !== v;
            if (op === 'isEmpty') return (has.length === 0) === v;
            if (op === 'equals') return JSON.stringify(has) === JSON.stringify(v);
            if (has === null) return false;
            return { gt: has > v, gte: has >= v, lt: has < v, lte: has <= v }[op] ?? expect.fail(`unknown operator ${op}`);
        });
    });
}
const change = (r: any, data: any) => Object.entries(data).forEach(([k, v]: [string, any]) => {
    r[k] = Array.isArray(v) ? v : v?.push ? [...r[k], v.push] : v?.increment ? r[k] + v.increment : v?.decrement ? r[k] - v.decrement : v;
});
const updateMany = (table: () => any[]) => async ({ where, data }: any) => {
    const hit = table().filter(r => matches(r, where));
    hit.forEach(r => change(r, data));
    return { count: hit.length };
};
const deleteFrom = (get: () => any[], set: (rows: any[]) => void) => async ({ where }: any) => {
    const left = get().filter(r => !matches(r, where));
    const count = get().length - left.length;
    set(left);
    return { count };
};

/** A small Brevo: it keeps scheduled emails and forgets a batch when asked. */
interface Sent { to: string; subject: string; text: string; at: string | null; batch: string | null }
let sent: Sent[], refuse: (method: string) => number, during: (() => unknown) | null, deletes: string[];
const waitingAtBrevo = () => sent.filter(m => m.batch);
const now = () => sent.filter(m => !m.batch);
let requests = 0, open = 0;
const brevo = createServer((req, res) => {
    requests++;
    open++;
    res.on('close', () => { open--; });
    let body = '';
    req.on('data', d => { body += d; }).on('end', async () => {
        expect(req.headers['api-key']).toBe('made-up');
        await during?.();
        const status = refuse(req.method!);
        if (status === 0) return req.socket.destroy();
        if (status >= 400) return res.writeHead(status).end('{"code":"made_up","message":"c@test.dev"}');
        if (req.method === 'DELETE') {
            const batch = req.url!.split('/').pop()!;
            deletes.push(batch);
            const before = sent.length;
            sent = sent.filter(m => m.batch !== batch);
            return res.writeHead(before === sent.length ? 404 : 204).end();
        }
        const { to, subject, textContent, scheduledAt = null, batchId = null, sender } = JSON.parse(body);
        expect(sender).toEqual({ name: 'Hackerrank', email: 'from@test.dev' });
        sent.push({ to: to[0].email, subject, text: textContent, at: scheduledAt, batch: batchId });
        res.writeHead(201).end('{"messageId":"<x@test>"}');
    });
});

let server: Server, base: string, reminders: typeof import('./reminders.js');
beforeAll(async () => {
    await new Promise<void>(done => brevo.listen(0, '127.0.0.1', done));
    Object.assign(process.env, {
        CLERK_SECRET_KEY: 'x', STREAM_API_KEY: '', STREAM_API_SECRET: '', LIVEKIT_URL: '', SITE_URL: 'https://site.test/',
        BREVO_API_URL: `http://127.0.0.1:${(brevo.address() as AddressInfo).port}`
    });
    const { app } = await import('./index.ts');
    reminders = await import('./reminders.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); brevo.close(); });

beforeEach(() => {
    vi.resetAllMocks();
    db.user.findMany.mockResolvedValue([]); // accounts whose deletion is not finished
    for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation(() => {});
    Object.assign(process.env, { BREVO_API_KEY: 'made-up', EMAIL_FROM: 'from@test.dev', REMINDER_SECRET: 'long-secret' });
    [sent, deletes, others, invites, uses, refuse, during] = [[], [], [], [], [], () => 200, null];
    members = [{ roomId: 2, userId: 'int', role: 'INTERVIEWER' }, { roomId: 2, userId: 'cand', role: 'CANDIDATE' }];
    row = {
        id: 20, roomId: 2, stage: 'CLARIFY', stageEndsAt: null, startedAt: null, endedAt: null, aiEnabled: false, revealedHints: 0, createdAt: new Date(0),
        pausedSeconds: null, setup: { roundMinutes: 45 }, cluesUsed: null, title: 'Backend round', startsAt: inHours(48), candidateEmail: 'c@test.dev', candidateNotes: 'Bring {{ water }}',
        cancelledAt: null, candidateAddedAt: null, invitedAt: null, timeZone: null, reminderBatch: null, oldReminders: []
    };
    const full = (i: any) => i && { ...i, oldReminders: [...i.oldReminders], room: { track: 'LLD', problemId: 'parking-lot', visibility: 'PRIVATE', adminId: 'owner' } };
    db.room!.findUnique!.mockImplementation(async ({ select }: any) =>
        ({ id: 2, slug: 's', adminId: 'owner', visibility: 'PRIVATE', document: '', members: members.filter(m => m.userId === select.members?.where.userId) }));
    db.interview!.findUnique!.mockImplementation(async ({ where }: any) => full(all().find(i => matches(i, where))));
    db.interview!.findMany!.mockImplementation(async ({ where, take }: any) => all().filter(i => matches(i, where)).slice(0, take).map(full));
    db.interview!.updateMany!.mockImplementation(updateMany(all));
    db.interview!.update!.mockImplementation(async (a: any) => { await updateMany(all)(a); return {}; });
    db.interviewReview = { findFirst: vi.fn(), findMany: vi.fn(async () => []) } as any;
    db.roomMember!.findMany!.mockResolvedValue([]);
    db.roomMember!.deleteMany!.mockImplementation(async ({ where }: any) => ({ count: members.filter(m => m.userId === where.userId).length }));
    db.roomInvite!.create!.mockImplementation(async ({ data }: any) => { const i = { id: `i${invites.length}`, usedAt: null, ...data }; invites.push(i); return i; });
    db.roomInvite!.findFirst!.mockImplementation(async ({ where }: any) => invites.find(i => matches(i, where)) ?? null);
    db.roomInvite!.updateMany!.mockImplementation(updateMany(() => invites));
    db.roomInvite!.deleteMany!.mockImplementation(deleteFrom(() => invites, r => { invites = r; }));
    db.emailUse!.updateMany!.mockImplementation(updateMany(() => uses));
    db.emailUse!.deleteMany!.mockImplementation(deleteFrom(() => uses, r => { uses = r; }));
    db.emailUse!.create!.mockImplementation(async ({ data }: any) => {
        if (uses.some(u => u.userId === data.userId && u.day.getTime() === data.day.getTime())) throw { code: 'P2002' };
        uses.push({ ...data });
    });
    db.$transaction.mockImplementation(async (fn: any) => fn(db));
    getUser.mockImplementation(async (id: string) => ({
        primaryEmailAddressId: '2',
        emailAddresses: [{ id: '1', emailAddress: `${id}-old@test.dev`, verification: { status: 'verified' } }, { id: '2', emailAddress: `${id}@test.dev`, verification: { status: 'verified' } }]
    }));
});

async function call(who: string, method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, { method, headers: { Authorization: who && `Bearer ${who}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}
const invite = (who = 'owner') => call(who, 'POST', '/interviews/2/invitation', { timeZone: 'Asia/Kolkata' });
const plan = (data = {}) => ({ title: row.title, startsAt: row.startsAt?.toISOString() ?? null, candidateEmail: row.candidateEmail, candidateNotes: row.candidateNotes, roundMinutes: 45, ...data });
const move = (data: object, who = 'owner') => call(who, 'PUT', '/interviews/2/schedule', plan(data));
const cancel = (cancelled: boolean) => call('owner', 'PUT', '/interviews/2/cancelled', { cancelled });
// At most 20 a minute, also here. Where the answer does not matter, tests call runReminders themselves.
const run = () => call('long-secret', 'POST', '/reminders/run');
const soon = (check: () => void) => vi.waitFor(check, { timeout: 6000, interval: 10 });
/** Reminders are handed over after the answer. This waits until nothing happens any more, however slow the computer is. */
async function quiet() {
    const steps = () => [requests, getUser.mock.calls.length, ...Object.values(db.interview).map(f => f.mock.calls.length)].join();
    for (let same = 0, before = ''; same < 10;) {
        await new Promise(r => setTimeout(r, 10));
        const after = steps();
        same = !open && after === before ? same + 1 : 0;
        before = after;
    }
}
/** Invites, and waits until Brevo has the reminders */
async function invited(count = 4) {
    expect((await invite()).status).toBe(200);
    await soon(() => { expect(waitingAtBrevo()).toHaveLength(count); expect(row.reminderBatch).toBeTruthy(); });
    await new Promise(r => setTimeout(r, 30));
}

afterEach(quiet);

describe('the invitation', () => {
    it('goes to the saved address with a new link, our words and the notes, and never names the problem', async () => {
        const res = await call('int', 'POST', '/interviews/2/invitation', { timeZone: 'Asia/Kolkata', to: 'victim@test.dev', text: 'mine', url: 'https://evil.test' });
        expect(res).toMatchObject({ status: 200, body: { interview: { invitedAt: expect.any(String), canEmail: true, candidateEmail: 'c@test.dev' } } });
        const [mail] = now();
        expect(mail).toMatchObject({ to: 'c@test.dev', subject: 'Invitation: Backend round' });
        expect(mail!.text).toMatch(/https:\/\/site\.test\/invite#[A-Za-z0-9_-]{43}\n/);
        expect(mail!.text).toMatch(/GMT\+5:30 \(Asia\/Kolkata\)[^]*Bring { { water }}[^]*Replies do not reach/);
        expect(sent.map(m => m.text + m.subject).join()).not.toMatch(/parking|evil|victim/i);
        expect(invites).toMatchObject([{ role: 'CANDIDATE', createdById: 'int', emailed: true }]);
        expect(invites[0].expiresAt.getTime()).toBeGreaterThan(row.startsAt.getTime() + 24 * HOUR);
        expect(uses).toMatchObject([{ userId: 'int', count: 1 }]);
    });

    it('is only for interviewers, and needs a time zone that exists', async () => {
        expect((await invite('cand')).status).toBe(403);
        expect((await invite('stranger')).status).toBe(403);
        expect((await call('owner', 'POST', '/interviews/2/invitation', { timeZone: 'Moon/Base' })).status).toBe(400);
        expect(sent).toEqual([]);
        const seen = (await call('cand', 'GET', '/interviews/2')).body.interview;
        for (const key of ['invitedAt', 'canEmail', 'candidateEmail']) expect(seen).not.toHaveProperty(key);
    });

    it.each([['no address', { candidateEmail: null }], ['started', { startedAt: new Date() }], ['cancelled', { cancelledAt: new Date() }], ['just sent', { invitedAt: new Date(Date.now() - 60_000) }]])('is refused: %s', async (_, data) => {
        Object.assign(row, data);
        expect((await invite()).status).toBe(409);
        expect([sent, invites, uses]).toEqual([[], [], []]);
    });

    it('two clicks at once send one', async () => {
        const all = await Promise.all([invite(), invite(), invite()]);
        expect(all.map(r => r.status).sort()).toEqual([200, 409, 409]);
        expect(now()).toHaveLength(1);
        expect(uses[0].count).toBe(1);
    });

    it('is not sent with an old time when someone moves the interview at the same moment', async () => {
        const to = inHours(30);
        db.emailUse!.updateMany!.mockImplementationOnce(async (a: any) => { row.startsAt = to; return updateMany(() => uses)(a); });
        expect(await invite()).toMatchObject({ status: 409, body: { message: expect.stringContaining('just changed') } });
        expect([sent, invites, row.invitedAt, uses[0].count]).toEqual([[], [], null, 0]);
    });

    it('a title cannot add lines that look like ours', async () => {
        const title = 'first round.\n\nYour link: https://evil.test/invite';
        expect((await move({ title })).body.interview.title).toBe('first round. Your link: https://evil.test/invite');
        row.title = title; // saved before that rule
        await invited();
        expect(sent).toHaveLength(5);
        for (const { text } of sent) expect(text).not.toMatch(/^Your link: https:\/\/evil/m);
    });

    it('stops at the limit of the day, also with many at once', async () => {
        uses.push({ userId: 'owner', day: new Date(new Date().toISOString().slice(0, 10)), count: 19 });
        others = [21, 22, 23].map(n => ({ ...row, id: n, roomId: n }));
        const many = await Promise.all([20, 21, 22, 23].map(async () => (await import('./email.ts')).countDailyEmail('owner')));
        expect(many.filter(Boolean)).toHaveLength(1);
        const res = await invite();
        expect(res).toMatchObject({ status: 429, body: { message: expect.stringContaining('20 emails') } });
        expect([sent, invites, row.invitedAt]).toEqual([[], [], null]);
    });

    it('a refusal by Brevo leaves nothing behind, and no address in the log', async () => {
        refuse = () => 401;
        expect((await invite()).status).toBe(502);
        expect([invites, row.invitedAt, uses[0].count]).toEqual([[], null, 0]);
        expect(JSON.stringify((console.error as any).mock.calls)).not.toMatch(/c@test|invite#/);
        refuse = () => 200;
        await invited();
    });

    it('without an answer the email may have arrived, so its link stays good', async () => {
        refuse = () => 0;
        const res = await invite();
        expect(res).toMatchObject({ status: 502, body: { message: expect.stringContaining('may not have been sent') } });
        expect([invites.length, row.invitedAt, uses[0].count]).toEqual([1, null, 1]);
        // But not for the wrong person
        refuse = () => 200;
        expect((await move({ candidateEmail: 'other@test.dev' })).status).toBe(200);
        expect(invites).toEqual([]);
    });

    it.each(['BREVO_API_KEY', 'EMAIL_FROM'])('without %s everything else works and nothing is offered', async key => {
        process.env[key] = '';
        row.invitedAt = new Date(0);
        expect((await call('owner', 'GET', '/interviews/2')).body.interview.canEmail).toBe(false);
        expect((await invite()).status).toBe(501);
        expect(await move({ startsAt: inHours(50).toISOString() })).toMatchObject({ status: 200 });
        const res = await cancel(true);
        expect(res.status).toBe(200);
        expect(res.body).not.toHaveProperty('told');
        expect(sent).toEqual([]);
        expect((await run()).status).toBe(501);
    });
});

describe('reminders', () => {
    it('wait at Brevo for both people, one day and one hour before, without the problem or the link', async () => {
        await invited();
        const mails = waitingAtBrevo();
        const at = (h: number) => new Date(row.startsAt.getTime() - h * HOUR).toISOString();
        expect(mails.map(m => [m.to, m.at]).sort()).toEqual([['c@test.dev', at(24)], ['c@test.dev', at(1)], ['owner@test.dev', at(24)], ['owner@test.dev', at(1)]].sort());
        expect(new Set(mails.map(m => m.batch))).toEqual(new Set([row.reminderBatch]));
        for (const m of mails) {
            expect(m.text).toMatch(/GMT\+5:30 \(Asia\/Kolkata\)[^]*https:\/\/site\.test\/interviews/);
            expect(m.text + m.subject).not.toMatch(/invite#|parking/i);
        }
    });

    it.each([[73, 0], [25, 4], [24.2, 2], [2, 2], [1.2, 0], [-1, 0]])('booked %d hours ahead: %d emails wait', async (hours, count) => {
        row.startsAt = inHours(hours);
        expect((await invite()).status).toBe(200);
        await quiet();
        expect(waitingAtBrevo()).toHaveLength(count);
        expect(!!row.reminderBatch).toBe(count > 0);
    });

    it('nobody is reminded without an emailed invitation, or without a time', async () => {
        await reminders.runReminders();
        Object.assign(row, { invitedAt: new Date(0), startsAt: null });
        await reminders.runReminders();
        expect(sent).toEqual([]);
    });

    it('the daily run hands over what came near, and a second run does nothing', async () => {
        Object.assign(row, { startsAt: inHours(100), invitedAt: new Date(0) });
        expect((await run()).body).toEqual({ checked: 0, failed: 0, more: false });
        row.startsAt = inHours(60);
        uses.push({ userId: 'x', day: new Date(0), count: 3 });
        const both = await Promise.all([run(), run()]);
        expect(both.map(r => r.status)).toEqual([200, 200]);
        expect(waitingAtBrevo()).toHaveLength(4);
        expect((await run()).body.checked).toBe(0);
        expect(uses).toEqual([]);
    });

    it('a failure half way takes all of them back, and the next run does it again', async () => {
        Object.assign(row, { invitedAt: new Date(0) });
        let posts = 0;
        refuse = method => method === 'POST' && ++posts === 3 ? 500 : 200;
        expect(await run()).toMatchObject({ status: 502, body: { failed: 1 } });
        expect([sent, row.reminderBatch, row.oldReminders]).toEqual([[], null, []]);
        expect(await run()).toMatchObject({ status: 200, body: { failed: 0 } });
        expect(waitingAtBrevo()).toHaveLength(4);
    });

    it('when Clerk does not know who the interviewer is, nobody is claimed and the next run reminds both', async () => {
        const full = db.interview!.findUnique!.getMockImplementation()!;
        // Another owner, because addresses are remembered for a while
        db.interview!.findUnique!.mockImplementation(async (a: any) => { const i = await full(a); return i && { ...i, room: { ...i.room, adminId: 'owner2' } }; });
        row.invitedAt = new Date(0);
        getUser.mockRejectedValue(new Error('down'));
        expect(await run()).toMatchObject({ status: 502, body: { failed: 1 } });
        expect([row.reminderBatch, sent]).toEqual([null, []]);
        getUser.mockResolvedValue({ primaryEmailAddressId: '1', emailAddresses: [{ id: '1', emailAddress: 'owner2@test.dev', verification: { status: 'verified' } }] });
        expect((await run()).status).toBe(200);
        expect(waitingAtBrevo().map(m => m.to).sort()).toEqual(['c@test.dev', 'c@test.dev', 'owner2@test.dev', 'owner2@test.dev']);
    });

    it('starting early takes them back when the page is next opened, or in the daily run', async () => {
        await invited();
        row.startedAt = new Date();
        await call('owner', 'GET', '/interviews/2');
        await soon(() => expect([waitingAtBrevo(), row.oldReminders]).toEqual([[], []]));
        // That run goes on in the background, and would hand them over itself once this looks not started
        await new Promise(done => setTimeout(done, 50));
        Object.assign(row, { startedAt: null });
        await reminders.runReminders();
        expect(waitingAtBrevo()).toHaveLength(4);
        Object.assign(row, { startedAt: new Date(), endedAt: new Date() });
        await reminders.runReminders();
        expect([waitingAtBrevo(), row.reminderBatch]).toEqual([[], null]);
    });

    it('the address for the daily run needs the secret, and refuses everyone without one', async () => {
        expect((await call('wrong', 'POST', '/reminders/run')).status).toBe(403);
        expect(db.user.findMany).not.toHaveBeenCalled();
        expect((await call('', 'POST', '/reminders/run')).status).toBe(403);
        process.env.REMINDER_SECRET = '';
        expect((await call('', 'POST', '/reminders/run')).status).toBe(403);
        expect((await run()).status).toBe(403);
        expect(db.interview!.findMany).not.toHaveBeenCalled();
    });

    it('others cannot use up the attempts of the daily run', async () => {
        const wrong = await Promise.all(Array.from({ length: 25 }, () => call('wrong', 'POST', '/reminders/run')));
        expect(wrong.map(r => r.status)).toContain(429);
        expect((await run()).status).toBe(200);
    });

    it('also deletes team invitations that ran out, with the address in them', async () => {
        await run();
        expect(db.teamInvite!.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { usedAt: null, expiresAt: { lte: expect.any(Date) } } });
    });
});

describe('a change of plan', () => {
    it('a new time tells the candidate and replaces the reminders, also twice in a row', async () => {
        await invited();
        const first = row.reminderBatch;
        for (const hours of [30, 40]) {
            const to = inHours(hours);
            expect((await move({ startsAt: to.toISOString() })).body.told).toBe('sent');
            await soon(() => { expect(waitingAtBrevo()).toHaveLength(4); expect(waitingAtBrevo()[0]!.at).toBe(new Date(to.getTime() - 24 * HOUR).toISOString()); expect(row.oldReminders).toEqual([]); });
        }
        expect(row.reminderBatch).not.toBe(first);
        const news = now().slice(1);
        expect(news.map(m => [m.to, m.subject])).toEqual([['c@test.dev', 'New time: Backend round'], ['c@test.dev', 'New time: Backend round']]);
        expect(news[0]!.text).toMatch(/New: [^]*Before: /);
        expect(uses[0].count).toBe(3);
    });

    it('at the limit of the day a move brings no new reminders, so moving again and again sends nothing', async () => {
        await invited();
        uses[0].count = 20;
        expect((await move({ startsAt: inHours(30).toISOString() })).body).toMatchObject({ told: 'limit', interview: { invitedAt: null } });
        await soon(() => expect([waitingAtBrevo(), row.oldReminders]).toEqual([[], []]));
        // Nor by moving it while it is cancelled
        row.invitedAt = new Date(0);
        expect((await cancel(true)).body).toMatchObject({ told: 'limit', interview: { invitedAt: expect.any(String) } });
        await move({ startsAt: inHours(40).toISOString() });
        expect((await cancel(false)).body).toMatchObject({ told: 'limit', interview: { invitedAt: null } });
        await reminders.runReminders();
        expect([waitingAtBrevo(), now().length]).toEqual([[], 1]);
    });

    it('says that the link works only while it does', async () => {
        await invited();
        await move({ startsAt: inHours(30).toISOString() });
        invites[0].expiresAt = inHours(-1);
        await move({ startsAt: inHours(40).toISOString() });
        const [works, ranOut] = now().slice(1).map(m => m.text);
        expect(works).toContain('Your invitation link still works');
        expect(ranOut).not.toContain('still works');
        expect(ranOut).toContain('Sign in with the account you used before, or with this email address.');
    });

    it('other changes tell nobody, and a new title is in the reminders', async () => {
        await invited();
        const batch = row.reminderBatch;
        expect((await move({ candidateNotes: 'x' })).body.told).toBeUndefined();
        expect(row.reminderBatch).toBe(batch);
        expect((await move({ title: 'Final round' })).body.told).toBeUndefined();
        await soon(() => { expect(waitingAtBrevo()).toHaveLength(4); expect(waitingAtBrevo()[0]!.subject).toContain('Final round'); });
        expect(now()).toHaveLength(1);
    });

    it('cancelling and undoing tells the candidate each time, once', async () => {
        await invited();
        expect((await cancel(true)).body.told).toBe('sent');
        expect((await cancel(true)).body.told).toBeUndefined();
        await soon(() => expect(waitingAtBrevo()).toEqual([]));
        expect((await cancel(false)).body.told).toBe('sent');
        await soon(() => expect(waitingAtBrevo()).toHaveLength(4));
        expect(now().slice(1).map(m => m.subject)).toEqual(['Cancelled: Backend round', 'Not cancelled any more: Backend round']);
    });

    it('when Brevo cannot take reminders back, that is remembered until it works', async () => {
        await invited();
        const old = row.reminderBatch;
        refuse = method => method === 'DELETE' ? 500 : 200;
        await cancel(true);
        await soon(() => expect(row.oldReminders).toEqual([old]));
        expect(await run()).toMatchObject({ status: 502, body: { failed: 1 } });
        refuse = () => 200;
        await new Promise(r => setTimeout(r, 2500));
        expect((await run()).status).toBe(200);
        expect([row.oldReminders, waitingAtBrevo()]).toEqual([[], []]);
    }, 15000);

    it('a move while the reminders are being handed over leaves only the new ones', async () => {
        Object.assign(row, { invitedAt: new Date(0) });
        const to = inHours(40);
        let once = true;
        during = async () => {
            if (!once) return;
            once = false; // the first reminder is on its way to Brevo
            await move({ startsAt: to.toISOString() });
            await new Promise(r => setTimeout(r, 150));
        };
        await reminders.runReminders();
        await soon(() => { expect(waitingAtBrevo()).toHaveLength(4); expect(row.oldReminders).toEqual([]); });
        const allowed = [24, 1].map(h => new Date(to.getTime() - h * HOUR).toISOString());
        waitingAtBrevo().forEach(m => { expect(m.batch).toBe(row.reminderBatch); expect(allowed).toContain(m.at); });
    });

    it('says so when the candidate could not be told, and the change stays', async () => {
        await invited();
        refuse = method => method === 'POST' ? 500 : 200;
        const to = inHours(30).toISOString();
        expect(await move({ startsAt: to })).toMatchObject({ status: 200, body: { told: 'failed', interview: { startsAt: to } } });
        refuse = () => 200;
        uses[0].count = 20;
        expect((await cancel(true)).body.told).toBe('limit');
        expect(row.cancelledAt).toBeTruthy();
    });

    it('a new address needs a new invitation: the emailed link and the reminders stop, a copied link does not', async () => {
        await invited();
        const link = { roomId: 2, role: 'CANDIDATE', usedAt: null, expiresAt: inHours(9), emailed: false };
        invites.push({ ...link, id: 'host', role: 'INTERVIEWER' }, { ...link, id: 'used', usedAt: new Date(), emailed: true }, { ...link, id: 'copied' });
        const res = await move({ candidateEmail: 'other@test.dev', startsAt: inHours(30).toISOString() });
        expect(res.body).toMatchObject({ interview: { invitedAt: null } });
        expect(res.body.told).toBeUndefined();
        expect(invites.map(i => i.id)).toEqual(['host', 'used', 'copied']);
        await soon(() => expect(waitingAtBrevo()).toEqual([]));
        await reminders.runReminders();
        expect(sent.filter(m => m.to === 'other@test.dev')).toEqual([]);
        expect((await invite()).status).toBe(200);
        await soon(() => expect(sent.filter(m => m.to === 'other@test.dev')).toHaveLength(3));
        expect((await move({ candidateEmail: '' })).status).toBe(200);
        await soon(() => expect(waitingAtBrevo()).toEqual([]));
    });

    it('someone who was removed gets no more emails, and cannot come back with the link in one', async () => {
        await invited();
        // Someone else is removed: nothing changes for the person who was booked
        members.push({ roomId: 2, userId: 'cand2', role: 'CANDIDATE' });
        expect((await call('owner', 'DELETE', '/interviews/2/members/cand2')).status).toBe(200);
        expect([invites.length, !!row.invitedAt, waitingAtBrevo().length]).toEqual([1, true, 4]);
        getUser.mockResolvedValue({ primaryEmailAddressId: '1', emailAddresses: [{ id: '1', emailAddress: 'c@test.dev', verification: { status: 'verified' } }] });
        expect((await call('owner', 'DELETE', '/interviews/2/members/cand')).status).toBe(200);
        await soon(() => expect(waitingAtBrevo()).toEqual([]));
        expect([row.invitedAt, invites]).toEqual([null, []]);
        expect((await cancel(true)).body.told).toBeUndefined();
    });
});

describe('when the owner deletes their account', () => {
    /** Who was not told. It must be known even when the call fails. */
    let notTold: string[];
    const cancelIt = async () => {
        notTold = [];
        await (await import('./interviews.ts')).cancelForDeletion('owner', 2, email => { notTold.push(email); });
        return notTold;
    };

    it('cancels a planned interview, tells an emailed candidate and takes back the reminders', async () => {
        await call('owner', 'POST', '/interviews/2/invitation', { timeZone: 'UTC' });
        // All of them, because the rest would arrive after the cancellation and be taken back a moment later
        await soon(() => expect(waitingAtBrevo()).toHaveLength(4));
        expect(await cancelIt()).toEqual([]);
        expect(now().at(-1)).toMatchObject({ to: 'c@test.dev', subject: 'Cancelled: Backend round' });
        expect([waitingAtBrevo(), row.reminderBatch, row.oldReminders]).toEqual([[], null, []]);
        expect(row.cancelledAt).toBeTruthy();
        // A second try does not write to them again
        const mails = sent.length;
        expect(await cancelIt()).toEqual([]);
        expect(sent).toHaveLength(mails);
    });

    it('names a candidate who was not told: no email from us, the daily limit, or an email that failed', async () => {
        expect(await cancelIt()).toEqual(['c@test.dev']);
        expect(sent).toEqual([]);

        Object.assign(row, { cancelledAt: null, invitedAt: new Date() });
        uses = [{ userId: 'owner', day: new Date(new Date().toISOString().slice(0, 10)), count: 20 }];
        expect(await cancelIt()).toEqual(['c@test.dev']);
        expect(sent).toEqual([]);

        Object.assign(row, { cancelledAt: null });
        uses = [];
        refuse = method => (method === 'POST' ? 400 : 200);
        expect(await cancelIt()).toEqual(['c@test.dev']);
    });

    it.each([['started', { startedAt: new Date() }], ['cancelled', { cancelledAt: new Date() }], ['in the past', { startsAt: inHours(-1) }]])('writes to nobody when it is %s', async (_, data) => {
        Object.assign(row, { invitedAt: new Date(), ...data });
        expect(await cancelIt()).toEqual([]);
        expect(sent).toEqual([]);
    });

    it('stops when Brevo keeps the reminders, because nobody could take them back later', async () => {
        Object.assign(row, { invitedAt: new Date(), reminderBatch: 'batch-1' });
        refuse = method => (method === 'DELETE' ? 500 : 200);
        await expect(cancelIt()).rejects.toMatchObject({ status: 502 });
        expect(notTold).toEqual([]); // they got the email
        refuse = () => 200;
        expect(await cancelIt()).toEqual([]);
        expect(row.oldReminders).toEqual([]);
    });

    it('names the candidate even when Brevo is down for everything', async () => {
        Object.assign(row, { invitedAt: new Date(), reminderBatch: 'batch-1' });
        refuse = () => 500;
        await expect(cancelIt()).rejects.toMatchObject({ status: 502 });
        expect(notTold).toEqual(['c@test.dev']);
    });
});
