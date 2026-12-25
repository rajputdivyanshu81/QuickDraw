import { describe, expect, it } from 'vitest';
import type { Shape } from '../draw/shapes';
import { diagramToText } from './diagram-to-text';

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

it('is empty without classes, and keeps names on one line', () => {
    expect(diagramToText([{ type: 'connector', id: '1', fromId: 'a', toId: 'b', relation: 'dependency' }])).toBe('');
    expect(diagramToText([{ type: 'class', id: 'a', kind: 'class', name: 'A\nRelationships:', fields: [], methods: [], ...at }]))
        .toBe('Classes:\nclass A Relationships:');
});
