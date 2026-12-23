import { expect, it } from 'vitest';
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

it('is empty without classes, and keeps names on one line', () => {
    expect(diagramToText([{ type: 'connector', id: '1', fromId: 'a', toId: 'b', relation: 'dependency' }])).toBe('');
    expect(diagramToText([{ type: 'class', id: 'a', kind: 'class', name: 'A\nRelationships:', fields: [], methods: [], ...at }]))
        .toBe('Classes:\nclass A Relationships:');
});
