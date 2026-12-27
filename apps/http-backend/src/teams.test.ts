import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
    user: { upsert: vi.fn(), findUnique: vi.fn() },
    team: { create: vi.fn(), delete: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    teamMember: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    teamInvite: { findUnique: vi.fn(), create: vi.fn(), count: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    candidate: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    interview: { count: vi.fn() },
    interviewQuestion: { findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
    room: { findMany: vi.fn(), create: vi.fn() },
    roomMember: { deleteMany: vi.fn() },
    roomInvite: { deleteMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn()
}));
vi.mock('@repo/db/client', () => ({ prismaClient: db }));
const emailsOf = vi.hoisted(() => vi.fn());
const usersWith = vi.hoisted(() => vi.fn());
const usersWithAll = vi.hoisted(() => vi.fn());
vi.mock('./verified-emails.js', () => ({ verifiedEmails: emailsOf, usersWithEmail: usersWith, usersWithEmails: usersWithAll }));
vi.mock('@clerk/backend', () => ({ verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t }; }, createClerkClient: () => ({}) }));

const mail = vi.hoisted(() => ({ isEmailReady: vi.fn(), countDailyEmail: vi.fn(), returnDailyEmail: vi.fn(), sendEmail: vi.fn() }));
vi.mock('./email.js', async load => ({ ...await load<object>(), ...mail }));

const TOKEN = 't'.repeat(43);
const INVITE = { email: 'Dan@X.test ', role: 'MEMBER', timeZone: 'Asia/Kolkata' };
let members: Record<string, string>;
let server: Server, base: string;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    const { app } = await import('./index.ts');
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60000);
afterAll(() => { server.close(); });

const candidate = { id: 5, name: 'Dan', email: 'dan@x.test', position: null, status: 'IN_PROGRESS', _count: { interviews: 1 } };
const round = (more: object = {}) => ({
    roomId: 9, title: 'Round 1', createdAt: new Date(0), startsAt: null, startedAt: null, endedAt: null, cancelledAt: null,
    room: { adminId: 'ann', admin: { name: 'Ann' }, members: [{ userId: 'ann', role: 'OWNER', user: { name: 'Ann' } }, { userId: 'bob', role: 'INTERVIEWER', user: { name: 'Bob' } }] },
    reviews: [{ author: 'HUMAN', authorId: 'ann', scores: { requirements: 4, extra: 'SECRET-FIELD' }, summary: 'SECRET-SCORE', user: { name: 'Ann' } }], ...more
});

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    members = { ann: 'ADMIN', bob: 'MEMBER', cat: 'MEMBER' };
    emailsOf.mockResolvedValue(['me@x.test']);
    // holdAccount finds the account, and lockTeam does not look at the answer
    db.$queryRaw.mockResolvedValue([{ id: 'x', deletedAt: null }]);
    db.$transaction.mockImplementation(async (work: any) => typeof work === 'function' ? work(db) : Promise.all(work));
    db.teamMember.findUnique.mockImplementation(async ({ where: { teamId_userId: { teamId, userId } } }: any) => teamId === 1 && members[userId] ? { role: members[userId] } : null);
    db.teamMember.findMany.mockImplementation(async () => Object.entries(members).map(([userId, role]) => ({ userId, role })));
    db.teamMember.count.mockImplementation(async ({ where }: any) =>
        // Without a team it is about how many teams somebody has
        !where.teamId ? 0 : Object.entries(members).filter(([id, role]) => (!where.role || where.role === role) && (!where.userId?.in || where.userId.in.includes(id))).length);
    db.team.findUnique.mockImplementation(async () => ({
        id: 1, name: 'Acme', _count: { members: 3 }, members: Object.entries(members).map(([userId, role]) => ({ userId, role, user: { name: userId } })),
        invites: [{ id: 'i1', role: 'MEMBER', expiresAt: new Date(0), usedAt: null, email: 'dan@x.test' }]
    }));
    db.room.findMany.mockResolvedValue([]);
    mail.isEmailReady.mockReturnValue(true);
    mail.countDailyEmail.mockResolvedValue(true);
    db.user.findUnique.mockResolvedValue({ name: 'Ann' });
    db.candidate.count.mockResolvedValue(1);
    db.candidate.findFirst.mockResolvedValue({ ...candidate, notes: 'n', decidedAt: null, decidedBy: null, interviews: [round()] });
});

async function call(user: string, method: string, path: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, { method, headers: { Authorization: user, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
}

it.each([
    ['GET', '/teams/1'], ['PATCH', '/teams/1', { name: 'x' }], ['POST', '/teams/1/invites', { role: 'ADMIN' }], ['POST', '/teams/1/invites/email', INVITE], ['DELETE', '/teams/1/invites/i1'],
    ['PUT', '/teams/1/members/ann', { role: 'MEMBER' }], ['DELETE', '/teams/1/members/ann'], ['GET', '/teams/1/candidates'],
    ['POST', '/teams/1/candidates', { name: 'x' }], ['GET', '/teams/1/candidates/5'], ['PUT', '/teams/1/candidates/5', { name: 'x' }],
    ['PUT', '/teams/1/candidates/5/status', { status: 'OFFER' }], ['DELETE', '/teams/1/candidates/5']
])('a stranger cannot %s %s, and is not told that the team exists', async (method, path, body?: unknown) => {
    const here = await call('eve', method, path, body);
    expect(here).toEqual({ status: 404, body: { message: 'Team not found' } });
    expect(await call('eve', method, path.replace('/1', '/77'), body)).toEqual(here);
});

it.each([
    ['PATCH', '/teams/1', { name: 'x' }], ['POST', '/teams/1/invites', { role: 'ADMIN' }], ['POST', '/teams/1/invites/email', INVITE], ['DELETE', '/teams/1/invites/i1'], ['PUT', '/teams/1/members/bob', { role: 'ADMIN' }],
    ['DELETE', '/teams/1/members/cat'], ['PUT', '/teams/1/candidates/5/status', { status: 'OFFER' }], ['DELETE', '/teams/1/candidates/5']
])('a member cannot %s %s', async (method, path, body?: unknown) => {
    expect((await call('bob', method, path, body)).status).toBe(403);
    for (const write of [db.team.updateMany, db.teamInvite.create, db.teamInvite.deleteMany, db.teamMember.update, db.teamMember.delete, db.candidate.updateMany, db.candidate.deleteMany]) {
        expect(write).not.toHaveBeenCalled();
    }
});

it('shows open invites only to admins, and never a token', async () => {
    expect((await call('ann', 'GET', '/teams/1')).body.invites).toHaveLength(1);
    expect((await call('bob', 'GET', '/teams/1')).body).not.toHaveProperty('invites');
    db.teamInvite.count.mockResolvedValue(0);
    db.teamInvite.create.mockImplementation(async ({ data }: any) => ({ id: 'i2', role: data.role, expiresAt: data.expiresAt }));
    const { body } = await call('ann', 'POST', '/teams/1/invites', { role: 'MEMBER' });
    expect(body.token).toMatch(/^[\w-]{43}$/);
    const saved = JSON.stringify(db.teamInvite.create.mock.calls[0]);
    expect(saved).toContain('tokenHash');
    expect(saved).not.toContain(body.token);
});

it('lets one person in with a link, and does not use it up for someone who is inside', async () => {
    db.teamInvite.findUnique.mockResolvedValue({ id: 'i1', teamId: 1, role: 'MEMBER' });
    expect((await call('ann', 'POST', '/teams/invites/accept', { token: TOKEN })).body).toEqual({ teamId: 1, joined: false });
    expect(db.teamInvite.updateMany).not.toHaveBeenCalled();

    db.teamInvite.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    expect((await call('dan', 'POST', '/teams/invites/accept', { token: TOKEN })).body).toEqual({ teamId: 1, joined: true });
    expect(db.teamInvite.updateMany.mock.calls[0]![0].where).toMatchObject({ usedAt: null, expiresAt: { gt: expect.any(Date) } });
    expect((await call('eve', 'POST', '/teams/invites/accept', { token: TOKEN })).status).toBe(410);
    expect(db.teamMember.create).toHaveBeenCalledTimes(1);
});

it('keeps one admin, and lets a member leave', async () => {
    expect((await call('ann', 'PUT', '/teams/1/members/ann', { role: 'MEMBER' })).status).toBe(409);
    expect((await call('ann', 'DELETE', '/teams/1/members/ann')).status).toBe(409);
    expect(db.teamMember.delete).not.toHaveBeenCalled();
    expect(await call('bob', 'DELETE', '/teams/1/members/bob')).toEqual({ status: 200, body: { teamDeleted: false } });
});

/** What the lock on their own account said */
const locks = () => db.$queryRaw.mock.calls.map(([sql]: any) => sql.join('?')).filter((sql: string) => sql.includes('"User"'));
it.each([
    ['make', '/teams', { name: 'One more' }], ['join', '/teams/invites/accept', { token: TOKEN }]
])('lets nobody %s a team beyond the limit, also with two requests at once', async (_, path, body) => {
    db.teamInvite.findUnique.mockResolvedValue({ id: 'i1', teamId: 1, role: 'MEMBER' });
    db.teamMember.count.mockImplementation(async ({ where }: any) => where.teamId ? 3 : 20);
    expect(await call('dan', 'POST', path, body)).toEqual({ status: 409, body: { message: 'You can be in 20 teams. Leave one first.' } });
    // The link still works for someone else
    for (const write of [db.team.create, db.teamInvite.updateMany, db.teamMember.create]) expect(write).not.toHaveBeenCalled();
    expect(locks()[0]).toContain('FOR NO KEY UPDATE');
});

it('deletes a team only for someone who knows that they are alone', async () => {
    members = { ann: 'ADMIN' };
    const refused = await call('ann', 'DELETE', '/teams/1/members/ann');
    expect(refused).toEqual({ status: 409, body: { message: expect.stringMatching(/would delete it/) } });
    expect(db.team.delete).not.toHaveBeenCalled();
    expect((await call('ann', 'DELETE', '/teams/1/members/ann?deleteTeam=true')).body).toEqual({ teamDeleted: true });
    members = { ann: 'ADMIN', cat: 'ADMIN' };
    expect((await call('ann', 'DELETE', '/teams/1/members/ann?deleteTeam=true')).body.message).toMatch(/Someone joined/);
});

it('asks the login service who a candidate is before a round goes to somebody else', async () => {
    members = { ann: 'ADMIN', bob: 'ADMIN', cat: 'MEMBER' };
    const roundOf = (candidateEmail: string) => [{ id: 9, adminId: 'ann', members: [], interview: { id: 90, reminderBatch: null, candidateEmail, candidate: null } }];
    // Someone changes the address while we ask
    db.room.findMany.mockResolvedValueOnce(roundOf('old@x.test')).mockResolvedValue(roundOf('bob@x.test'));
    usersWithAll.mockImplementation(async (emails: string[]) => new Map(emails.map(e => [e, e === 'bob@x.test' ? ['bob'] : []])));
    const update = vi.fn();
    Object.assign(db.room, { update });
    Object.assign(db.roomMember, { upsert: vi.fn() });
    expect((await call('ann', 'DELETE', '/teams/1/members/ann')).status).toBe(200);
    expect(usersWithAll.mock.calls).toEqual([[['old@x.test']], [['bob@x.test']]]);
    expect(update.mock.calls[0]![0].data).toEqual({ adminId: 'cat' });
    // Without an answer nobody leaves
    usersWithAll.mockResolvedValue(null);
    db.teamMember.delete.mockClear();
    expect((await call('ann', 'DELETE', '/teams/1/members/ann')).status).toBe(502);
    expect(db.teamMember.delete).not.toHaveBeenCalled();
});

it.each([
    ['PATCH', '/teams/1', { name: 'x' }], ['DELETE', '/teams/1/invites/i1'], ['PUT', '/teams/1/members/bob', { role: 'ADMIN' }], ['DELETE', '/teams/1/members/cat'], ['POST', '/teams/1/invites', { role: 'MEMBER' }]
])('someone who stops being an admin during %s %s changes nothing', async (method, path, body?: unknown) => {
    // Their role changes while they wait for the team
    db.$queryRaw.mockImplementation(async (sql: any) => { if (sql.join('').includes('"Team"')) members.ann = 'MEMBER'; return []; });
    expect((await call('ann', method, path, body)).status).toBe(403);
    for (const write of [db.team.updateMany, db.teamInvite.create, db.teamInvite.deleteMany, db.teamMember.update, db.teamMember.delete]) expect(write).not.toHaveBeenCalled();
});

it('lists every question, and lets a team have 200', async () => {
    db.interviewQuestion.findMany.mockResolvedValue([]);
    await call('ann', 'GET', '/questions');
    expect(db.interviewQuestion.findMany.mock.calls[0]![0]).not.toHaveProperty('take');
    db.interviewQuestion.count.mockResolvedValue(200);
    expect((await call('ann', 'PUT', '/questions/3/team', { teamId: 1 })).status).toBe(409);
    expect(db.interviewQuestion.count.mock.calls[0]![0].where).toEqual({ teamId: 1, id: { not: 3 } });
});

it('shows scores to someone who interviewed only after their own, and to other members never', async () => {
    const look = async (who: string) => (await call(who, 'GET', '/teams/1/candidates/5')).body;
    const bob = await look('bob');
    expect(bob.rounds[0]).toMatchObject({ results: 'score-first', reviews: [], roomId: 9 });
    const cat = await look('cat');
    // Knows that there is a round, and cannot open it
    expect(cat.rounds[0]).toMatchObject({ results: 'none', reviews: [], roomId: null, interviewers: ['Ann', 'Bob'] });
    expect(JSON.stringify([bob, cat])).not.toContain('SECRET');

    const ann = await look('ann');
    expect(ann.rounds[0]).toMatchObject({ results: 'all', reviews: [{ authorName: 'Ann', average: 4, summary: 'SECRET-SCORE' }] });
    expect(JSON.stringify(ann)).not.toContain('SECRET-FIELD');
    db.candidate.findFirst.mockResolvedValue({ ...candidate, notes: '', decidedAt: null, decidedBy: null, interviews: [round({ reviews: [...round().reviews, { ...round().reviews[0], authorId: 'bob' }] })] });
    expect((await look('bob')).rounds[0].reviews).toHaveLength(2);
});

it('hides the page about somebody from that person, by address and by room', async () => {
    db.candidate.findMany.mockResolvedValue([]);
    await call('ann', 'GET', '/teams/1/candidates');
    expect(db.candidate.findMany.mock.calls[0]![0].where.AND).toEqual([{ teamId: 1 }, {
        OR: [{ email: null }, { email: { notIn: ['me@x.test'] } }], interviews: { none: { room: { members: { some: { userId: 'ann', role: 'CANDIDATE' } } } } }
    }]);
    // Rather no answer than one that may show it
    emailsOf.mockResolvedValue(null);
    expect((await call('ann', 'GET', '/teams/1/candidates')).status).toBe(502);
    emailsOf.mockResolvedValue(['dan@x.test']);
    db.candidate.count.mockResolvedValue(0);
    expect((await call('ann', 'GET', '/teams/1/candidates/5')).status).toBe(404);
    expect((await call('ann', 'PUT', '/teams/1/candidates/5/status', { status: 'OFFER' })).status).toBe(404);
});

it('keeps the address of a candidate while a round is planned with it', async () => {
    db.interview.count.mockResolvedValue(1);
    expect((await call('bob', 'PUT', '/teams/1/candidates/5', { name: 'Dan', email: 'new@x.test' })).status).toBe(409);
    expect(db.candidate.update).not.toHaveBeenCalled();
    expect((await call('bob', 'PUT', '/teams/1/candidates/5', { name: 'Dan D', email: 'DAN@x.test' })).status).toBe(200);
});

it('writes down who decided, once', async () => {
    await call('ann', 'PUT', '/teams/1/candidates/5/status', { status: 'OFFER' });
    expect(db.candidate.updateMany).toHaveBeenCalledWith({
        where: { id: 5, teamId: 1, status: { not: 'OFFER' } }, data: { status: 'OFFER', decidedById: 'ann', decidedAt: expect.any(Date) }
    });
    expect((await call('ann', 'PUT', '/teams/1/candidates/5/status', { status: 'HIRED' })).status).toBe(400);
});

const plan = (user: string, team: object) => call(user, 'POST', '/interviews', {
    mode: 'company', roundMinutes: 60, aiEnabled: false, team: { teamId: 1, candidateId: 5, ...team },
    schedule: { title: 'Round 1', startsAt: null, candidateEmail: 'other@x.test', candidateNotes: null }
});
it('plans a round only with people of the team, and never with the candidate as the interviewer', async () => {
    // Whether there is such a candidate, and who it is, is not for people from outside
    expect(await plan('eve', {})).toEqual({ status: 404, body: { message: 'Team not found' } });
    expect(db.candidate.count).not.toHaveBeenCalled();
    expect((await plan('ann', { interviewerIds: ['eve'] })).status).toBe(409);
    db.candidate.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    expect((await plan('ann', { interviewerIds: ['bob'] })).status).toBe(409);
    expect(db.room.create).not.toHaveBeenCalled();
});

it('shares a question only for its writer, and only with their own team', async () => {
    expect((await call('eve', 'PUT', '/questions/3/team', { teamId: 1 })).status).toBe(404);
    expect(db.interviewQuestion.updateMany).not.toHaveBeenCalled();
    db.interviewQuestion.count.mockResolvedValue(0);
    db.interviewQuestion.updateMany.mockResolvedValue({ count: 0 });
    expect((await call('ann', 'PUT', '/questions/3/team', { teamId: 1 })).status).toBe(404);
    expect(db.interviewQuestion.updateMany.mock.calls[0]![0].where).toMatchObject({ id: 3, ownerId: 'ann' });
});

/** Nobody has this address yet, and nothing was sent to it. */
const canInvite = () => {
    usersWith.mockResolvedValue(['dan']);
    db.teamInvite.count.mockResolvedValue(0);
    db.teamInvite.create.mockImplementation(async ({ data }: any) => ({ id: 'i2', role: data.role, expiresAt: data.expiresAt }));
};

it('emails a link to the address, and gives its token to nobody else', async () => {
    canInvite();
    const createdAt = new Date();
    db.teamInvite.findUnique.mockImplementation(async ({ where }: any) => where.id === 'i2' ? { createdAt } : null);
    const { status, body } = await call('ann', 'POST', '/teams/1/invites/email', { ...INVITE, role: 'ADMIN' });
    expect(status).toBe(201);
    const [{ to, subject, text }] = mail.sendEmail.mock.calls[0]!;
    expect([to, subject]).toEqual(['dan@x.test', 'Join the team Acme on QuickDraw']);
    expect(text).toContain('Ann invites you to join the team "Acme" on QuickDraw as an admin.');
    expect(text).toContain('Asia/Kolkata');
    const token = /\/invite\/team#([\w-]{43})\n/.exec(text)![1]!;
    const saved = db.teamInvite.create.mock.calls[0]![0].data;
    expect(saved).toMatchObject({ email: 'dan@x.test', role: 'ADMIN', createdById: 'ann' });
    expect(JSON.stringify([body, saved])).not.toContain(token);
    expect(body).toMatchObject({ canEmail: true, invites: [{ email: 'dan@x.test' }] });
    // An older link to the same person stops, but only after the new one went out
    expect(db.teamInvite.deleteMany).toHaveBeenLastCalledWith({ where: { teamId: 1, email: 'dan@x.test', usedAt: null, createdAt: { lt: createdAt } } });
});

it('does not email someone who is in the team, or twice in ten minutes, and does not count that', async () => {
    usersWith.mockResolvedValue(['bob']);
    expect((await call('ann', 'POST', '/teams/1/invites/email', INVITE)).body.message).toMatch(/in the team already/);
    expect(usersWith).toHaveBeenCalledWith('dan@x.test');
    canInvite();
    db.teamInvite.count.mockImplementation(async ({ where }: any) => where.email ? 1 : 0);
    expect((await call('ann', 'POST', '/teams/1/invites/email', INVITE)).body.message).toMatch(/10 minutes/);
    expect(mail.sendEmail).not.toHaveBeenCalled();
    expect(mail.returnDailyEmail).toHaveBeenCalledTimes(2);
});

it('sends an invitation again also when 50 are open, but no 51st one', async () => {
    canInvite();
    // 50 are open: links without an address, and one to dan
    db.teamInvite.count.mockImplementation(async ({ where }: any) => where.createdAt ? 0 : where.OR ? 49 : 50);
    expect((await call('ann', 'POST', '/teams/1/invites/email', INVITE)).status).toBe(201);
    const { OR } = db.teamInvite.count.mock.calls.map(([q]) => q.where).find(w => w.OR)!;
    expect(OR).toEqual([{ email: null }, { email: { not: 'dan@x.test' } }]);
    expect((await call('ann', 'POST', '/teams/1/invites', { role: 'MEMBER' })).status).toBe(409);
});

it.each([
    ['refused', false, 1], ['not answered', true, 0]
])('an email that was %s', async (_, maybeSent, taken) => {
    const { EmailError } = await import('./email.js');
    canInvite();
    mail.sendEmail.mockRejectedValue(new EmailError('made up', maybeSent));
    expect((await call('ann', 'POST', '/teams/1/invites/email', INVITE)).status).toBe(502);
    // The link of an email that may have arrived stays good, and an older one is never stopped
    expect(db.teamInvite.deleteMany.mock.calls.filter(([{ where }]) => where.id === 'i2')).toHaveLength(taken);
    expect(db.teamInvite.deleteMany.mock.calls.filter(([{ where }]) => where.email)).toHaveLength(0);
    expect(mail.returnDailyEmail).toHaveBeenCalledTimes(taken);
});

it('says so when there is no email service, the limit is reached or the address is wrong', async () => {
    expect((await call('ann', 'POST', '/teams/1/invites/email', { ...INVITE, email: 'dan' })).status).toBe(400);
    mail.countDailyEmail.mockResolvedValue(false);
    expect((await call('ann', 'POST', '/teams/1/invites/email', INVITE)).status).toBe(429);
    mail.isEmailReady.mockReturnValue(false);
    expect((await call('ann', 'POST', '/teams/1/invites/email', INVITE)).status).toBe(501);
    expect(db.teamInvite.create).not.toHaveBeenCalled();
});
