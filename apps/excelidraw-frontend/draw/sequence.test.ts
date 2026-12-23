import { describe, expect, it, vi } from 'vitest';
import type { Box } from './shapes';
import {
    MAX_PARTICIPANTS, MAX_PARTICIPANT_LENGTH, MAX_SEQUENCE_CHARS, MAX_STEPS, MAX_STEP_TEXT,
    layoutSequence, parseSequence, sequenceBox, sequenceToText, suggestions, type SequenceShape
} from './sequence';
import { drawSequence } from './sequence-render';

const PARKING = [
    'Gate -> ParkingLot: park(car)',
    'ParkingLot -> Spot: assign(car) => spot is taken',
    'ParkingLot --> Gate: ticket'
].join('\n');
const shape = (text: string, extra: Partial<SequenceShape> = {}): SequenceShape =>
    ({ type: 'sequence', title: 'A car parks', text, x: 0, y: 0, ...extra });

describe('reading the lines', () => {
    it('reads calls, replies and results', () => {
        expect(parseSequence(PARKING)).toEqual({
            participants: ['Gate', 'ParkingLot', 'Spot'],
            steps: [
                { from: 'Gate', to: 'ParkingLot', label: 'park(car)', result: undefined, reply: false },
                { from: 'ParkingLot', to: 'Spot', label: 'assign(car)', result: 'spot is taken', reply: false },
                { from: 'ParkingLot', to: 'Gate', label: 'ticket', result: undefined, reply: true }
            ],
            problems: []
        });
    });

    it.each([
        ['A->B:go', false], ['  A   ->   B  :   go  ', false], ['A → B: go', false], ['A ->> B: go', false],
        ['A-->B: go', true], ['A -->> B: go', true], ['A —> B: go', true]
    ])('accepts %s', (line, reply) => {
        expect(parseSequence(line).steps).toEqual([{ from: 'A', to: 'B', label: 'go', result: undefined, reply }]);
    });

    it.each([
        ['A -> B', '', undefined],
        ['A -> B:', '', undefined],
        ['A -> B: go =>', 'go', undefined],
        ['A -> B => done: ok', '', 'done: ok'],
        ['A -> B: park(v: Vehicle) => state: FULL', 'park(v: Vehicle)', 'state: FULL'],
        ['A -> B: find(s => s.free) => found', 'find(s => s.free)', 'found'],
        ['A -> B: a -> b', 'a -> b', undefined]
    ])('splits %s', (line, label, result) => {
        expect(parseSequence(line).steps).toEqual([{ from: 'A', to: 'B', label, result, reply: false }]);
    });

    it('skips blank lines and comments, and keeps names with spaces or dashes', () => {
        const { participants, problems } = parseSequence('# plan\r\n\r\n// later\r\nfront-desk -> Parking   Lot: hi\r\nLot -> Lot: check()');
        expect(participants).toEqual(['front-desk', 'Parking Lot', 'Lot']);
        expect(problems).toEqual([]);
    });

    it('reports lines it cannot read and still reads the others', () => {
        const { participants, steps, problems } = parseSequence('Gate\nA -> B: go\n-> B\nGate ->\nX -> Y -> Z\nGate: a -> b');
        expect(steps).toHaveLength(1);
        expect(participants).toEqual(['A', 'B']);
        expect(problems.map(p => p.line)).toEqual([1, 3, 4, 5, 6]);
    });

    it('is not confused by names that JavaScript uses itself', () => {
        expect(parseSequence('constructor -> __proto__: toString').participants).toEqual(['constructor', '__proto__']);
    });

    it('stops at the limits and says so', () => {
        const names = parseSequence(Array.from({ length: MAX_PARTICIPANTS + 2 }, (_, i) => `N${i} -> N${i + 1}`).join('\n'));
        expect(names.participants).toHaveLength(MAX_PARTICIPANTS);
        expect(names.problems.map(p => p.line)).toEqual([12, 13, 14]);

        const steps = parseSequence('A -> B\n'.repeat(MAX_STEPS + 1));
        expect(steps.steps).toHaveLength(MAX_STEPS);
        expect(steps.problems.map(p => p.line)).toEqual([MAX_STEPS + 1]);

        const long = parseSequence(`${'n'.repeat(500)} -> B: ${'x'.repeat(500)} => ${'y'.repeat(500)}`);
        expect(long.participants[0]).toHaveLength(MAX_PARTICIPANT_LENGTH);
        expect(long.steps[0].label).toHaveLength(MAX_STEP_TEXT);
        expect(long.steps[0].result).toHaveLength(MAX_STEP_TEXT);

        expect(parseSequence('#'.repeat(MAX_SEQUENCE_CHARS) + '\nA -> B').steps).toHaveLength(0);
    });
});

const inside = (inner: Box, outer: Box) =>
    inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const overlap = (a: Box, b: Box) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const LONG = 'findNearestFreeSpotForVehicle(vehicle: Vehicle, floor: int)';
const DIAGRAMS: [string, string][] = [
    ['the parking example', PARKING],
    ['a long call to the left', `A -> B\nB -> C\nC -> A: ${LONG} => ${LONG}`],
    ['long results at both ends', `A -> B: go => ${LONG}\nB -> A: back => ${LONG}`],
    ['calls to itself in every column', `A -> B\nA -> A: ${LONG}\nB -> B: ${LONG} => ok`],
    ['one name only', 'Lot -> Lot'],
    ['long names', `${'Abstract'.repeat(5)} -> ${'Factory'.repeat(5)}: x`],
    ['everything at the limit', Array.from({ length: MAX_STEPS }, (_, i) => `N${i % 12} -> N${(i * 5 + 1) % 12}: call${i}() => s${i}`).join('\n')]
];

describe('layout', () => {
    it.each(DIAGRAMS)('keeps text apart and inside the box for %s', (_, text) => {
        const layout = layoutSequence(shape(text, { x: 300, y: -200 }));
        const boxes = [layout.title!, ...layout.heads, ...layout.steps.flatMap(s => [s.label, s.result])].filter(b => b !== null);
        expect(layout.steps.length).toBeGreaterThan(0);
        for (const box of boxes) expect(inside(box, layout), box.text).toBe(true);
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => expect(overlap(a, b), `${a.text} / ${b.text}`).toBe(false)));
        for (const { arrow } of layout.steps) {
            for (const p of arrow) expect(inside({ ...p, width: 0, height: 0 }, layout)).toBe(true);
        }
        for (const line of layout.lifelines) expect(line.bottom).toBeLessThan(layout.y + layout.height);
    });

    it.each(DIAGRAMS)('crosses only the lifelines a step passes over for %s', (_, text) => {
        const { steps, lifelines } = layoutSequence(shape(text));
        const crossed = (box: Box) => lifelines.filter(l => l.x > box.x - 4 && l.x < box.x + box.width + 4).map(l => l.x);
        for (const { arrow, label, result } of steps) {
            const xs = arrow.map(p => p.x);
            const tip = xs[xs.length - 1];
            if (label && arrow.length === 4) expect(crossed(label)).toEqual([]);
            else if (label) for (const x of crossed(label)) expect(x > Math.min(...xs) && x < Math.max(...xs)).toBe(true);
            if (result) expect(crossed(result)).toEqual([tip]);
        }
    });

    it('cuts long text with an ellipsis and never splits an emoji', () => {
        const { steps } = layoutSequence(shape(`A -> B: ${LONG}\nA -> B: ${'🚗'.repeat(80)}`));
        expect(steps[0].label!.text).toMatch(/^findNearest.*…$/);
        expect(steps[1].label!.text).toBe('🚗'.repeat(47) + '…');
    });

    it('follows the shape when it moves, and is not worked out again when nothing changed', () => {
        const s = shape(PARKING);
        const before = layoutSequence(s);
        expect(layoutSequence(s)).toBe(before);
        s.x += 50;
        s.y += 20;
        const after = layoutSequence(s);
        expect(after.heads[0].x).toBe(before.heads[0].x + 50);
        expect(after.steps[1].result!.y).toBe(before.steps[1].result!.y + 20);
        expect(after.width).toBe(before.width);
    });

    it('can still be seen and clicked when empty', () => {
        const box = sequenceBox(shape('', { title: '', x: 5, y: 6 }));
        expect(box).toMatchObject({ x: 5, y: 6 });
        expect(Math.min(box.width, box.height)).toBeGreaterThan(50);
        expect(layoutSequence(shape('half typ')).empty).not.toBeNull();
    });

    it('never throws on junk', () => {
        const pieces = ['->', '-->', '→', ':', '=>', '(', ')', ' ', '\n', '\r', '#', 'A', '🚗', '\u0000', '\t', '__proto__'];
        for (let seed = 1; seed < 400; seed++) {
            const text = Array.from({ length: 60 }, (_, i) => pieces[(seed * (i + 7) * 31 + i * i) % pieces.length]).join('');
            const { x, y, width, height } = layoutSequence(shape(text));
            expect([x, y, width, height].every(Number.isFinite)).toBe(true);
            for (let caret = 0; caret <= text.length; caret += 7) suggestions(text, caret, [{ name: 'A', methods: ['('] }]);
        }
    });
});

describe('suggestions', () => {
    const classes = [
        { name: 'ParkingLot', methods: ['+ park(v: Vehicle): Ticket', '- pay(cb: (ok) => void): void', 'public int count(String kind)', '+ size: int'] },
        { name: 'ParkingSpot', methods: ['+ assign(v: Vehicle)'] },
        { name: 'Payment', methods: [] }
    ];
    /** The caret is where the "|" is. */
    const at = (marked: string) => {
        const caret = marked.indexOf('|');
        const text = marked.replace('|', '');
        return suggestions(text, caret, classes).map(s => ({ ...s, result: text.slice(0, s.from) + s.insert + text.slice(s.to) }));
    };
    const inserts = (marked: string) => at(marked).map(s => s.insert);

    it('offers names on both sides of the arrow', () => {
        expect(inserts('park|')).toEqual(['ParkingLot', 'ParkingSpot']);
        expect(at('Gate -> parkings|: hi')[0].result).toBe('Gate -> ParkingSpot: hi');
        expect(at('A -> B\n  Pay| -> B')[0].result).toBe('A -> B\n  Payment -> B');
        expect(inserts('|\nA -> B')).toEqual(['ParkingLot', 'ParkingSpot', 'Payment', 'A', 'B']);
        expect(inserts('\n|')).toHaveLength(3);
        expect(inserts('|\n')).toHaveLength(3);
    });

    it('offers names already used in other lines, once', () => {
        expect(inserts('Gate -> ParkingLot\nPayment --> G|')).toEqual(['Gate']);
        expect(inserts('Gate -> ParkingLot\nParkingL|')).toEqual(['ParkingLot']);
    });

    it('offers the methods of the class being called, the way they are called', () => {
        expect(inserts('Gate -> ParkingLot: |')).toEqual(['park(v: Vehicle)', 'pay(cb: (ok) => void)', 'count(String kind)', 'size']);
        expect(at('Gate -> parkinglot:pa| => taken')[0]).toMatchObject({
            label: 'park(v: Vehicle): Ticket', result: 'Gate -> parkinglot:park(v: Vehicle) => taken'
        });
    });

    it('ignores a method that is still being written', () => {
        const text = 'A -> Lot: ';
        const lot = [{ name: 'Lot', methods: ['+', '+ park(v: Vehicle)'] }];
        expect(suggestions(text, text.length, lot).map(s => s.insert)).toEqual(['park(v: Vehicle)']);
    });

    it('stays quiet when there is nothing useful to offer', () => {
        for (const marked of [
            'ParkingLot|', 'Gate -|> A', 'Par|king -> A', '# Par|', 'Gate -> Unknown: |',
            'Gate --> ParkingLot: |', 'Gate -> ParkingLot: park(v: Vehicle)|', 'Gate -> ParkingLot: x => p|', 'A -> B => p|'
        ]) expect(inserts(marked), marked).toEqual([]);
    });
});

describe('text for the AI interviewer', () => {
    it('lists the steps in order', () => {
        expect(sequenceToText(shape(PARKING))).toBe([
            'Sequence "A car parks":',
            '1. Gate calls ParkingLot: park(car)',
            '2. ParkingLot calls Spot: assign(car) (then: spot is taken)',
            '3. ParkingLot replies to Gate: ticket'
        ].join('\n'));
        expect(sequenceToText(shape('half typed'))).toBe('');
    });
});

describe('drawing', () => {
    it('leaves the canvas as it was and writes every word', () => {
        const fillText = vi.fn();
        let depth = 0;
        const ctx = new Proxy({} as Record<string, unknown>, {
            get: (target, key: string) => ({
                fillText, save: () => { depth++; }, restore: () => { depth--; }
            } as Record<string, unknown>)[key] ?? target[key] ?? (() => { }),
            set: (target, key: string, value) => { target[key] = value; return true; }
        }) as unknown as CanvasRenderingContext2D;
        drawSequence(ctx, shape(PARKING), '#ffffff');
        expect(depth).toBe(0);
        expect(fillText.mock.calls.map(call => call[0])).toEqual([
            'A car parks', 'Gate', 'ParkingLot', 'Spot', 'park(car)', 'assign(car)', 'spot is taken', 'ticket'
        ]);
    });
});
