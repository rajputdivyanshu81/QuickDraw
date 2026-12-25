import { expect, it, vi } from 'vitest';
import { candidatePhase, canControlInterview, interviewMode, loadCandidatePhase, workLocksAt } from './interview-access';

it.each([
    ['OWNER', true], ['INTERVIEWER', true], ['CANDIDATE', false], ['GUEST', false]
] as const)('%s may control the interview: %s', (role, allowed) => {
    expect(canControlInterview(role)).toBe(allowed);
});

it('tells company interviews from solo practice', () => {
    expect(interviewMode('PRIVATE')).toBe('company');
    expect(interviewMode('LINK')).toBe('solo');
});

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const ago = (ms: number) => new Date(Date.now() - ms);
it.each([
    ['not started', null, null, null, 'waiting'],
    ['running', ago(HOUR), ago(-MINUTE), null, 'open'],
    ['finished a second ago', ago(HOUR), null, ago(1000), 'open'],
    ['finished', ago(HOUR), null, ago(MINUTE), 'finished'],
    ['finished 14 minutes ago', ago(HOUR), null, ago(14 * MINUTE), 'finished'],
    ['finished 16 minutes ago', ago(HOUR), null, ago(16 * MINUTE), 'closed'],
    ['never finished', ago(25 * HOUR), ago(24.5 * HOUR), null, 'closed'],
    ['old, with a new stage started now', ago(100 * HOUR), ago(-MINUTE), null, 'open']
] as const)('%s: a candidate sees the right phase', (_, startedAt, stageEndsAt, endedAt, phase) => {
    expect(candidatePhase('CANDIDATE', { startedAt, stageEndsAt, endedAt })).toBe(phase);
    for (const role of ['OWNER', 'INTERVIEWER', 'GUEST'] as const) {
        expect(candidatePhase(role, { startedAt, stageEndsAt, endedAt })).toBe('open');
    }
});

it('has no lock time before the start', () => {
    expect(workLocksAt({ startedAt: null, stageEndsAt: null, endedAt: null })).toBeNull();
});

it('asks the database only about candidates', async () => {
    const findUnique = vi.fn(async () => ({ startedAt: null, stageEndsAt: null, endedAt: null }));
    const db = { interview: { findUnique } } as any;
    expect(await loadCandidatePhase(db, 'OWNER', 1)).toBe('open');
    expect(findUnique).not.toHaveBeenCalled();
    expect(await loadCandidatePhase(db, 'CANDIDATE', 1)).toBe('waiting');
});
