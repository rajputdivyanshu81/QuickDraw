import { expect, it } from 'vitest';
import { canControlInterview, interviewMode } from './interview-access';

it.each([
    ['OWNER', true], ['INTERVIEWER', true], ['CANDIDATE', false], ['GUEST', false]
] as const)('%s may control the interview: %s', (role, allowed) => {
    expect(canControlInterview(role)).toBe(allowed);
});

it('tells company interviews from solo practice', () => {
    expect(interviewMode('PRIVATE')).toBe('company');
    expect(interviewMode('LINK')).toBe('solo');
});
