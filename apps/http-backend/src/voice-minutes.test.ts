/**
 * How the voice minutes are counted, and that nobody else has a limit. The database decides who may start, so this needs a
 * real PostgreSQL. It is skipped without VOICE_TEST_DATABASE_URL, a database that may be emptied.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const DATABASE = process.env.VOICE_TEST_DATABASE_URL;
const livekit = vi.hoisted(() => ({ isInVoice: vi.fn(), takeOutOfVoice: vi.fn() }));
vi.mock('./ai-interviewer.js', () => livekit);
if (DATABASE) process.env.DATABASE_URL = DATABASE;

const { closeSilentCalls, forgetOldVoiceCalls, noMinutesUntil, noteVoiceCall, startVoiceCall } = await import('./voice-minutes.ts');
const { prismaClient: db } = await import('@repo/db/client');

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const FIRST = Date.parse('2027-03-10T00:00:00Z'), NEXT_MONTH = new Date('2027-04-01T00:00:00Z');
/** The whole time of a call. Only a forgotten one gets there. */
const WHOLE = 240;
const goTo = (at: number) => { vi.setSystemTime(at); };
const pass = (minutes: number) => goTo(Date.now() + minutes * MINUTE);

describe.skipIf(!DATABASE)('voice calls in the database', () => {
    const people = Array.from({ length: 30 }, (_, i) => `p${i}`);
    beforeAll(async () => { await db.$connect(); }, 60_000);
    afterAll(() => db.$disconnect());
    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        goTo(FIRST);
        vi.resetAllMocks();
        livekit.isInVoice.mockResolvedValue(false);
        livekit.takeOutOfVoice.mockResolvedValue(undefined);
        vi.stubEnv('VOICE_MINUTES_PER_MONTH', '');
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await db.$executeRawUnsafe('TRUNCATE "User", "VoiceCall" CASCADE');
        await db.user.createMany({ data: ['boss', 'cand', 'me', ...people].map(id => ({ id, email: `${id}@test.dev`, password: '', name: id })) });
    });
    afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

    const practise = (userId: string, roomId: number | null = 1) => startVoiceCall({ userId, roomId, isInterview: false });
    const interview = (userId: string, roomId = 7) => startVoiceCall({ userId, roomId, isInterview: true });
    /** How many minutes somebody can stay, or that there are none. */
    const got = (call: Awaited<ReturnType<typeof startVoiceCall>>) => 'again' in call ? 'none' : Math.round((call.endsAt.getTime() - Date.now()) / MINUTE);
    const idOf = (call: Awaited<ReturnType<typeof startVoiceCall>>) => (call as { id: string }).id;
    const usedIn = async (call: Awaited<ReturnType<typeof startVoiceCall>>) => (await db.voiceCall.findUnique({ where: { id: idOf(call) } }))!.minutes;
    /** Used at some time before. */
    const use = (minutes: number, startedAt = new Date(Date.now() - DAY), data: object = {}) =>
        db.voiceCall.create({ data: { startedAt, seenAt: startedAt, endsAt: startedAt, endedAt: startedAt, minutes, ...data } });

    describe('nobody has a limit', () => {
        it('thirty people who practise at the same moment all get in', async () => {
            expect((await Promise.all(people.map((id, i) => practise(id, i + 1)))).map(got)).toEqual(people.map(() => WHOLE));
        });

        it('one person can practise the whole day', async () => {
            for (let round = 1; round <= 14; round++) {
                const call = await practise('me');
                expect(got(call)).toBe(WHOLE);
                pass(95); // longer than the longest round
                expect(await noteVoiceCall(idOf(call), 'me', round % 2 === 0)).toMatchObject({ roomId: 1 });
            }
        });

        it('in an interview everybody gets the whole time, also who comes late or again', async () => {
            await interview('boss');
            pass(230);
            expect(got(await interview('cand'))).toBe(WHOLE);
            pass(230);
            expect(got(await interview('cand'))).toBe(WHOLE);
            expect(livekit.takeOutOfVoice).not.toHaveBeenCalled();
        });

        it('a month with very many minutes changes nothing', async () => {
            await use(1_000_000);
            expect([got(await practise('me')), got(await interview('boss')), await noMinutesUntil({ userId: 'boss', roomId: 9, isInterview: true })]).toEqual([WHOLE, WHOLE, null]);
        });
    });

    it('counts what was used, more with each sign', async () => {
        const call = await practise('me');
        expect(await usedIn(call)).toBe(1);
        for (const minutes of [1, 2, 3]) {
            pass(1);
            await noteVoiceCall(idOf(call), 'me', false);
            expect(await usedIn(call)).toBe(minutes);
        }
        pass(0.5);
        await noteVoiceCall(idOf(call), 'me', true);
        expect(await usedIn(call)).toBe(4);
        pass(1);
        expect(await noteVoiceCall(idOf(call), 'me', false)).toBeNull();
        expect(await usedIn(call)).toBe(4);
    });

    it('a call that everybody forgot ends', async () => {
        const call = await practise('me');
        pass(WHOLE);
        expect(await noteVoiceCall(idOf(call), 'me', false)).toBeNull();
        expect(got(await practise('me'))).toBe(WHOLE);
    });

    it('a tab that was closed without a word costs what was used', async () => {
        const call = await practise('me');
        pass(1);
        await noteVoiceCall(idOf(call), 'me', false);
        pass(20);
        expect(await closeSilentCalls()).toBe(true);
        expect(livekit.isInVoice).toHaveBeenCalledExactlyOnceWith('me', 1);
        expect(await db.voiceCall.findUnique({ where: { id: idOf(call) } })).toMatchObject({ minutes: 2, endedAt: new Date(FIRST + 2 * MINUTE) });
        expect(await closeSilentCalls()).toBe(false);
    });

    it('silence is not a way to get minutes for nothing', async () => {
        const call = await practise('me');
        livekit.isInVoice.mockResolvedValue(true);
        for (let i = 0; i < 10; i++) { pass(4); expect(await closeSilentCalls()).toBe(true); }
        expect(await db.voiceCall.findUnique({ where: { id: idOf(call) } })).toMatchObject({ minutes: 40, endedAt: null });
    });

    it('nobody loses their call while LiveKit or our own server is away', async () => {
        const call = await practise('me');
        pass(10);
        livekit.isInVoice.mockRejectedValue(new Error('down'));
        expect(await closeSilentCalls()).toBe(true);
        expect(await noteVoiceCall(idOf(call), 'me', false)).toMatchObject({ roomId: 1 });
    });

    it('two starts of the same person at once leave one call', async () => {
        // Many times, because it depends on the moment
        for (let i = 0; i < 20; i++) {
            expect((await Promise.all([practise('me'), practise('me')])).map(got)).toEqual([WHOLE, WHOLE]);
            expect(await db.voiceCall.count({ where: { userId: 'me', endedAt: null } })).toBe(1);
        }
    });

    it('a start in another room ends the first call there, and only then', async () => {
        await practise('me', 1);
        await practise('me', 1);
        expect(livekit.takeOutOfVoice).not.toHaveBeenCalled(); // a reload: LiveKit replaces the connection itself
        livekit.takeOutOfVoice.mockRejectedValueOnce(new Error('down'));
        await expect(practise('me', 2)).rejects.toMatchObject({ status: 502 });
        expect(await db.voiceCall.count({ where: { userId: 'me', endedAt: null, roomId: 1 } })).toBe(1);
        await practise('me', 2);
        expect(livekit.takeOutOfVoice).toHaveBeenLastCalledWith('me', 1);
        await practise('me', null);
        expect(livekit.takeOutOfVoice).toHaveBeenLastCalledWith('me', 2);
        expect(await db.voiceCall.count({ where: { userId: 'me', endedAt: null } })).toBe(1);
    });

    it('nobody can speak for the call of somebody else', async () => {
        const call = await practise('me');
        expect(await noteVoiceCall(idOf(call), 'p1', true)).toBeNull();
        expect(await db.voiceCall.count({ where: { endedAt: null } })).toBe(1);
    });

    describe('when the LiveKit plan has 5000 minutes a month', () => {
        beforeEach(() => { vi.stubEnv('VOICE_MINUTES_PER_MONTH', '5000'); });

        it.each([[3749, WHOLE, WHOLE], [3750, 'none', WHOLE], [4999, 'none', WHOLE], [5000, 'none', 'none']])(
            'after %i of them practice gets %s and a new interview %s', async (used, forPractice, forInterviews) => {
                await use(used);
                const until = (isInterview: boolean) => noMinutesUntil({ userId: 'boss', roomId: 9, isInterview });
                expect([await until(false), await until(true)]).toEqual([forPractice, forInterviews].map(left => left === 'none' ? NEXT_MONTH : null));
                expect([got(await practise('me')), got(await interview('boss'))]).toEqual([forPractice, forInterviews]);
            });

        it('an interview that began goes on: with the candidate, after a reload, and for who listens in', async () => {
            await use(4999);
            const first = await interview('boss');
            pass(2);
            await noteVoiceCall(idOf(first), 'boss', false); // now all of them are used up
            expect((await Promise.all(['cand', 'p1'].map(id => interview(id)))).map(got)).toEqual([WHOLE, WHOLE]);
            pass(60);
            expect([got(await interview('cand')), got(await interview('boss'))]).toEqual([WHOLE, WHOLE]);
            expect(await noMinutesUntil({ userId: 'p2', roomId: 7, isInterview: true })).toBeNull();
            expect(await interview('p2', 8)).toEqual({ again: NEXT_MONTH });
        });

        it('practice goes on after a reload too, and only there', async () => {
            const [withRoom, without] = [await practise('me', 1), await practise('p1', null)];
            await use(3750);
            pass(5);
            expect([got(await practise('me', 1)), got(await practise('p1', null))]).toEqual([WHOLE, WHOLE]);
            expect([got(await practise('p2', 2)), got(await practise('p3', null))]).toEqual(['none', 'none']);
            expect([idOf(withRoom), idOf(without)]).not.toContain(undefined);
        });

        it('a month begins at midnight in UTC, whatever clock the database has', async () => {
            goTo(Date.parse('2027-04-01T00:00:30Z'));
            await use(9000, new Date('2027-03-31T23:59:59Z'));
            await use(3000, new Date('2027-04-01T00:00:00Z'));
            expect(got(await practise('me'))).toBe(WHOLE);
            await use(750, new Date('2027-04-01T00:00:00Z'));
            expect(await practise('p1', 2)).toEqual({ again: new Date('2027-05-01T00:00:00Z') });
        });

        it.each([['0', 'none'], ['', WHOLE], ['many', WHOLE], ['-5', WHOLE]])('the setting "%s" means: %s', async (text, expected) => {
            vi.stubEnv('VOICE_MINUTES_PER_MONTH', text);
            await use(5000);
            expect(got(await interview('boss'))).toBe(expected);
        });
    });

    it('the rows of old months go, but not those of calls that still run', async () => {
        await use(4000);
        goTo(Date.parse('2027-03-31T23:50:00Z'));
        await practise('boss');
        goTo(Date.parse('2027-04-01T00:05:00Z'));
        await forgetOldVoiceCalls();
        expect((await db.voiceCall.findMany()).map(call => call.userId)).toEqual(['boss']);
    });

    it('a deleted account cannot start, and what it used still counts', async () => {
        vi.stubEnv('VOICE_MINUTES_PER_MONTH', '50');
        const call = await practise('p1');
        pass(45);
        await noteVoiceCall(idOf(call), 'p1', true);
        await db.user.update({ where: { id: 'p1' }, data: { password: 'deleted-account' } });
        await db.voiceCall.updateMany({ where: { userId: 'p1' }, data: { userId: null, roomId: null } });
        await expect(practise('p1')).rejects.toThrow('deleted');
        expect(got(await practise('p2', 2))).toBe('none');
    });
});
