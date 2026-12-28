import { describe, expect, it } from 'vitest';
import type { Shape } from '../draw/shapes';
import { LIMITS, boardPrint, packWork, type Work } from './ai-workspace';

const NOTHING: Work = { round: null, stage: null, notes: null, code: '', openFile: null, problem: null };
const SIGNS = { activity: 0, inCall: false };
const NOW = Date.parse('2027-01-01T10:00:00Z');
const pack = (work: Partial<Work> = {}, diagram = '', signs = SIGNS, now = NOW) => JSON.parse(packWork({ ...NOTHING, ...work }, diagram, signs, now).text);
const same = (work: Partial<Work>, now = NOW, signs = SIGNS) => packWork({ ...NOTHING, ...work }, '', signs, now).same;
const CUT = '\n(the rest is left out)';

it('says what the agent has to know, also when there is nothing', () => {
    expect(pack()).toEqual({ round: null, stage: null, diagram: '', code: '', notes: null, problem: null, activity: 0, inCall: false });
    const problem = { id: 'elevator', text: 'Lift', added: 'Two lifts' };
    expect(pack({ round: 'lld', notes: 'fast', problem }, 'Classes:', { activity: 4, inCall: true }))
        .toEqual({ round: 'lld', stage: null, diagram: 'Classes:', code: '', notes: 'fast', problem, activity: 4, inCall: true });
});

it('works out the time that is left when it is sent, and time alone is no change', () => {
    const stage = { name: 'Code', stageEndsAt: '2027-01-01T10:05:00Z', pausedSeconds: null, offset: 60_000 };
    expect(pack({ stage }).stage).toEqual({ name: 'Code', secondsLeft: 240, paused: false });
    expect(pack({ stage: { ...stage, stageEndsAt: null, pausedSeconds: 90 } }).stage).toEqual({ name: 'Code', secondsLeft: 90, paused: true });
    expect(pack({ stage: { ...stage, stageEndsAt: null } }).stage).toEqual({ name: 'Code', secondsLeft: null, paused: false });

    expect(same({ stage: { ...stage, offset: 61_003 } }, NOW + 100_000)).toBe(same({ stage }));
    expect(same({ stage: { ...stage, stageEndsAt: '2027-01-01T10:10:00Z' } })).not.toBe(same({ stage }));
    expect(same({ stage: { ...stage, name: 'Extend' } })).not.toBe(same({ stage }));
    expect(same({}, NOW, { activity: 1, inCall: false })).not.toBe(same({}));
});

it('knows a board again that only moved on the screen, without the long parts', () => {
    const board: Shape[] = [
        { type: 'rect', id: 'a', x: 0, y: 0, width: 9, height: 9, label: 'API' },
        { type: 'pencil', id: 'b', points: [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 9 }] },
        { type: 'image', id: 'c', data: `data:image/png;base64,${'x'.repeat(5_000)}`, x: 0, y: 0, width: 9, height: 9 }
    ];
    const print = boardPrint(board);
    expect(boardPrint(structuredClone(board))).toBe(print);
    expect(print.length).toBeLessThan(500);
    const [box, line, picture] = board as [Shape, Extract<Shape, { type: 'pencil' }>, Shape];
    const others: Shape[][] = [
        [{ ...box, color: 'red' }, line, picture],
        [box, { ...line, points: line.points.map(({ x, y }) => ({ x: x + 1, y })) }, picture],
        // Made wider, and both ends stay where they were
        [box, { ...line, points: [{ x: 0, y: 0 }, { x: 7, y: 5 }, { x: 0, y: 9 }] }, picture],
        [box, line, { ...picture, width: 10 } as Shape],
        [line, box, picture],
        [box, line]
    ];
    expect(new Set([print, ...others.map(boardPrint)]).size).toBe(others.length + 1);
    expect(boardPrint([])).toBe('');
});

describe('limits', () => {
    it('cuts the notes first and then the board, and always says so', () => {
        const long = 'x'.repeat(20_000), problem = { id: null, text: long, added: long };
        const all = pack({ code: long, notes: long, problem }, long);
        expect(all.code).toHaveLength(LIMITS.code);
        expect(all.problem.added).toHaveLength(LIMITS.added);
        expect(all.problem.text).toHaveLength(LIMITS.problem - LIMITS.added);
        expect(all.diagram).toHaveLength(LIMITS.together - LIMITS.code - LIMITS.problem);
        expect(all.notes).toBe(CUT);
        for (const text of [all.code, all.diagram, all.problem.text, all.problem.added]) expect(text.endsWith(CUT)).toBe(true);
        expect(pack({ notes: long }, long).notes).toHaveLength(LIMITS.notes);
        expect(pack({ notes: 'short' }, 'x'.repeat(LIMITS.diagram))).toMatchObject({ notes: 'short', diagram: 'x'.repeat(LIMITS.diagram) });
    });

    it('puts the open file first, so that it is not what gets cut', () => {
        const code = `// File: A.java\n${'a'.repeat(9_000)}\n\n// File: AB.java\nclass AB {\n\n}\n\n// File: B.java\nclass B {}`;
        expect(pack({ code, openFile: 'AB.java' }).code).toMatch(/^\/\/ File: AB\.java\nclass AB \{\n\n\}\n\n\/\/ File: A\.java\naaa/);
        expect(pack({ code, openFile: 'B.java' }).code).toMatch(/^\/\/ File: B\.java\nclass B \{\}\n\n\/\/ File: A\.java\n/);
        for (const openFile of ['A.java', 'untouched.java', null]) expect(pack({ code, openFile }).code.slice(0, 15)).toBe('// File: A.java');
    });
});
