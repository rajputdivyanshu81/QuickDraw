import { expect, it } from 'vitest';
import { DSA_PROBLEMS } from '@/config/dsa-problems';
import { LLD_PROBLEMS } from '@/config/lld-problems';
import { SYSTEM_DESIGN_PROBLEMS } from '@/config/problems';
import { LIMITS } from './ai-workspace';
import { interviewProblem, problemToText, shownProblem } from './problem-text';

const own = { title: 'Locker', difficulty: 'Easy', description: 'Store a parcel.\nGive it back.', requirements: ['Codes run out'], constraints: [] } as const;

it('has what people read, for every built-in problem, and fits into the message', () => {
    for (const problem of SYSTEM_DESIGN_PROBLEMS) {
        const text = problemToText('hld', problem.id);
        for (const part of [problem.title, problem.description, ...problem.functionalRequirements, ...problem.nonFunctionalRequirements, ...problem.scaleEstimations]) expect(text).toContain(part);
        expect(text.length, problem.id).toBeLessThanOrEqual(LIMITS.problem);
    }
    for (const problem of LLD_PROBLEMS) {
        const text = problemToText('lld', problem.id);
        for (const part of [problem.title, problem.description, ...problem.requirements, ...problem.constraints]) expect(text).toContain(part);
        expect(text.length, problem.id).toBeLessThanOrEqual(LIMITS.problem);
    }
    for (const problem of DSA_PROBLEMS) {
        const text = problemToText('dsa', problem.id);
        for (const part of [problem.title, problem.description, ...problem.constraints, ...problem.examples.map((e) => e.input)]) expect(text).toContain(part);
        expect(text.length, problem.id).toBeLessThanOrEqual(LIMITS.problem);
    }
    expect(problemToText('hld', 'elevator')).toBe('');
});

it('is easy to read', () => {
    expect(problemToText('hld', 'tinyurl')).toMatch(/^Design a URL Shortener.* \(Easy\)\n[^\n]+\nFunctional requirements:\n- /);
    expect(problemToText('dsa', 'two-sum')).toMatch(/\nExample 1: input nums = \[4, 9, 1, 6\], target = 7, output .+\. .+\n/);
});

it('takes the question of the interview, with the new requirements on their own', () => {
    expect(interviewProblem('LLD', { problemId: 'own-question', question: { ...own, requirements: [...own.requirements], constraints: [] }, followUps: ['Two\nsizes', 'A fee'] }))
        .toEqual({ id: 'own-question', text: 'Locker (Easy)\nStore a parcel.\nGive it back.\nRequirements:\n- Codes run out', added: 'Two sizes\nA fee' });
    expect(interviewProblem('LLD', { problemId: 'elevator', question: null, followUps: [] })).toEqual({ id: 'elevator', text: problemToText('lld', 'elevator'), added: '' });
    expect(interviewProblem('HLD', { problemId: 'tinyurl', question: null, followUps: [] })!.text).toContain('Assumed scale:');
    expect(interviewProblem('LLD', { problemId: null, question: null, followUps: [] })).toBeNull();
    expect(shownProblem({ screen: 'dsa', problemId: 'two-sum' })).toEqual({ id: 'two-sum', text: problemToText('dsa', 'two-sum'), added: '' });
    expect(shownProblem(null)).toBeNull();
});
