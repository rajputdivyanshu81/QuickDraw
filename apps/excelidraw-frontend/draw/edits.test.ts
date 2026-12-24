import { describe, expect, it } from 'vitest';
import { cloneShape, newShapeId, parseShape, shapesFromRows, type Shape } from './shapes';
import { History, applyEdit, changedFields, copyShapes, deletionOf, mergeSaved, mergeWhileDragging, pasteShapes, type Edit } from './edits';
import { umlSlideElements } from './uml-slides';
import { layoutConnectors } from './uml';

const box = (id: string, x = 0): Shape =>
    ({ type: 'class', id, kind: 'class', name: id, fields: ['f'], methods: [], x, y: 0, width: 180 });
const link = (id: string, fromId: string, toId: string): Shape =>
    ({ type: 'connector', id, fromId, toId, relation: 'composition' });
const board = () => [box('A'), box('B', 400), box('C', 800), link('ab', 'A', 'B'), link('bc', 'B', 'C')];
const ids = (shapes: Shape[]) => shapes.map(s => s.id).sort();

function setup(shapes: Shape[]) {
    const history = new History();
    return { shapes, history, commit: (edit: Edit) => { history.record(edit); return applyEdit(shapes, edit); } };
}

describe('deleting', () => {
    it('takes the connectors too, and one undo brings everything back', () => {
        const { shapes, history, commit } = setup(board());
        const original = cloneShape({ all: shapes } as never) as unknown as { all: Shape[] };
        const sent = commit(deletionOf(shapes, ['B']));
        expect(ids(shapes)).toEqual(['A', 'C']);
        expect(sent.map(m => m.type === 'delete_shape' && m.shapeId)).toEqual(['ab', 'bc', 'B']);

        const restored = history.undo(shapes);
        expect(ids(shapes)).toEqual(ids(original.all));
        expect(shapes.find(s => s.id === 'ab')).toEqual(link('ab', 'A', 'B'));
        // The box is sent before its connectors
        expect(restored.map(m => m.type === 'chat' && JSON.parse(m.message).shape.id)).toEqual(['B', 'bc', 'ab']);

        history.redo(shapes);
        expect(ids(shapes)).toEqual(['A', 'C']);
        history.undo(shapes);
        expect(ids(shapes)).toEqual(ids(original.all));
    });

    it('lists a connector once when it is selected along with its box', () => {
        expect(deletionOf(board(), ['A', 'ab']).map(c => c.before!.id)).toEqual(['A', 'ab']);
    });

    it('undoing "add box" also removes a connector someone attached since', () => {
        const { shapes, history, commit } = setup([box('A')]);
        commit([{ after: box('B', 400) }]);
        shapes.push(link('theirs', 'A', 'B'));
        history.undo(shapes);
        expect(ids(shapes)).toEqual(['A']);
        history.redo(shapes);
        expect(ids(shapes)).toEqual(['A', 'B', 'theirs']);
    });
});

describe('undo', () => {
    it('ignores later changes made to the live shape', () => {
        const { shapes, history, commit } = setup([]);
        commit([{ after: box('A') }]);
        const live = shapes[0] as Extract<Shape, { type: 'class' }>;
        live.x = 999;
        history.undo(shapes);
        history.redo(shapes);
        expect(shapes[0]).toEqual(box('A'));
    });

    it('does not bring back, or send, a shape someone else deleted', () => {
        const { shapes, history, commit } = setup([box('A')]);
        commit([{ before: box('A'), after: box('A', 50) }]);
        shapes.length = 0;
        expect(history.undo(shapes)).toEqual([]);
        expect(shapes).toEqual([]);
        expect(history.undo(shapes)).toEqual([]);
    });
});

describe('two people at once', () => {
    it('saves only what was changed, including a cleared label', () => {
        const opened = box('A') as Extract<Shape, { type: 'class' }>;
        expect(changedFields(opened, { kind: 'class', name: 'A', fields: ['f'], methods: ['m'] })).toEqual({ methods: ['m'] });
        expect(changedFields(opened, { name: 'A', fields: ['f'] })).toEqual({});
        const cleared = changedFields({ relation: 'dependency', fromLabel: '1' }, { relation: 'dependency', fromLabel: undefined, toLabel: undefined });
        expect(Object.keys(cleared)).toEqual(['fromLabel']);
    });

    it('keeps their text and our position while dragging', () => {
        const theirs = { ...box('A', 0), name: 'Renamed' } as Shape;
        expect(mergeWhileDragging(box('A', 70), theirs)).toMatchObject({ name: 'Renamed', x: 70 });
    });
});

describe('paste', () => {
    it('gives new valid ids and points connectors at the pasted boxes', () => {
        const pasted = pasteShapes(copyShapes(board(), ['A', 'B']));
        const [a, b, ab] = pasted;
        expect(pasted.map(s => s.type)).toEqual(['class', 'class', 'connector']);
        expect(ab).toMatchObject({ fromId: a.id, toId: b.id });
        for (const s of pasted) expect(s.id).toMatch(/^[A-Za-z0-9-]{1,64}$/);
        expect(ids(board())).not.toContain(a.id);
        expect(a).toMatchObject({ x: 20, y: 20 });
    });

    it('drops connectors with an end that was not copied', () => {
        expect(pasteShapes(copyShapes(board(), ['A']))).toHaveLength(1);
        expect(pasteShapes([box('A'), link('ab', 'A', 'B')])).toHaveLength(1);
    });

    it.each(['line', 'arrow'] as const)('moves both ends of a %s', type => {
        const [pasted] = pasteShapes([{ type, id: 'l', startX: 1, startY: 2, endX: 30, endY: 40 }]);
        expect(pasted).toEqual({ type, id: pasted.id, startX: 21, startY: 22, endX: 50, endY: 60 });
    });

    it('moves the other shapes', () => {
        const [circle, pencil] = pasteShapes([
            { type: 'circle', id: 'c', centerX: 0, centerY: 0, radius: 5 },
            { type: 'pencil', id: 'p', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }
        ]);
        expect(circle).toMatchObject({ centerX: 20, centerY: 20, radius: 5 });
        expect(pencil).toMatchObject({ points: [{ x: 20, y: 20 }, { x: 21, y: 21 }] });
    });
});

describe('loading', () => {
    const row = (id: number, message: string) => ({ id, message });

    it('skips bad rows and keeps the rest', () => {
        const shapes = shapesFromRows([
            row(1, 'not json'), row(2, 'null'), row(3, '{}'), row(4, '{"shape":null}'),
            row(5, '{"shape":{"type":"pencil","id":"p"}}'),
            row(6, '{"shape":{"type":"rect","id":"r","x":null,"y":0,"width":1,"height":1}}'),
            row(7, '{"shape":{"type":"class","id":"c","kind":"class","name":"A","fields":"oops","methods":[],"x":0,"y":0}}'),
            row(8, '{"shape":{"type":"toString","id":"t"}}'),
            null,
            row(9, JSON.stringify({ shape: box('good') })),
            row(10, '{"shape":{"type":"rect","x":0,"y":0,"width":1,"height":1}}')
        ]);
        expect(shapes.map(s => s.id)).toEqual(['good', 'row-10']);
        expect(shapesFromRows(undefined)).toEqual([]);
    });

    it('keeps every existing kind of shape unchanged', () => {
        const saved: Shape[] = [
            { type: 'rect', id: '1', x: 5, y: 5, width: -10, height: 4, color: '#ef4444' },
            { type: 'circle', id: '2', centerX: 0, centerY: 0, radius: 0 },
            { type: 'pencil', id: '3', points: [] },
            { type: 'text', id: '4', text: 'hi', x: 0, y: 0 },
            { type: 'line', id: '5', startX: 0, startY: 0, endX: 1, endY: 1 },
            { type: 'arrow', id: '6', startX: 0, startY: 0, endX: 1, endY: 1 },
            { type: 'image', id: '7', data: 'data:,', x: 0, y: 0, width: 1, height: 1 },
            box('8'), link('9', '8', '8')
        ];
        expect(saved.map(s => parseShape(cloneShape(s)))).toEqual(saved);
    });

    it('makes ids the server accepts', () => {
        for (let i = 0; i < 200; i++) expect(newShapeId()).toMatch(/^[a-z0-9]{9}$/);
    });
});

describe('sequence diagrams', () => {
    const flow = (text: string, x = 0): Shape => ({ type: 'sequence', id: 'f', title: '', text, x, y: 0 });
    const type = (history: History, board: Shape[], text: string, group = 'sequence:f') => {
        const edit: Edit = [{ before: board[0]!, after: flow(text) }];
        history.record(edit, group);
        applyEdit(board, edit);
    };

    it('makes one undo step of the typing in one diagram', () => {
        const history = new History(), board = [flow('')];
        for (const text of ['A', 'A ->', 'A -> B']) type(history, board, text);
        history.undo(board);
        expect(board).toEqual([flow('')]);
        history.redo(board);
        expect(board).toEqual([flow('A -> B')]);
        // Typing after an undo or redo starts a new step
        type(history, board, 'A -> B: go');
        history.undo(board);
        expect(board).toEqual([flow('A -> B')]);
    });

    it('does not swallow an edit made in between', () => {
        const history = new History(), board = [flow('')];
        type(history, board, 'A');
        const move: Edit = [{ before: flow('A'), after: flow('A', 50) }];
        history.record(move);
        applyEdit(board, move);
        type(history, board, 'B');
        history.undo(board);
        expect(board).toEqual([flow('A', 50)]);
    });

    it('keeps what someone types while another person drags it', () => {
        expect(mergeWhileDragging(flow('old', 90), flow('new', 0))).toEqual(flow('new', 90));
    });

    it('checks saved diagrams and cuts long ones', () => {
        expect(parseShape({ ...flow('x'), text: 5 })).toBeNull();
        expect(parseShape({ ...flow('x'), x: 'left' })).toBeNull();
        expect(parseShape(flow('x'.repeat(9000)))).toMatchObject({ text: 'x'.repeat(4000) });
    });

    it('goes onto slides as shapes, not a picture', () => {
        const elements = umlSlideElements(flow('Gate -> Lot: park(car) => taken'), undefined, { x: 0, y: 0 });
        const words = elements.flatMap(e => e.type === 'label' ? e.text : []);
        expect(words).toEqual(expect.arrayContaining(['Gate', 'Lot', 'park(car)', 'taken']));
        expect(elements.filter(e => e.type === 'path' && e.closed)).toHaveLength(1);
    });
});

it('slides get positions relative to the captured area', () => {
    const shapes = board();
    const paths = layoutConnectors(shapes);
    const elements = shapes.flatMap(s => umlSlideElements(s, paths.get(s.id), { x: -50, y: -10 }));
    expect(elements[0]).toEqual({ type: 'rect', x: 50, y: 10, width: 180, height: expect.any(Number), color: 'black' });
    expect(elements.filter(e => e.type === 'label').map(e => e.text)).toContain('A');
    expect(elements.filter(e => e.type === 'path' && e.fill === 'color')).toHaveLength(2);
    expect(umlSlideElements(link('x', 'A', 'nope'), undefined, { x: 0, y: 0 })).toEqual([]);
});

it("catches up after a reconnect without losing what was done offline", () => {
    const rect = (id: string, x: number): Shape => ({ id, type: "rect", x, y: 0, width: 1, height: 1 });
    const local = [rect("same", 1), rect("movedByOther", 1), rect("deletedByOther", 1), rect("movedHere", 2), rect("drawnHere", 1)];
    const saved = [rect("same", 1), rect("movedByOther", 9), rect("movedHere", 1), rect("deletedHere", 1), rect("newFromOther", 1)];
    const merged = mergeSaved(local, saved, new Set(["movedHere", "drawnHere", "deletedHere"]));
    expect(merged).toEqual([rect("same", 1), rect("movedByOther", 9), rect("movedHere", 2), rect("newFromOther", 1), rect("drawnHere", 1)]);
});
