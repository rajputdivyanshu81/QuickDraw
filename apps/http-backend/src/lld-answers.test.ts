import { describe, expect, it } from 'vitest';
import { LLD_PROBLEMS } from '../../excelidraw-frontend/config/lld-problems.ts';
// '.ts' is needed: src/ can also hold old compiled .js files
import {
    ALTERNATIVE_DESIGNS_ARE_VALID,
    LLD_PROBLEM_IDS,
    RUBRIC_ITEMS,
    getLldAnswer,
    getRevealedFollowUps,
    isLldProblemId,
} from './lld-answers.ts';

/** Every string anywhere inside a value. */
function strings(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    return value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
}

it('has an answer for every public brief, and no others', () => {
    expect([...LLD_PROBLEM_IDS].sort()).toEqual(LLD_PROBLEMS.map((p) => p.id).sort());
});

describe.each(LLD_PROBLEM_IDS)('%s', (id) => {
    const answer = getLldAnswer(id)!;

    it('fills in weak and strong work for every rubric item', () => {
        expect(Object.keys(answer.rubric).sort()).toEqual([...RUBRIC_ITEMS].sort());
        for (const item of RUBRIC_ITEMS) {
            expect(answer.rubric[item].weak.trim(), `${item} weak`).not.toBe('');
            expect(answer.rubric[item].strong.trim(), `${item} strong`).not.toBe('');
        }
    });

    it('has every section, with no blank text', () => {
        expect(answer.clarifications.length).toBeGreaterThan(0);
        expect(answer.entities.length).toBeGreaterThan(0);
        expect(answer.relationships.length).toBeGreaterThan(0);
        expect(answer.patterns.length).toBeGreaterThan(0);
        expect(answer.commonMistakes.length).toBeGreaterThan(0);
        expect([2, 3]).toContain(answer.followUps.length);
        expect(strings(answer).filter((s) => !s.trim())).toEqual([]);
    });

    it('says that other designs are valid', () => {
        expect(answer.alternativeDesigns).toContain(ALTERNATIVE_DESIGNS_ARE_VALID);
    });

    it('only relates entities it lists', () => {
        const names = answer.entities.map((e) => e.name);
        expect(new Set(names).size).toBe(names.length);
        for (const { from, to } of answer.relationships) {
            expect(names).toContain(from);
            expect(names).toContain(to);
        }
    });

    it('does not name its classes in the public brief', () => {
        const brief = strings(LLD_PROBLEMS.find((p) => p.id === id)).join(' ');
        // Single words such as "Floor" are ordinary English, so only compound names count as a leak.
        const compound = answer.entities.map((e) => e.name).filter((n) => /[a-z][A-Z]/.test(n));
        expect(compound.filter((n) => brief.includes(n))).toEqual([]);
        expect(brief).not.toMatch(/\b(class|interface|strategy|factory|singleton|observer|decorator|pattern)\b/i);
    });
});

it.each(['tinyurl', '', 'constructor', '__proto__', 'Parking-Lot'])('returns nothing for the unknown id "%s"', (id) => {
    expect(isLldProblemId(id)).toBe(false);
    expect(getLldAnswer(id)).toBeUndefined();
    expect(getRevealedFollowUps(id, 3)).toEqual([]);
});

it('reveals follow-up prompts in order, without what to look for', () => {
    const [first, second] = getLldAnswer('parking-lot')!.followUps;
    expect(getRevealedFollowUps('parking-lot', 0)).toEqual([]);
    expect(getRevealedFollowUps('parking-lot', -1)).toEqual([]);
    expect(getRevealedFollowUps('parking-lot', 1)).toEqual([first!.prompt]);
    expect(getRevealedFollowUps('parking-lot', 2)).toEqual([first!.prompt, second!.prompt]);
});
