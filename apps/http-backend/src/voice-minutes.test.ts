/**
 * How the voice minutes are shared. Whether many starts at once can get past a limit is decided in the database, so that
 * part needs a real PostgreSQL. It is skipped without VOICE_TEST_DATABASE_URL, a database that may be emptied.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const DATABASE = process.env.VOICE_TEST_DATABASE_URL;
const livekit = vi.hoisted(() => ({ isInVoice: vi.fn(), takeOutOfVoice: vi.fn() }));
vi.mock('./ai-interviewer.js', () => livekit);
if (DATABASE) process.env.DATABASE_URL = DATABASE;

const { closeSilentCalls, forgetOldVoiceCalls, interviewMinutes, noteVoiceCall, practiceLeft, startVoiceCall } = await import('./voice-minutes.ts');
const { prismaClient: db } = await import('@repo/db/client');

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const FIRST = Date.parse('2027-03-01T10:00:00Z');
const goTo = (at: number) => { vi.setSystemTime(at); };
const pass = (minutes: number) => goTo(Date.now() + minutes * MINUTE);

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    goTo(FIRST);
    vi.resetAllMocks();
    livekit.isInVoice.mockResolvedValue(false);
    livekit.takeOutOfVoice.mockResolvedValue(undefined);
    for (const name of ['VOICE_MINUTES_PER_MONTH', 'VOICE_MINUTES_PER_PERSON', 'VOICE_UNLIMITED_USERS']) vi.stubEnv(name, '');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('what somebody can still practise', () => {
    const none = { all: 0, practice: 0, practiceToday: 0, mine: 0 };
    const on = (day: string) => new Date(`2027-03-${day}T23:59:00Z`);

    it.each([
        ['a new month', none, '01', { minutes: 45, limit: 'person' }],
        ['a part of my minutes is used', { ...none, all: 30, practice: 30, practiceToday: 30, mine: 30 }, '01', { minutes: 15, limit: 'person' }],
        // 3000 minutes for 31 days are 96 a day
        ['others used most of today', { ...none, all: 90, practice: 90, practiceToday: 90 }, '01', { minutes: 6, limit: 'day' }],
        ['others used it all', { ...none, all: 96, practice: 96, practiceToday: 96 }, '01', { minutes: 0, limit: 'day' }],
        // 3000 for the last two days are 1500 each
        ['a quiet month leaves more for its last days', { ...none, all: 1460, practice: 1460, practiceToday: 1460 }, '30', { minutes: 40, limit: 'day' }],
        ['interviews used up the month', { ...none, all: 3990, practice: 100 }, '10', { minutes: 10, limit: 'month' }],
        ['practice used up its part', { ...none, all: 3000, practice: 3000 }, '20', { minutes: 0, limit: 'month' }],
        ['the month was made smaller afterwards', { ...none, all: 3500, practice: 3200 }, '20', { minutes: -17, limit: 'month' }]
    ] as const)('%s', (_, used, day, expected) => expect(practiceLeft(used, on(day))).toEqual(expected));

    it('follows the settings, and ignores what is not a number', () => {
        vi.stubEnv('VOICE_MINUTES_PER_PERSON', '10');
        expect(practiceLeft(none, on('01'))).toEqual({ minutes: 10, limit: 'person' });
        vi.stubEnv('VOICE_MINUTES_PER_PERSON', 'many');
        expect(practiceLeft(none, on('01')).minutes).toBe(45);
        vi.stubEnv('VOICE_MINUTES_PER_MONTH', '0');
        expect(practiceLeft(none, on('01'))).toEqual({ minutes: 0, limit: 'month' });
    });
});

describe.skipIf(!DATABASE)('voice calls in the database', () => {
    const people = Array.from({ length: 30 }, (_, i) => `p${i}`);
    beforeAll(async () => { await db.$connect(); }, 60_000);
    afterAll(() => db.$disconnect());
    beforeEach(async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await db.$executeRawUnsafe('TRUNCATE "User", "VoiceCall" CASCADE');
        await db.user.createMany({ data: ['boss', 'cand', 'extra', 'me', ...people].map(id => ({ id, email: `${id}@test.dev`, password: '', name: id })) });
    });

    const practise = (userId: string, roomId: number | null = 1) => startVoiceCall({ userId, roomId, interview: null });
    const interview = (userId: string, roomId = 7, roundMinutes = 60, adminId = 'boss') => startVoiceCall({ userId, roomId, interview: { adminId, roundMinutes } });
    /** How many minutes somebody got, or what stopped them. */
    const got = (call: Awaited<ReturnType<typeof startVoiceCall>>) => 'limit' in call ? call.limit : Math.round((call.endsAt.getTime() - Date.now()) / MINUTE);
    const idOf = (call: Awaited<ReturnType<typeof startVoiceCall>>) => (call as { id: string }).id;
    const sum = async () => (await db.voiceCall.aggregate({ _sum: { minutes: true } }))._sum.minutes ?? 0;
    /** Used at some time before. */
    const use = (minutes: number, data: object = {}) => {
        const startedAt = new Date(Date.now() - DAY);
        return db.voiceCall.create({ data: { kind: 'PRACTICE', startedAt, seenAt: startedAt, endsAt: startedAt, endedAt: startedAt, minutes, ...data } });
    };
    const inTheMiddleOfTheMonth = () => goTo(Date.parse('2027-03-10T10:00:00Z'));

    it('thirty people at the same moment get the minutes of one day, and not more', async () => {
        const results = await Promise.all(people.map((id, i) => practise(id, i + 1)));
        expect(results.map(got).filter(r => typeof r === 'number').sort()).toEqual([45, 45, 6]);
        expect(results.filter(r => 'limit' in r && r.limit === 'day' && r.again.toISOString() === '2027-03-02T00:00:00.000Z')).toHaveLength(27);
        expect(await sum()).toBe(96);
    });

    it('one person has 45 minutes a day, and gets back what they did not use', async () => {
        const first = await practise('me');
        expect(got(first)).toBe(45);
        pass(3);
        expect(await noteVoiceCall(idOf(first), 'me', true)).toMatchObject({ roomId: 1 });
        const second = await practise('me');
        expect(got(second)).toBe(42);
        pass(42);
        // Its time is up, also when nobody said so
        expect(await noteVoiceCall(idOf(second), 'me', false)).toBeNull();
        expect(await practise('me')).toEqual({ limit: 'person', again: new Date('2027-03-02T00:00:00Z') });
        goTo(Date.parse('2027-03-02T00:00:01Z'));
        expect(got(await practise('me'))).toBe(45);
    });

    it('a day begins at midnight in UTC, whatever clock the database has', async () => {
        goTo(Date.parse('2027-03-02T00:00:30Z'));
        await use(40, { userId: 'me', startedAt: new Date('2027-03-01T23:59:59Z') });
        await use(30, { userId: 'me', startedAt: new Date('2027-03-02T00:00:00Z') });
        expect(got(await practise('me'))).toBe(15);
    });

    it('a tab that was closed without a word costs what was used, and not the whole day', async () => {
        const call = await practise('me');
        pass(1);
        await noteVoiceCall(idOf(call), 'me', false);
        pass(20);
        expect(got(await practise('me', 2))).toBe(43);
        expect(livekit.isInVoice).toHaveBeenCalledExactlyOnceWith('me', 1);
        expect(await db.voiceCall.findUnique({ where: { id: idOf(call) } })).toMatchObject({ minutes: 2, endedAt: new Date(FIRST + 2 * MINUTE) });
    });

    it('others get those minutes back too', async () => {
        await Promise.all([practise('p1', 1), practise('p2', 2)]);
        expect(got(await practise('p3', 3))).toBe(6);
        pass(3.5);
        expect(got(await practise('p4', 4))).toBe(45);
    });

    it('silence is not a way to get minutes for nothing', async () => {
        const call = await practise('me');
        livekit.isInVoice.mockResolvedValue(true);
        for (let i = 0; i < 10; i++) { pass(4); expect(await closeSilentCalls()).toBe(true); }
        expect(await db.voiceCall.findUnique({ where: { id: idOf(call) } })).toMatchObject({ minutes: 45, endedAt: null });
        livekit.isInVoice.mockResolvedValue(false);
        pass(4);
        await closeSilentCalls();
        expect((await db.voiceCall.findUnique({ where: { id: idOf(call) } }))!.minutes).toBe(41);
        expect(await closeSilentCalls()).toBe(false);
    });

    it('nobody loses their call while LiveKit or our own server is away', async () => {
        const call = await practise('me');
        pass(10);
        livekit.isInVoice.mockRejectedValue(new Error('down'));
        expect(await closeSilentCalls()).toBe(true);
        expect(await noteVoiceCall(idOf(call), 'me', false)).toMatchObject({ roomId: 1 });
    });

    it('two starts of the same person at once leave one call', async () => {
        const results = await Promise.all([practise('me'), practise('me')]);
        expect(results.map(got).sort()).toEqual([44, 45]);
        expect(await db.voiceCall.count({ where: { userId: 'me', endedAt: null } })).toBe(1);
    });

    it('a start in another room ends the first call there, and only then', async () => {
        await practise('me', 1);
        await practise('me', 1);
        expect(livekit.takeOutOfVoice).not.toHaveBeenCalled(); // a reload: LiveKit replaces the connection itself
        livekit.takeOutOfVoice.mockRejectedValueOnce(new Error('down'));
        await expect(practise('me', 2)).rejects.toMatchObject({ status: 502 });
        expect(await db.voiceCall.count({ where: { userId: 'me', endedAt: null, roomId: 1 } })).toBe(1);
        expect(got(await practise('me', 2))).toBe(43);
        expect(livekit.takeOutOfVoice).toHaveBeenLastCalledWith('me', 1);
        await practise('me', null);
        expect(livekit.takeOutOfVoice).toHaveBeenLastCalledWith('me', 2);
    });

    it('nobody can speak for the call of somebody else', async () => {
        const call = await practise('me');
        expect(await noteVoiceCall(idOf(call), 'p1', true)).toBeNull();
        expect(await db.voiceCall.count({ where: { endedAt: null } })).toBe(1);
    });

    it('interviews are not refused because others practised', async () => {
        inTheMiddleOfTheMonth();
        await use(3000);
        expect(got(await practise('me'))).toBe('month');
        const [boss, cand] = [await interview('boss'), await interview('cand')];
        expect([got(boss), got(cand)]).toEqual([90, 90]);
    });

    it('everybody in an interview has the same end, also after a reload and in an empty call', async () => {
        const first = await interview('boss');
        pass(10);
        const second = await interview('cand') as { id: string; endsAt: Date };
        expect(second.endsAt).toEqual((first as typeof second).endsAt);
        pass(10);
        expect(got(await interview('cand'))).toBe(70);
        await noteVoiceCall(idOf(first), 'boss', true);
        const [left] = await db.voiceCall.findMany({ where: { userId: 'cand', endedAt: null } });
        await noteVoiceCall(left!.id, 'cand', true);
        pass(10);
        expect(got(await interview('cand'))).toBe(60);
        expect(livekit.takeOutOfVoice).not.toHaveBeenCalled();
    });

    it.each([[45, 75], [60, 90], [90, 120], [0, 120]])('a round of %i minutes gives the AI %i', async (round, minutes) => {
        expect(got(await interview('boss', 7, round))).toBe(minutes);
    });

    it('with few minutes left the AI stays shorter, but both get in, and nobody else', async () => {
        inTheMiddleOfTheMonth();
        await use(3960, { kind: 'INTERVIEW' });
        expect(got(await interview('boss'))).toBe(20);
        // Another interview takes a part of what is left in between
        expect(got(await interview('p1', 8, 60, 'p1'))).toBe(10);
        expect(got(await interview('cand'))).toBe(20);
        expect(await interview('extra')).toEqual({ limit: 'month', again: new Date('2027-04-01T00:00:00Z') });
        // Whoever was in it comes back after a reload
        expect(got(await interview('cand'))).toBe(20);
        expect(got(await interview('p2', 9, 60, 'p2'))).toBe('month');
    });

    describe('interviewers are told before a start', () => {
        const told = (userId: string, roundMinutes = 60, adminId = 'boss') => interviewMinutes(userId, 7, { adminId, roundMinutes });

        it.each([
            ['a round of 45', { round: 45 }, 75], ['no round', { round: 0 }, 120], ['little is left', { used: 3960 }, 20],
            ['too little for two', { used: 3997 }, 0], ['more than all is used', { used: 4100 }, 0],
            ['they have no limit', { used: 4000, free: 'p1' }, 90], ['the owner of the interview has none', { used: 4000, free: 'boss' }, 90]
        ])('what they would get: %s', async (_, { round = 60, used = 0, free = '' }: { round?: number; used?: number; free?: string }, minutes) => {
            inTheMiddleOfTheMonth();
            vi.stubEnv('VOICE_UNLIMITED_USERS', free);
            await use(used, { kind: 'INTERVIEW' });
            expect(await told('p1', round)).toEqual({ minutes, again: minutes ? null : new Date('2027-04-01T00:00:00Z') });
            expect(await db.voiceCall.count()).toBe(1);
            expect(got(await interview('p1', 7, round))).toBe(minutes || 'month');
        });

        it('how long a running call still has, also when the rest of the month is used up', async () => {
            inTheMiddleOfTheMonth();
            await use(3960, { kind: 'INTERVIEW' });
            const calls = [await interview('boss'), await interview('cand')];
            pass(5.5);
            expect(await told('extra')).toEqual({ minutes: 14, again: null });
            await noteVoiceCall(idOf(calls[0]!), 'boss', true);
            expect(await told('boss')).toEqual({ minutes: 14, again: null });
        });
    });

    it('people without a limit take nothing from others, and their calls end too', async () => {
        inTheMiddleOfTheMonth();
        vi.stubEnv('VOICE_UNLIMITED_USERS', ' boss , somebody');
        await use(4000);
        expect(got(await practise('boss'))).toBe(120);
        expect(got(await practise('me'))).toBe('month');
        expect([got(await interview('boss')), got(await interview('cand'))]).toEqual([90, 90]);
        expect(got(await interview('cand', 8, 60, 'p1'))).toBe('month');
        goTo(Date.parse('2027-04-01T00:00:00Z'));
        expect(got(await practise('me'))).toBe(45);
    });

    it('a new month begins with all minutes, and the old rows go', async () => {
        inTheMiddleOfTheMonth();
        await use(4000);
        goTo(Date.parse('2027-03-31T23:50:00Z'));
        vi.stubEnv('VOICE_UNLIMITED_USERS', 'boss');
        await practise('boss');
        goTo(Date.parse('2027-04-01T00:05:00Z'));
        await forgetOldVoiceCalls();
        expect((await db.voiceCall.findMany()).map(call => call.userId)).toEqual(['boss']); // still running
        expect(got(await interview('p1', 9, 60, 'p1'))).toBe(90);
    });

    it('a deleted account cannot start, and what it used still counts', async () => {
        const call = await practise('p1');
        pass(45);
        await db.user.update({ where: { id: 'p1' }, data: { password: 'deleted-account' } });
        await db.voiceCall.updateMany({ where: { userId: 'p1' }, data: { userId: null, roomId: null } });
        await expect(practise('p1')).rejects.toThrow('deleted');
        expect(idOf(call)).toBeTruthy();
        await practise('p2', 2);
        expect(got(await practise('p3', 3))).toBe(6);
    });
});
