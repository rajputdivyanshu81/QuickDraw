import { describe, expect, it } from 'vitest';
import type { CallInfo } from '@repo/common/call';
import type { LiveInterview, Member } from '@/lib/interviews-api';
import {
    candidateName, connectionText, deviceProblem, deviceText, firstScreen, gateFor, initials, openingTime, readDevices, readDock, readExternal, readPeople,
    saveDevices, saveDock, saveExternal, startedText, waitUntilOpen
} from './call-logic';

const info = (change: Partial<CallInfo> = {}): CallInfo => ({ available: true, host: false, opensAt: null, closed: false, ...change });
const interview = (change: Partial<LiveInterview> = {}) => ({ mode: 'company', endedAt: null, cancelledAt: null, ...change }) as LiveInterview;
const screen = (change: Partial<Parameters<typeof firstScreen>[0]> = {}) =>
    firstScreen({ interview: interview(), refused: false, info: info(), people: 0, ...change });

describe('the first screen', () => {
    it('is the board in ordinary and practice rooms, without waiting for the video service', () => {
        expect(screen({ interview: null, refused: true, info: null })).toBe('board');
        expect(screen({ interview: interview({ mode: 'solo' }), info: null })).toBe('board');
    });

    it('waits until it is known what kind of room this is', () => {
        expect(screen({ interview: null })).toBe('loading');
        expect(screen({ info: null })).toBe('loading');
    });

    it('is the lobby in a company interview, also for early and cancelled ones', () => {
        expect(screen()).toBe('lobby');
        expect(screen({ info: info({ host: true }) })).toBe('lobby');
        expect(screen({ info: info({ opensAt: '2030-01-01T10:00:00Z' }) })).toBe('lobby');
        expect(screen({ interview: interview({ cancelledAt: '2026-01-01', endedAt: '2026-01-01' }), info: info({ closed: true }) })).toBe('lobby');
    });

    it('is the board when the server has no video', () => {
        expect(screen({ info: info({ available: false }) })).toBe('board');
    });

    it('is the board after the interview, unless a call is still open', () => {
        const over = interview({ endedAt: '2026-01-01' });
        expect(screen({ interview: over, info: info({ closed: true }) })).toBe('board');
        expect(screen({ interview: over, info: info({ host: true }) })).toBe('board');
        expect(screen({ interview: over, people: 1 })).toBe('lobby');
    });
});

describe('who may join', () => {
    it('hosts always, except in a cancelled interview', () => {
        expect(gateFor(info({ host: true, closed: true }), interview())).toBe('open');
        expect(gateFor(info({ host: true }), interview({ cancelledAt: '2026-01-01' }))).toBe('cancelled');
    });

    it('others when the server says so', () => {
        expect(gateFor(info(), null)).toBe('open');
        expect(gateFor(info({ opensAt: '2030-01-01T10:00:00Z' }), interview())).toBe('early');
        expect(gateFor(info({ closed: true }), interview({ endedAt: '2026-01-01' }))).toBe('ended');
    });

    it('asks again when it opens, but never in a tight loop or too far ahead', () => {
        const now = Date.parse('2030-01-01T10:00:00Z');
        expect(waitUntilOpen('2030-01-01T10:10:00Z', now)).toBe(600_000);
        expect(waitUntilOpen('2030-01-01T09:59:59Z', now)).toBe(5_000);
        expect(waitUntilOpen('2031-01-01T10:00:00Z', now)).toBe(3_600_000);
    });
});

describe('names and times', () => {
    it('does not say that nobody joined before that is known', () => {
        expect(candidateName(undefined)).toBe(undefined);
        expect(candidateName([{ userId: '1', name: 'Ada', role: 'OWNER' }] as Member[])).toBe(null);
        expect(candidateName([{ userId: '2', name: 'Linus', role: 'CANDIDATE' }] as Member[])).toBe('Linus');
        expect(candidateName([{ userId: '2', name: null, role: 'CANDIDATE' }] as Member[])).toBe('Your candidate');
    });

    it('leaves out the day when it is today', () => {
        const now = new Date(2030, 0, 1, 9, 0).getTime();
        expect(openingTime(new Date(2030, 0, 1, 10, 0).toISOString(), now)).not.toMatch(/January/i);
        expect(openingTime(new Date(2030, 0, 2, 10, 0).toISOString(), now)).toContain('2');
    });

    it('makes initials from any name', () => {
        expect(['Ada Lovelace', 'grace', ' Ana María  de Souza ', ''].map(initials)).toEqual(['AL', 'G', 'AS', '?']);
    });

    it('says who is in the call', () => {
        expect(startedText(['Ada'])).toBe('Ada started a call');
        expect(startedText(['Ada', 'Bo'])).toBe('Ada and Bo are in a call');
        expect(startedText(['Ada', 'Bo', 'Cy'])).toBe('Ada and 2 others are in a call');
    });

    it('reads call_people and nothing else, with everyone once', () => {
        expect(readPeople({ type: 'chat' })).toBe(null);
        expect(readPeople(null)).toBe(null);
        expect(readPeople({ type: 'call_people', people: [{ userId: 'a', name: 'Ada' }, { userId: 'a', name: 'Ada' }, { userId: 'b', name: '' }, null] }))
            .toEqual([{ userId: 'a', name: 'Ada' }, { userId: 'b', name: 'Someone' }]);
    });
});

describe('what the browser remembers', () => {
    const memory = () => {
        const data = new Map<string, string>();
        return () => ({
            getItem: (key: string) => data.get(key) ?? null,
            setItem: (key: string, value: string) => void data.set(key, value),
            removeItem: (key: string) => void data.delete(key)
        });
    };
    const blocked = () => { throw new Error('blocked'); };

    it('keeps the devices', () => {
        const store = memory();
        expect(readDevices(store)).toMatchObject({ camera: true, mic: true, cameraId: undefined });
        const choice = { camera: false, mic: true, cameraId: 'c1', micId: undefined, speakerId: 's1' };
        saveDevices(choice, store);
        expect(readDevices(store)).toEqual(choice);
    });

    it('survives blocked storage and values that are not ours', () => {
        expect(readDevices(blocked)).toMatchObject({ camera: true, mic: true });
        expect(() => saveDevices({ camera: true, mic: true }, blocked)).not.toThrow();
        for (const value of ['nonsense', 'null', '{"camera":"x","cameraId":5}']) {
            const store = memory();
            store().setItem('qd-call-devices', value);
            expect(readDevices(store)).toMatchObject({ camera: true, mic: true, cameraId: undefined });
        }
    });

    it('keeps where the videos are, and who came without our video, for each room', () => {
        const store = memory();
        expect(readDock(store)).toBe('right');
        saveDock('hidden', store);
        expect(readDock(store)).toBe('hidden');
        saveExternal('1', true, store);
        expect([readExternal('1', store), readExternal('2', store)]).toEqual([true, false]);
        saveExternal('1', false, store);
        expect(readExternal('1', store)).toBe(false);
    });
});

describe('problems', () => {
    const named = (name: string) => Object.assign(new Error('Technical words'), { name });

    it('tells blocked, missing and busy devices apart', () => {
        expect(['NotAllowedError', 'NotFoundError', 'NotReadableError', 'TypeError'].map((n) => deviceProblem(named(n))))
            .toEqual(['blocked', 'missing', 'busy', 'failed']);
        expect(deviceProblem(undefined)).toBe('failed');
        expect(deviceProblem(new Error('Permission was not granted previously, and prompting again is not allowed'))).toBe('blocked');
        expect(deviceText('microphone', 'busy')).toContain('in use by another app');
    });

    it('speaks up only while the call is not connected', () => {
        expect(connectionText('joined')).toBe(null);
        expect(connectionText('offline')).toContain('offline');
        expect(connectionText('reconnecting')).toContain('Reconnecting');
        expect(connectionText('joining')).toContain('Reconnecting');
    });
});
