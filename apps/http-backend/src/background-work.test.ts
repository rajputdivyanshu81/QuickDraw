/**
 * Reminders with EventBridge Scheduler, and emails through the queue, against a real PostgreSQL: whether two servers
 * send something twice is decided there. It is skipped without WORK_TEST_DATABASE_URL, a database that may be emptied.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const DATABASE = process.env.WORK_TEST_DATABASE_URL;
const getUser = vi.hoisted(() => vi.fn());
const rabbit = vi.hoisted(() => ({ putIntoQueue: vi.fn() }));
/** Set for a test where each server reads other settings. */
const mixed = vi.hoisted(() => ({ settings: null as (() => boolean) | null }));
vi.mock('./scheduler.js', async (load: () => Promise<typeof import('./scheduler.js')>) => {
    const real = await load();
    return { ...real, isSchedulerReady: () => mixed.settings ? mixed.settings() : real.isSchedulerReady() };
});
vi.mock('./rabbit.js', async load => ({ ...await load<object>(), ...rabbit }));
vi.mock('@stream-io/node-sdk', () => ({ StreamClient: class { constructor() { throw new Error('not in this test'); } } }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t, name: t, email: `${t}@test.dev` }; },
    createClerkClient: () => ({ users: { getUser, getUserList: async () => ({ data: [] }) } })
}));

const MINUTE = 60_000, HOUR = 60 * MINUTE;
interface Mail { to: string; subject: string; text: string }
/** What SES sent, what Brevo keeps, and what waits at the Scheduler. */
let sent: Mail[], atBrevo: { to: string; batch: string }[], schedules: Map<string, any>;
/** The status for the next requests to a service. 0 gives no answer. */
let status: { ses: (to: string) => number; scheduler: () => number };
const aws = createServer((req, res) => {
    let text = '';
    req.on('data', d => { text += d; }).on('end', () => {
        const body = text ? JSON.parse(text) : {}, url = req.url!;
        const refuse = (code: number, type: string) => res.writeHead(code, { 'x-amzn-errortype': type, 'content-type': 'application/json' }).end('{}');
        if (url === '/v2/email/outbound-emails') {
            const to = body.Destination.ToAddresses[0], code = status.ses(to);
            // Without an answer it was sent all the same, which is the worst case
            if (code === 200 || code === 0) sent.push({ to, subject: body.Content.Simple.Subject.Data, text: body.Content.Simple.Body.Text.Data });
            if (code === 0) return req.socket.destroy();
            return code === 200 ? res.writeHead(200).end('{"MessageId":"1"}') : refuse(code, code === 400 ? 'MessageRejected' : 'TooManyRequestsException');
        }
        if (url.startsWith('/schedules/')) {
            const name = url.split('/')[2]!;
            if (status.scheduler() !== 200) return refuse(status.scheduler(), 'ValidationException');
            if (schedules.has(name)) return refuse(409, 'ConflictException');
            schedules.set(name, body);
            return res.writeHead(200).end('{"ScheduleArn":"arn"}');
        }
        if (req.method === 'DELETE') {
            atBrevo = atBrevo.filter(m => m.batch !== url.split('/').pop());
            return res.writeHead(204).end();
        }
        if (body.batchId) atBrevo.push({ to: body.to[0].email, batch: body.batchId });
        else sent.push({ to: body.to[0].email, subject: body.subject, text: body.textContent });
        res.writeHead(201).end('{}');
    });
});

let server: Server, base: string, db: typeof import('@repo/db/client')['prismaClient'];
let reminders: typeof import('./reminders.js'), tasks: typeof import('./email-tasks.js'), roomId: number, id: number;
const onAws = { EMAIL_PROVIDER: 'ses', AWS_REGION: 'ap-south-1', REMINDER_QUEUE_ARN: 'arn:aws:sqs:ap-south-1:1:reminders', REMINDER_ROLE_ARN: 'arn:aws:iam::1:role/scheduler', REMINDER_DEAD_QUEUE_ARN: 'arn:aws:sqs:ap-south-1:1:dead' };
const onBrevo = { EMAIL_PROVIDER: '', REMINDER_QUEUE_ARN: '', REMINDER_ROLE_ARN: '' };
const withQueue = { RABBITMQ_URL: 'amqp://not-used', EMAIL_TASK_SECRET: 'x'.repeat(32) };

/** The clock only, so that everything that waits really waits. */
let nth = 0;
const goTo = (at: Date | number) => { vi.setSystemTime(at); };
const pass = (ms: number) => goTo(Date.now() + ms);

async function call(method: string, path: string, body?: unknown, who = 'owner') {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${who}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}
const row = () => db.interview.findUniqueOrThrow({ where: { id } });
const invite = () => call('POST', `/interviews/${roomId}/invitation`, { timeZone: 'Asia/Kolkata' });
async function change(data: object) {
    const { title, startsAt, candidateEmail, candidateNotes } = await row();
    return call('PUT', `/interviews/${roomId}/schedule`, { title, startsAt: startsAt?.toISOString() ?? null, candidateEmail, candidateNotes: candidateNotes ?? '', roundMinutes: 45, ...data });
}
const cancel = (cancelled: boolean) => call('PUT', `/interviews/${roomId}/cancelled`, { cancelled });
const soon = (check: () => unknown) => vi.waitFor(check, { timeout: 8000, interval: 20 });
/** What the Scheduler puts into the queue, for the plan that is now in the database. */
const messages = async () => {
    const { reminderBatch } = await row();
    return [...schedules.values()].map(s => JSON.parse(s.Target.Input)).filter(m => m.batch === reminderBatch).sort((a, b) => b.before - a.before);
};
/** Invites, and waits until the reminders of the interview are at the Scheduler. */
async function invited(count = 2) {
    expect((await invite()).status).toBe(200);
    await soon(async () => expect(await messages()).toHaveLength(count));
    sent = [];
    return messages();
}
const many = async (n: number, work: () => Promise<unknown>) => Promise.allSettled(Array.from({ length: n }, work));

describe.skipIf(!DATABASE)('background work', () => {
    beforeAll(async () => {
        await new Promise<void>(done => aws.listen(0, '127.0.0.1', done));
        const url = `http://127.0.0.1:${(aws.address() as AddressInfo).port}`;
        Object.assign(process.env, {
            DATABASE_URL: DATABASE, CLERK_SECRET_KEY: 'x', STREAM_API_KEY: '', STREAM_API_SECRET: '', LIVEKIT_URL: '', SITE_URL: 'https://site.test', EMAIL_FROM: 'from@test.dev',
            AWS_ENDPOINT_URL: url, AWS_ENDPOINT_URL_SESV2: url, AWS_ENDPOINT_URL_SCHEDULER: url, AWS_ACCESS_KEY_ID: 'made-up', AWS_SECRET_ACCESS_KEY: 'made-up', BREVO_API_URL: url
        });
        vi.useFakeTimers({ toFake: ['Date'] });
        ({ prismaClient: db } = await import('@repo/db/client'));
        const { app } = await import('./index.ts');
        reminders = await import('./reminders.ts');
        tasks = await import('./email-tasks.ts');
        await new Promise<void>(done => { server = app.listen(0, '127.0.0.1', () => done()); });
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    }, 60_000);
    afterAll(async () => { server.close(); aws.close(); await db.$disconnect(); });

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        // Limits and the emails of a login are remembered in memory, so each test begins days after the one before, never earlier
        goTo(vi.getRealSystemTime() + ++nth * 100 * HOUR);
        Object.assign(process.env, onAws, { BREVO_API_KEY: 'made-up', RABBITMQ_URL: '', EMAIL_TASK_SECRET: '' });
        for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation(() => {});
        [sent, atBrevo, schedules, status] = [[], [], new Map(), { ses: () => 200, scheduler: () => 200 }];
        rabbit.putIntoQueue.mockReset().mockResolvedValue(true);
        getUser.mockReset().mockImplementation(async (user: string) => ({ primaryEmailAddressId: '1', emailAddresses: [{ id: '1', emailAddress: `${user}@test.dev`, verification: { status: 'verified' } }] }));
        await db.$executeRawUnsafe('TRUNCATE "User", "Room", "EmailTask", "BlockedEmail", "Team" CASCADE');
        await db.user.create({ data: { id: 'owner', email: 'owner@test.dev', password: '', name: 'Owner' } });
        const room = await db.room.create({
            data: {
                slug: 's', adminId: 'owner', visibility: 'PRIVATE', track: 'LLD', problemId: 'parking-lot',
                interview: { create: { title: 'Backend round', candidateEmail: 'c@test.dev', startsAt: new Date(Date.now() + 48 * HOUR), setup: { roundMinutes: 45 } } }
            },
            select: { id: true, interview: { select: { id: true } } }
        });
        [roomId, id] = [room.id, room.interview!.id];
    });

    describe('reminders at the Scheduler', () => {
        it('one schedule for each, with nothing about the people in it', async () => {
            const [day, hour] = await invited();
            const { startsAt, reminderBatch } = await row();
            expect([day, hour]).toEqual([{ interviewId: id, batch: reminderBatch, before: 1440 }, { interviewId: id, batch: reminderBatch, before: 60 }]);
            const at = (h: number) => `at(${new Date(startsAt!.getTime() - h * HOUR).toISOString().slice(0, 19)})`;
            expect([...schedules].sort()).toMatchObject([
                [`${reminderBatch}-1440`, { ScheduleExpression: at(24), ScheduleExpressionTimezone: 'UTC', ActionAfterCompletion: 'DELETE', Target: { Arn: onAws.REMINDER_QUEUE_ARN, RoleArn: onAws.REMINDER_ROLE_ARN, DeadLetterConfig: { Arn: onAws.REMINDER_DEAD_QUEUE_ARN } } }],
                [`${reminderBatch}-60`, { ScheduleExpression: at(1) }]
            ]);
            for (const name of schedules.keys()) expect(name).toMatch(/^[0-9a-zA-Z-_.]{1,64}$/);
            expect(JSON.stringify([...schedules])).not.toMatch(/test\.dev|Backend/);
            expect(atBrevo).toEqual([]);
        });

        it('each person gets each reminder once, however often and wherever the message arrives', async () => {
            const { startsAt } = await row();
            const [day, hour] = await invited();
            goTo(startsAt!.getTime() - 24 * HOUR);
            expect(new Set((await many(12, () => reminders.sendDueReminder(day))).map(r => r.status))).toEqual(new Set(['fulfilled']));
            expect(sent.map(m => m.to).sort()).toEqual(['c@test.dev', 'owner@test.dev']);
            expect(sent[0]).toMatchObject({ subject: 'Reminder: Backend round, in one day', text: expect.stringMatching(/GMT\+5:30 \(Asia\/Kolkata\)/) });
            goTo(startsAt!.getTime() - HOUR);
            await many(12, () => reminders.sendDueReminder(hour));
            await reminders.sendDueReminder(day);
            expect(sent.map(m => m.subject.split(', ')[1])).toEqual(['in one day', 'in one day', 'in one hour', 'in one hour']);
        });

        it.each([
            ['moved', () => change({ startsAt: new Date(Date.now() + 60 * HOUR).toISOString() })],
            ['cancelled', () => cancel(true)],
            ['given to somebody else', () => change({ candidateEmail: 'other@test.dev' })],
            ['started', () => db.interview.update({ where: { id }, data: { startedAt: new Date() } })],
            ['deleted', () => db.room.delete({ where: { id: roomId } })]
        ])('an interview that was %s sends nothing old', async (_, what) => {
            const { startsAt } = await row();
            const old = await invited();
            await what();
            await new Promise(r => setTimeout(r, 100));
            sent = [];
            goTo(startsAt!.getTime() - 24 * HOUR);
            await reminders.sendDueReminder(old[0]);
            goTo(startsAt!.getTime() - HOUR);
            await reminders.sendDueReminder(old[1]);
            expect(sent).toEqual([]);
        });

        it('a moved interview reminds of the new time, and moving back does not remind twice', async () => {
            const { startsAt } = await row();
            const old = await invited();
            await change({ startsAt: new Date(startsAt!.getTime() + 9 * HOUR).toISOString() });
            await soon(async () => expect(await messages()).toHaveLength(2));
            await change({ startsAt: startsAt!.toISOString() });
            await soon(async () => expect(await messages()).toHaveLength(2));
            sent = [];
            goTo(startsAt!.getTime() - 24 * HOUR);
            await Promise.all([...old, ...await messages()].filter(m => m.before === 1440).map(reminders.sendDueReminder));
            expect(sent).toHaveLength(2);
        });

        it('an interview that is moved in the same moment is reminded of with the plan that counts, or not at all', async () => {
            const { startsAt } = await row();
            const [day] = await invited();
            goTo(startsAt!.getTime() - 24 * HOUR);
            const to = new Date(startsAt!.getTime() + 5 * HOUR);
            await Promise.all([reminders.sendDueReminder(day), change({ startsAt: to.toISOString() }), reminders.sendDueReminder(day)]);
            const old = sent.filter(m => m.subject.startsWith('Reminder'));
            expect(old.length).toBeLessThanOrEqual(2);
            expect(new Set(old.map(m => m.to)).size).toBe(old.length);
            sent = [];
            await reminders.sendDueReminder(day);
            expect(sent).toEqual([]);
        });

        it('what was surely not sent is tried again, and only that', async () => {
            const { startsAt } = await row();
            const [day] = await invited();
            goTo(startsAt!.getTime() - 24 * HOUR);
            status.ses = to => to === 'c@test.dev' ? 429 : 200;
            await expect(reminders.sendDueReminder(day)).rejects.toThrow('429');
            expect(sent.map(m => m.to)).toEqual(['owner@test.dev']);
            status.ses = () => 200;
            await many(5, () => reminders.sendDueReminder(day));
            expect(sent.map(m => m.to)).toEqual(['owner@test.dev', 'c@test.dev']);
        });

        it('without an answer it may have been sent, so nobody gets it a second time', async () => {
            const { startsAt } = await row();
            const [day] = await invited();
            goTo(startsAt!.getTime() - 24 * HOUR);
            status.ses = () => 0;
            await reminders.sendDueReminder(day);
            status.ses = () => 200;
            await reminders.sendDueReminder(day);
            expect(sent).toHaveLength(2);
        });

        it('the candidate does not wait for the login service, and a blocked address does not stop the interviewer', async () => {
            const { startsAt } = await row();
            const [day, hour] = await invited();
            goTo(startsAt!.getTime() - 24 * HOUR);
            getUser.mockRejectedValue(new Error('down'));
            await expect(reminders.sendDueReminder(day)).rejects.toThrow('login service');
            expect(sent.map(m => m.to)).toEqual(['c@test.dev']);
            getUser.mockResolvedValue({ primaryEmailAddressId: '1', emailAddresses: [{ id: '1', emailAddress: 'owner@test.dev', verification: { status: 'verified' } }] });
            await reminders.sendDueReminder(day);
            const { blockEmails } = await import('./email.ts');
            await blockEmails(['c@test.dev'], 'bounce');
            goTo(startsAt!.getTime() - HOUR);
            await reminders.sendDueReminder(hour);
            expect(sent.map(m => m.to)).toEqual(['c@test.dev', 'owner@test.dev', 'owner@test.dev']);
        });

        it('a late one says so, and one that is too late is left out', async () => {
            const { startsAt } = await row();
            const [day, hour] = await invited();
            goTo(startsAt!.getTime() - 40 * MINUTE);
            await reminders.sendDueReminder(day);
            expect(sent).toEqual([]);
            await reminders.sendDueReminder(hour);
            expect(sent[0]!.subject).toBe('Reminder: Backend round, in less than one hour');
            goTo(startsAt!.getTime() + MINUTE);
            await db.interview.update({ where: { id }, data: { remindersSent: [] } });
            await reminders.sendDueReminder(hour);
            expect(sent).toHaveLength(2);
        });

        it('schedules that could not be made are made by the next run, also after a server stopped in the middle', async () => {
            status.scheduler = () => 400;
            expect((await invite()).status).toBe(200);
            await soon(async () => {
                // Before it has begun, the row looks the same as after it failed
                expect(console.error).toHaveBeenCalledWith('Could not hand over the reminders of an interview:', expect.any(String));
                expect(await row()).toMatchObject({ reminderBatch: null, oldReminders: [] });
            });
            expect(await reminders.runReminders()).toMatchObject({ failed: 1 });
            status.scheduler = () => 200;
            await db.interview.update({ where: { id }, data: { reminderBatch: 'aws-claimed-and-then-stopped' } });
            expect(await reminders.runReminders()).toMatchObject({ failed: 0 });
            // Only this batch: one of the failed ones may have arrived late, and nobody listens to that any more
            expect((await messages()).map(m => m.before)).toEqual([1440, 60]);
            expect(await reminders.runReminders()).toMatchObject({ failed: 0 });
            expect((await row()).reminderBatch).toBe('aws-claimed-and-then-stopped');
        });

        it('a reminder that was left out, because the invitation had just come, stays out', async () => {
            await db.interview.update({ where: { id }, data: { startsAt: new Date(Date.now() + 24 * HOUR + 10 * MINUTE) } });
            expect((await invited(1)).map(m => m.before)).toEqual([60]);
            pass(5 * MINUTE);
            expect(await reminders.runReminders()).toMatchObject({ failed: 0 });
            expect((await messages()).map(m => m.before)).toEqual([60]);
        });

        it('says every day that nobody is reminded, when emails go through SES and the Scheduler is not set up', async () => {
            Object.assign(process.env, { REMINDER_QUEUE_ARN: '', BREVO_API_KEY: '' });
            expect(await reminders.runReminders()).toMatchObject({ failed: 1 });
        });
    });

    describe('changing the service while reminders wait', () => {
        /** Every reminder that Brevo or the Scheduler would send for this interview now. */
        const waiting = async () => [...atBrevo.map(() => 'brevo'), ...(await messages()).map(() => 'aws')];

        it('from Brevo to AWS: what Brevo has stays there, and everything new goes to AWS', async () => {
            const { startsAt } = await row();
            Object.assign(process.env, onBrevo);
            expect((await invite()).status).toBe(200);
            await soon(() => expect(atBrevo).toHaveLength(4));
            Object.assign(process.env, onAws);
            expect(await reminders.runReminders()).toMatchObject({ failed: 0 });
            expect(await waiting()).toEqual(['brevo', 'brevo', 'brevo', 'brevo']);
            // A new plan brings it over, and Brevo forgets the old one
            await change({ startsAt: new Date(startsAt!.getTime() + 3 * HOUR).toISOString() });
            await soon(async () => expect(await waiting()).toEqual(['aws', 'aws']));
            expect(await row()).toMatchObject({ oldReminders: [] });
        });

        it('from AWS back to Brevo: the worker still sends what waits, and Brevo does not get it too', async () => {
            const { startsAt } = await row();
            const [day] = await invited();
            Object.assign(process.env, onBrevo);
            expect(await reminders.runReminders()).toMatchObject({ failed: 0 });
            expect(await waiting()).toEqual(['aws', 'aws']);
            goTo(startsAt!.getTime() - 24 * HOUR);
            await reminders.sendDueReminder(day);
            expect(sent).toHaveLength(2);
            await change({ startsAt: new Date(Date.now() + 40 * HOUR).toISOString() });
            await soon(async () => expect(await waiting()).toEqual(['brevo', 'brevo', 'brevo', 'brevo']));
            sent = [];
            await reminders.sendDueReminder({ ...day, before: 60 });
            expect(sent).toEqual([]);
        });

        it('back to Brevo at once, without a worker: nothing that was sent comes again, and the rest goes to Brevo', async () => {
            const { startsAt } = await row();
            const [day, hour] = await invited();
            goTo(startsAt!.getTime() - 24 * HOUR);
            await reminders.sendDueReminder(day);
            Object.assign(process.env, onBrevo);
            // As in docs/runbooks/move-servers.md
            await db.$executeRaw`UPDATE "Interview" SET "reminderBatch" = NULL, "remindersSent" = '{}' WHERE "reminderBatch" LIKE 'aws-%' AND "startsAt" > ${new Date()}`;
            expect(await reminders.runReminders()).toMatchObject({ failed: 0 });
            expect(atBrevo.map(m => m.to).sort()).toEqual(['c@test.dev', 'owner@test.dev']);
            sent = [];
            for (const message of [day, hour]) await reminders.sendDueReminder(message);
            expect(sent).toEqual([]);
        });

        it('two servers with different settings at the same moment, as during a release: one of them has it', async () => {
            const winners = new Set<string>();
            for (let i = 0; i < 12; i++) {
                await db.interview.update({ where: { id }, data: { invitedAt: new Date(0), reminderBatch: null, timeZone: 'UTC' } });
                [atBrevo, schedules] = [[], new Map()];
                let asked = i;
                mixed.settings = () => asked++ % 2 === 0;
                // The first one gets a longer and longer start, so that each of the two settings wins some rounds
                const first = reminders.syncReminders(id);
                await (i < 10 ? new Promise(done => setTimeout(done, i)) : first);
                await Promise.all([first, ...Array.from({ length: 3 }, () => reminders.syncReminders(id))]);
                mixed.settings = null;
                expect([['aws', 'aws'], ['brevo', 'brevo', 'brevo', 'brevo']]).toContainEqual(await waiting());
                winners.add((await waiting())[0]!);
            }
            expect(winners.size).toBe(2);
        });

        it('once the key of Brevo is gone, an interview of the past does not block the deletion of an account', async () => {
            await db.interview.update({ where: { id }, data: { reminderBatch: 'long-ago', startsAt: new Date(0) } });
            process.env.BREVO_API_KEY = '';
            await reminders.stopReminders(id);
            expect(await reminders.syncReminders(id)).toBe(true);
        });
    });

    describe('emails through the queue', () => {
        beforeEach(() => { Object.assign(process.env, withQueue); });
        const waitingIds = async () => (await db.emailTask.findMany({ orderBy: { createdAt: 'asc' } })).map(t => t.id);
        const uses = async () => (await db.emailUse.findMany()).map(u => u.count);
        const invitations = () => sent.filter(m => m.subject.startsWith('Invitation'));

        it('the request does not wait, the queue gets a number, and nobody can read the link in the database', async () => {
            status.ses = () => { throw new Error('nobody may ask SES here'); };
            expect(await invite()).toMatchObject({ status: 200, body: { interview: { invitedAt: expect.any(String) } } });
            const [task] = await db.emailTask.findMany();
            expect(rabbit.putIntoQueue.mock.calls).toEqual([[task!.id]]);
            for (const text of [JSON.stringify(task), Buffer.from(task!.body, 'base64').toString('latin1')]) expect(text).not.toMatch(/test\.dev|invite#|Backend/);
            status.ses = () => 200;
            await many(12, () => tasks.sendQueuedEmail(task!.id));
            expect(sent).toMatchObject([{ to: 'c@test.dev', subject: 'Invitation: Backend round' }]);
            const token = /invite#([\w-]{43})\n/.exec(sent[0]!.text)![1];
            expect((await call('POST', '/interviews/invites/accept', { token }, 'cand')).status).toBe(200);
            expect(await waitingIds()).toEqual([]);
        });

        it('an invitation that waited says the new time, and one for a cancelled interview is not sent', async () => {
            await invite();
            const to = new Date(Date.now() + 70 * HOUR);
            expect((await change({ startsAt: to.toISOString(), title: 'Final round' })).body.told).toBe('sent');
            for (const task of await waitingIds()) await tasks.sendQueuedEmail(task);
            const { fullWhen } = await import('@repo/common/invitation');
            expect(sent.map(m => m.subject)).toEqual(['Invitation: Final round', 'New time: Final round']);
            for (const { text } of sent) expect(text).toContain(fullWhen(to.toISOString(), 'Asia/Kolkata'));
            pass(11 * MINUTE);
            sent = [];
            await invite();
            await cancel(true);
            for (const task of await waitingIds()) await tasks.sendQueuedEmail(task);
            expect(sent.map(m => m.subject)).toEqual(['Cancelled: Final round']);
        });

        it('of two changes only the last one is told', async () => {
            await invited();
            for (const task of await waitingIds()) await tasks.sendQueuedEmail(task);
            sent = [];
            for (const h of [50, 55]) await change({ startsAt: new Date(Date.now() + h * HOUR).toISOString() });
            for (const task of (await waitingIds()).reverse()) await tasks.sendQueuedEmail(task);
            expect(sent).toHaveLength(1);
            expect(await waitingIds()).toEqual([]);
        });

        it('waits longer after each failure, and in the end the page does not say that they are invited', async () => {
            status.ses = () => 429;
            await invite();
            const [task] = await waitingIds();
            for (const minutes of [1 / 6, 1, 5, 20, 60]) {
                expect(await tasks.sendQueuedEmail(task!)).toBe(true);
                // Too early: neither a second message nor the sweep takes it
                pass(minutes * MINUTE - 1000);
                const { tries } = await db.emailTask.findUniqueOrThrow({ where: { id: task } });
                await tasks.sendQueuedEmail(task!);
                rabbit.putIntoQueue.mockClear();
                await tasks.sweepEmails();
                expect(rabbit.putIntoQueue).not.toHaveBeenCalled();
                expect(await db.emailTask.findUniqueOrThrow({ where: { id: task } })).toMatchObject({ tries });
                pass(1001);
                await tasks.sweepEmails();
                expect(rabbit.putIntoQueue).toHaveBeenCalledExactlyOnceWith(task);
            }
            expect(await uses()).toEqual([1]);
            const used = await db.emailUse.findMany();
            // The clock may have reached the next day, for which nothing is given back
            await db.emailUse.updateMany({ data: { day: new Date(new Date().toISOString().slice(0, 10)) } });
            expect(used).toHaveLength(1);
            expect(await tasks.sendQueuedEmail(task!)).toBe(false);
            expect([await waitingIds(), await db.roomInvite.count(), await uses(), (await row()).invitedAt]).toEqual([[], 0, [0], null]);
        });

        it('the link stays good when any of the tries may have arrived, not only the last one', async () => {
            status.ses = () => 0;
            await invite();
            const [task] = await waitingIds();
            expect(await tasks.sendQueuedEmail(task!)).toBe(true);
            status.ses = () => 429;
            for (const minutes of [1 / 6, 1, 5, 20]) {
                pass(minutes * MINUTE + 1);
                expect(await tasks.sendQueuedEmail(task!)).toBe(true);
            }
            pass(60 * MINUTE + 1);
            expect(await tasks.sendQueuedEmail(task!)).toBe(false);
            expect([await waitingIds(), await db.roomInvite.count(), await uses(), (await row()).invitedAt]).toEqual([[], 1, [1], null]);
            const token = /#([\w-]{43})/.exec(invitations()[0]!.text)![1]!;
            expect((await call('POST', '/interviews/invites/accept', { token }, 'c')).status).toBe(200);
        });

        it('an address that SES refuses is given up at once, and a blocked one is refused before it waits', async () => {
            await invite();
            status.ses = () => 400;
            expect(await tasks.sendQueuedEmail((await waitingIds())[0]!)).toBe(false);
            expect((await row()).invitedAt).toBeNull();
            const { blockEmails } = await import('./email.ts');
            await blockEmails(['c@test.dev'], 'complaint');
            expect(await invite()).toMatchObject({ status: 409, body: { message: expect.stringContaining('does not take our emails') } });
            expect([await waitingIds(), await db.roomInvite.count(), await uses(), (await row()).invitedAt]).toEqual([[], 0, [0], null]);
        });

        it('nobody is reminded of an interview whose invitation was given up, but an older invitation still counts', async () => {
            Object.assign(process.env, onBrevo, { EMAIL_PROVIDER: 'ses' });
            await invite();
            await soon(() => expect(atBrevo).toHaveLength(4));
            await tasks.sendQueuedEmail((await waitingIds())[0]!);
            pass(11 * MINUTE);
            await invite();
            status.ses = () => 400;
            expect(await tasks.sendQueuedEmail((await waitingIds())[0]!)).toBe(false);
            await new Promise(r => setTimeout(r, 200));
            expect(atBrevo).toHaveLength(4);
            // Now without an older one
            await db.interview.update({ where: { id }, data: { invitedAt: null } });
            await invite();
            expect(await tasks.sendQueuedEmail((await waitingIds())[0]!)).toBe(false);
            await soon(async () => expect([atBrevo, await row()]).toMatchObject([[], { invitedAt: null, reminderBatch: null, oldReminders: [] }]));
        });

        it('a worker that died with an email holds it for two minutes, and then another one sends it', async () => {
            await invite();
            const [task] = await waitingIds();
            // What the claim of the dead worker left
            await db.emailTask.update({ where: { id: task }, data: { tries: 1, notBefore: new Date(Date.now() + 2 * MINUTE) } });
            await many(3, () => tasks.sendQueuedEmail(task!));
            expect(sent).toEqual([]);
            pass(2 * MINUTE + 1000);
            await tasks.sweepEmails();
            expect(rabbit.putIntoQueue).toHaveBeenCalledTimes(2);
            await many(3, () => tasks.sendQueuedEmail(task!));
            expect(invitations()).toHaveLength(1);
        });

        it('a message that got lost is sent again, and without RabbitMQ the sweep sends the email itself', async () => {
            await invite();
            await tasks.sweepEmails();
            expect(rabbit.putIntoQueue).toHaveBeenCalledTimes(1);
            pass(3 * MINUTE);
            await many(4, tasks.sweepEmails);
            expect(rabbit.putIntoQueue).toHaveBeenCalledTimes(2);
            rabbit.putIntoQueue.mockResolvedValue(false);
            pass(3 * MINUTE);
            await many(4, tasks.sweepEmails);
            expect(invitations()).toHaveLength(1);
        });

        it('a request works while RabbitMQ is away, and the next sweep finds the email', async () => {
            rabbit.putIntoQueue.mockResolvedValue(false);
            expect((await invite()).status).toBe(200);
            await soon(async () => expect(await db.emailTask.findMany()).toMatchObject([{ queuedAt: null }]));
            expect(await tasks.sweepEmails()).toBe(0);
            expect(invitations()).toHaveLength(1);
        });

        it('while RabbitMQ is away, a sweep with many emails asks for it only once', async () => {
            rabbit.putIntoQueue.mockResolvedValue(false);
            await db.emailTask.createMany({ data: ['a', 'b', 'c'].map(id => ({ id, body: 'nobody can read this' })) });
            await tasks.sweepEmails();
            expect(rabbit.putIntoQueue).toHaveBeenCalledTimes(1);
            expect((await db.emailTask.findMany()).map(t => t.tries)).toEqual([1, 1, 1]);
        });

        it('a team keeps the older link until the new one went out', async () => {
            const { team } = (await call('POST', '/teams', { name: 'Payments' })).body;
            const ask = () => call('POST', `/teams/${team.id}/invites/email`, { email: 'new@test.dev', role: 'MEMBER', timeZone: 'UTC' });
            expect((await ask()).status).toBe(201);
            await tasks.sendQueuedEmail((await waitingIds())[0]!);
            pass(11 * MINUTE);
            await ask();
            expect(await db.teamInvite.count()).toBe(2);
            await tasks.sendQueuedEmail((await waitingIds())[0]!);
            expect(await db.teamInvite.count()).toBe(1);
            const [first, second] = sent.map(m => /team#([\w-]{43})/.exec(m.text)![1]!);
            expect((await call('POST', '/teams/invites/accept', { token: first }, 'new')).status).toBe(410);
            expect((await call('POST', '/teams/invites/accept', { token: second }, 'new')).status).toBe(200);
        });

        it('an older team invitation that goes out late does not stop the newer one', async () => {
            const { team } = (await call('POST', '/teams', { name: 'Payments' })).body;
            const ask = (role: string) => call('POST', `/teams/${team.id}/invites/email`, { email: 'new@test.dev', role, timeZone: 'UTC' });
            // By mistake
            await ask('ADMIN');
            const [older] = await waitingIds();
            pass(11 * MINUTE);
            await ask('MEMBER');
            const newer = (await waitingIds()).find(i => i !== older)!;
            await tasks.sendQueuedEmail(older!);
            expect(await db.teamInvite.count()).toBe(2);
            await tasks.sendQueuedEmail(newer);
            expect(await db.teamInvite.findMany({ select: { role: true } })).toEqual([{ role: 'MEMBER' }]);
            expect(sent).toHaveLength(2);
        });

        it('whoever deletes their account hears whether the candidate was told', async () => {
            await invited();
            for (const task of await waitingIds()) await tasks.sendQueuedEmail(task);
            sent = [];
            const notTold: string[] = [];
            await (await import('./interviews.ts')).cancelForDeletion('owner', roomId, email => { notTold.push(email); });
            expect([sent.map(m => m.subject), notTold, await waitingIds()]).toEqual([['Cancelled: Backend round'], [], []]);
        });

        it('without a long secret nothing waits in the database', async () => {
            process.env.EMAIL_TASK_SECRET = 'short';
            expect((await invite()).status).toBe(200);
            expect([invitations().length, await waitingIds()]).toEqual([1, []]);
        });
    });
});
