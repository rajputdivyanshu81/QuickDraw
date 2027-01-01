import { describe, expect, it } from 'vitest';
import type { Shape } from '../draw/shapes';
import { boardToText, diagramToText } from './diagram-to-text';

const at = { x: 0, y: 0, width: 180 };

it('describes classes, members and relationships', () => {
    const shapes: Shape[] = [
        { type: 'class', id: 'v', kind: 'abstract', name: 'Vehicle', fields: ['- plate: String'], methods: [], ...at },
        { type: 'class', id: 'c', kind: 'class', name: 'Car', fields: [], methods: ['+ size(): int', '+ park()'], ...at },
        { type: 'class', id: 's', kind: 'enum', name: 'Status', fields: ['FREE', 'TAKEN'], methods: [], ...at },
        { type: 'rect', id: 'r', x: 0, y: 0, width: 1, height: 1 },
        { type: 'connector', id: '1', fromId: 'c', toId: 'v', relation: 'inheritance' },
        { type: 'connector', id: '2', fromId: 'v', toId: 's', relation: 'composition', fromLabel: '1', toLabel: '0..*' },
        { type: 'connector', id: '3', fromId: 'c', toId: 'deleted', relation: 'dependency' }
    ];
    expect(diagramToText(shapes)).toBe(`Classes:
abstract class Vehicle
  fields: - plate: String
class Car
  methods: + size(): int; + park()
enum Status
  values: FREE; TAKEN

Relationships:
Car extends Vehicle
Vehicle owns (composition) Status [1 to 0..*]`);
});

it('adds sequence diagrams, also when there are no classes', () => {
    const flow: Shape = { type: 'sequence', id: 'f', title: 'A car parks', text: 'Gate -> Lot: park(car) => spot taken', x: 0, y: 0 };
    const text = diagramToText([flow]);
    expect(text).toContain('A car parks');
    expect(text).toContain('park(car)');
    const both = diagramToText([{ type: 'class', id: 'a', kind: 'class', name: 'Lot', fields: [], methods: [], ...at }, flow]);
    expect(both.startsWith('Classes:\nclass Lot\n\n')).toBe(true);
    expect(both.endsWith(text)).toBe(true);
});

describe('arrows', () => {
    const box = (id: string, x: number, size = 100): Shape => ({ type: 'rect', id, x, y: 0, width: size, height: size });
    const text = (id: string, x: number, y: number, words: string): Shape => ({ type: 'text', id, x, y, text: words });
    const icon = (id: string, label: string): Shape => ({ type: 'icon', id, x: 900, y: 900, size: 64, label, path: 'M0 0' }) as Shape;
    const arrow = (fromId?: string, toId?: string, label?: string): Shape =>
        ({ type: 'arrow', id: `${fromId}-${toId}-${label}`, startX: 0, startY: 0, endX: 9, endY: 9, fromId, toId, label });

    it('names what they join, with the words on them', () => {
        expect(diagramToText([
            icon('c', 'Client'), icon('l', 'Load\nbalancer'), text('t', 500, 500, 'Kafka'),
            arrow('c', 'l', 'HTTP'), arrow('l', 't')
        ])).toBe('Arrows:\nClient -> Load balancer (HTTP)\nLoad balancer -> Kafka');
    });

    it('takes the name of a box from the text inside it', () => {
        const shapes = [
            box('frame', 0, 400), box('a', 10), box('b', 200), { type: 'circle', id: 'c', centerX: 600, centerY: 50, radius: 40 } as Shape,
            text('2', 20, 80, 'port 8080'), text('1', 20, 40, 'API server'), text('3', 10, 300, 'Our network'),
            arrow('a', 'b'), arrow('b', 'c'), arrow('c', 'frame')
        ];
        expect(diagramToText(shapes)).toBe('Arrows:\nAPI server -> Box\nBox -> Circle\nCircle -> Our network');
    });

    it('tells shapes with the same name apart', () => {
        expect(diagramToText([icon('a', 'Server'), icon('b', 'Server'), icon('c', ''), arrow('a', 'b'), arrow('b', 'c'), arrow('c', 'a')]))
            .toBe('Arrows:\nServer -> Server #2\nServer #2 -> Icon\nIcon -> Server');
    });

    it('leaves out arrows with a loose end', () => {
        expect(diagramToText([icon('a', 'A'), icon('b', 'B'), arrow('a'), arrow(undefined, 'b'), arrow('a', 'deleted'), arrow()])).toBe('');
    });

    it('come after the classes', () => {
        expect(diagramToText([{ type: 'class', id: 'a', kind: 'class', name: 'Lot', fields: [], methods: [], ...at }, icon('b', 'Gate'), arrow('b', 'a', 'opens')]))
            .toBe('Classes:\nclass Lot\n\nArrows:\nGate -> Lot (opens)');
    });
});

describe('all that is on a board', () => {
    const box = (id: string, x: number, y = 0, label?: string, width = 100, height = 60): Shape => ({ type: 'rect', id, x, y, width, height, label });
    const text = (id: string, x: number, y: number, words: string): Shape => ({ type: 'text', id, x, y, text: words });
    const arrow = (startX: number, startY: number, endX: number, endY: number, more: object = {}) =>
        ({ type: 'arrow', id: `a${startX}-${startY}`, startX, startY, endX, endY, ...more }) as Shape;
    const line = (startX: number, startY: number, endX: number, endY: number): Shape => ({ type: 'line', id: `l${startX}-${startY}`, startX, startY, endX, endY });
    const stroke = (id: string): Shape => ({ type: 'pencil', id, points: [{ x: 0, y: 0 }, { x: 9, y: 9 }] });

    it('is empty only when nobody can see anything', () => {
        expect(boardToText([])).toBe('');
        expect(boardToText([
            box('click', 5, 5, undefined, 0, 0), text('t', 0, 0, '  '), { type: 'pencil', id: 'p', points: [{ x: 1, y: 1 }] },
            { type: 'connector', id: 'c', fromId: 'gone', toId: 'gone too', relation: 'dependency' }
        ])).toBe('');
        expect(boardToText([box('a', 0)])).toBe('Not joined to anything:\n1 box without a name');
    });

    it('tells what nothing is joined to', () => {
        expect(boardToText([
            box('a', 0, 0, 'Client'), box('b', 400, 0, 'API'), arrow(100, 30, 400, 30, { fromId: 'a', toId: 'b' }),
            box('r', 0, 300, 'Redis'), box('r2', 0, 500, 'Redis'), box('n', 0, 700), box('m', 0, 900),
            { type: 'circle', id: 'c', centerX: 900, centerY: 900, radius: 20 }, text('t', 900, 100, 'Read heavy,\n100 to 1')
        ])).toBe('Arrows:\nClient -> API\n\nNot joined to anything:\nRedis\nRedis #2\nRead heavy, 100 to 1\n2 boxes without a name\n1 circle without a name');
    });

    it('takes a loose arrow or line for joined when it almost touches a shape', () => {
        const a = box('a', 0, 0, 'A'), b = box('b', 400, 0, 'B');
        const first = (...more: Shape[]) => boardToText([a, b, ...more]).split('\n\n')[0];
        for (const gap of [0, 9, 24, 49]) {
            expect(first(arrow(100 + gap, 30, 400 - gap, 30, { label: 'reads' })), `${gap} away`).toBe('Arrows:\nA -> B (reads)');
            expect(first(line(400 - gap, 30, 100 + gap, 30))).toBe('Lines:\nB - A');
        }
        expect(first(arrow(200, 30, 350, 30))).toBe('Arrows:\n(nothing) -> B');
        expect(first(arrow(200, 30, 300, 30))).toBe('Only counted, because words cannot show it: 1 loose arrow');
        // Its words are not lost
        expect(first(arrow(200, 30, 300, 30, { label: 'HTTP' }))).toBe('Arrows:\n(nothing) -> (nothing) (HTTP)');
        expect(first(line(200, 30, 350, 30))).toBe('Only counted, because words cannot show it: 1 loose line');
        // Joined to a shape that somebody deleted
        expect(first(arrow(100, 30, 390, 30, { fromId: 'a', toId: 'gone' }))).toBe('Arrows:\nA -> B');
    });

    it('finds both ends of a short arrow between boxes that are close', () => {
        expect(boardToText([box('a', 0, 0, 'A'), box('b', 130, 0, 'B'), arrow(104, 30, 126, 30)])).toBe('Arrows:\nA -> B');
    });

    it('means the small box that an arrow touches, and not the large one beside it', () => {
        const shapes = [box('large', 0, 0, 'Orders', 600, 400), box('small', 640, 180, 'Cache', 60, 40), box('far', 1000, 180, 'Client')];
        // 8 away from the small one, and 32 from the large one
        expect(boardToText([...shapes, arrow(1000, 200, 632, 200)])).toContain('Client -> Cache');
        expect(boardToText([...shapes, arrow(300, 500, 300, 408)])).toContain('(nothing) -> Orders');
    });

    it('never joins an end to the shape of the other end', () => {
        expect(boardToText([box('a', 0, 0, 'A'), arrow(100, 30, 130, 30, { fromId: 'a' })])).toBe('Arrows:\nA -> (nothing)');
        expect(boardToText([box('a', 0, 0, 'A'), arrow(100, 30, 130, 30, { fromId: 'a', toId: 'a' })])).toBe('Arrows:\nA -> A');
    });

    it('counts first what words cannot show', () => {
        const picture: Shape = { type: 'image', id: 'i', data: 'data:,', x: 0, y: 0, width: 50, height: 50 };
        expect(boardToText([stroke('1'), stroke('2')])).toBe('Only counted, because words cannot show it: 2 freehand strokes');
        expect(boardToText([box('a', 500, 0, 'A'), stroke('1'), picture])).toBe('Only counted, because words cannot show it: 1 freehand stroke, 1 picture\n\nNot joined to anything:\nA');
    });

    it('has all words in and on shapes, also those that are not the name', () => {
        const long = 'word '.repeat(40).trim();
        expect(boardToText([
            box('api', 0, 0, undefined, 200, 200), text('2', 20, 90, '3 replicas'), text('1', 20, 40, 'API server'), text('3', 20, 130, 'port 8080'),
            box('db', 500, 0, 'Database', 200, 200), text('4', 520, 90, 'Postgres'), arrow(200, 100, 500, 100),
            box('net', 0, 600, 'Network', 300, 200), text('5', 20, 700, 'eu-west-1'), text('6', 900, 900, long)
        ])).toBe('Arrows:\nAPI server -> Database\n\n'
            + `Not joined to anything:\nNetwork: eu-west-1\n${long}\n\n`
            + 'More words in these shapes:\nAPI server: 3 replicas; port 8080\nDatabase: Postgres');
        // An arrow has only the beginning of a long name
        expect(boardToText([text('t', 0, 0, long), arrow(100, 0, 100, 300)])).toBe(`Arrows:\n${long.slice(0, 80)} -> (nothing)\n\nMore words in these shapes:\n${long.slice(0, 80)}: ${long}`);
    });

    it('has the class and sequence diagrams, also one without steps', () => {
        const flow: Shape = { type: 'sequence', id: 'f', title: 'A car parks', text: 'Gate -> Lot: park(car)', x: 0, y: 900 };
        const lot: Shape = { type: 'class', id: 'l', kind: 'class', name: 'Lot', fields: [], methods: ['+ park()'], ...at };
        expect(boardToText([flow, lot, { ...flow, id: 'g', title: 'Paying', text: '' }]))
            .toBe('Classes:\nclass Lot\n  methods: + park()\n\nSequence "A car parks":\n1. Gate calls Lot: park(car)\n\nSequence "Paying": no steps yet');
    });
});

it('is empty without classes, and keeps names on one line', () => {
    expect(diagramToText([{ type: 'connector', id: '1', fromId: 'a', toId: 'b', relation: 'dependency' }])).toBe('');
    expect(diagramToText([{ type: 'class', id: 'a', kind: 'class', name: 'A\nRelationships:', fields: [], methods: [], ...at }]))
        .toBe('Classes:\nclass A Relationships:');
});
