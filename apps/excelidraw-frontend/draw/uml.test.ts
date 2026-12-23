import { describe, expect, it } from 'vitest';
import type { Box, Shape } from './shapes';
import { boxContains, classAt, classBox, edgeToEdge, isOnConnector, layoutClass, layoutConnectors, widthFor, type Relation } from './uml';

type Of<T> = Extract<Shape, { type: T }>;
const box = (id: string, x: number, y: number, extra: Partial<Of<'class'>> = {}): Of<'class'> =>
    ({ type: 'class', id, kind: 'class', name: id, fields: [], methods: [], x, y, width: 180, ...extra });
const link = (id: string, fromId: string, toId: string, relation: Relation = 'association', extra: Partial<Of<'connector'>> = {}): Of<'connector'> =>
    ({ type: 'connector', id, fromId, toId, relation, ...extra });

const onEdge = (b: Box, p: { x: number; y: number }) =>
    boxContains({ x: b.x - 0.01, y: b.y - 0.01, width: b.width + 0.02, height: b.height + 0.02 }, p) &&
    !boxContains({ x: b.x + 0.01, y: b.y + 0.01, width: b.width - 0.02, height: b.height - 0.02 }, p);

describe('class boxes', () => {
    it('grow with their content', () => {
        const empty = classBox(box('A', 0, 0));
        const full = classBox(box('A', 0, 0, { fields: ['a', 'b'], methods: ['c'] }));
        expect(full.height - empty.height).toBe(3 * 18);
    });

    it('mark interfaces, abstract classes and enums', () => {
        const rows = (kind: Of<'class'>['kind']) => layoutClass(box('A', 0, 0, { kind })).rows;
        expect(rows('class')).toHaveLength(1);
        expect(rows('interface')[0].text).toBe('«interface»');
        expect(rows('enum')[0].text).toBe('«enumeration»');
        expect(rows('abstract')[1]).toMatchObject({ text: 'A', italic: true });
    });

    it('cut text that does not fit, and widen on request', () => {
        const long = '+ findNearestSpot(vehicle: Vehicle): ParkingSpot';
        const shape = box('A', 0, 0, { methods: [long] });
        expect(layoutClass(shape).rows[1].text).toMatch(/…$/);
        expect(layoutClass({ ...shape, width: widthFor(shape, 180) }).rows[1].text).toBe(long);
    });

    it('finds the topmost box', () => {
        const shapes = [box('A', 0, 0), box('B', 50, 0)];
        expect(classAt(shapes, { x: 100, y: 10 })?.id).toBe('B');
        expect(classAt(shapes, { x: 10, y: 10 })?.id).toBe('A');
        expect(classAt(shapes, { x: 900, y: 10 })).toBeNull();
    });
});

describe('connectors', () => {
    it.each([[400, 0], [0, 400], [-400, 0], [0, -400], [350, 270], [-350, 90]])('touch both box edges with the other box at %i,%i', (x, y) => {
        const a = classBox(box('A', 0, 0));
        const b = classBox(box('B', x, y));
        const [start, end] = edgeToEdge(a, b)!;
        expect(onEdge(a, start)).toBe(true);
        expect(onEdge(b, end)).toBe(true);
    });

    it('follow a box that moves', () => {
        const a = box('A', 0, 0);
        const b = box('B', 400, 0);
        const shapes: Shape[] = [a, b, link('c', 'A', 'B')];
        const before = layoutConnectors(shapes).get('c')!;
        b.y += 300;
        const after = layoutConnectors(shapes).get('c')!;
        expect(after.points).not.toEqual(before.points);
        expect(onEdge(classBox(b), after.points[1])).toBe(true);
    });

    it('use the right UML line and heads', () => {
        const style = (relation: Relation) => {
            const shapes = [box('A', 0, 0), box('B', 400, 0), link('c', 'A', 'B', relation)];
            const { dashed, heads } = layoutConnectors(shapes).get('c')!;
            // x of the tip shows which box the head is on
            return { dashed, heads: heads.map(h => [h.points.length, h.fill, Math.round((h.closed ? h.points[0] : h.points[1]).x)]) };
        };
        expect(style('association')).toEqual({ dashed: false, heads: [] });
        expect(style('aggregation')).toEqual({ dashed: false, heads: [[4, 'background', 180]] });
        expect(style('composition')).toEqual({ dashed: false, heads: [[4, 'color', 180]] });
        expect(style('inheritance')).toEqual({ dashed: false, heads: [[3, 'background', 400]] });
        expect(style('implementation')).toEqual({ dashed: true, heads: [[3, 'background', 400]] });
        expect(style('dependency')).toEqual({ dashed: true, heads: [[3, 'none', 400]] });
    });

    it('skip missing and overlapping boxes', () => {
        const paths = layoutConnectors([
            box('A', 0, 0), box('B', 20, 20), box('C', 0, 0),
            link('gone', 'A', 'X'), link('gone2', 'X', 'Y'), link('overlap', 'A', 'B'), link('same-spot', 'A', 'C')
        ]);
        expect(paths.size).toBe(0);
    });

    it('spread out between the same two boxes, whichever way they point', () => {
        const paths = layoutConnectors([box('A', 0, 0), box('B', 400, 0), link('c1', 'A', 'B'), link('c2', 'B', 'A')]);
        const [y1, y2] = ['c1', 'c2'].map(id => paths.get(id)!.points[0].y);
        expect(Math.abs(y1 - y2)).toBeGreaterThan(10);
    });

    it('loop back to the same class', () => {
        const a = box('Node', 0, 0);
        const { points } = layoutConnectors([a, link('c', 'Node', 'Node')]).get('c')!;
        expect(onEdge(classBox(a), points[0])).toBe(true);
        expect(onEdge(classBox(a), points[points.length - 1])).toBe(true);
    });

    it('can be hit on the line only, and label both ends', () => {
        const path = layoutConnectors([box('A', 0, 0), box('B', 400, 0), link('c', 'A', 'B', 'composition', { fromLabel: '1', toLabel: '0..*' })]).get('c')!;
        const y = path.points[0].y;
        expect(isOnConnector(path, { x: 300, y: y + 3 })).toBe(true);
        expect(isOnConnector(path, { x: 300, y: y + 30 })).toBe(false);
        expect(isOnConnector(path, { x: 600, y })).toBe(false);
        expect(path.labels.map(l => [l.text, l.x > 180 && l.x < 400])).toEqual([['1', true], ['0..*', true]]);
    });
});
