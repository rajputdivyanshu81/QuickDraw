import { describe, expect, it } from 'vitest';
import { diagramToText } from '../lib/diagram-to-text';
import { mergeWhileDragging } from './edits';
import { parseShape, type Shape } from './shapes';
import { labelElements, labelLayout, labelRoom, restyled, styleFor, stylesOf } from './style';
import { textWidth, wrapText } from './text';

const rect = (more: object = {}): Extract<Shape, { type: 'rect' }> => ({ type: 'rect', id: 'r', x: 0, y: 0, width: 200, height: 100, ...more });

describe('words in lines', () => {
    it('keeps every word, and no line is wider than the room', () => {
        const text = 'The load balancer sends each request to one of the servers';
        const lines = wrapText(text, 20, 200);
        expect(lines.join(' ')).toBe(text);
        expect(lines.length).toBeGreaterThan(1);
        for (const line of lines) expect(textWidth(line, 20)).toBeLessThanOrEqual(200);
    });

    it('cuts a word that is too long, and keeps line breaks and empty lines', () => {
        const word = 'x'.repeat(50);
        const lines = wrapText(`a ${word} b`, 20, 100);
        expect(lines.join('').replaceAll(' ', '')).toBe(`a${word}b`);
        for (const line of lines) expect(textWidth(line, 20)).toBeLessThanOrEqual(100);
        expect(wrapText('one\n\ntwo', 20, 500)).toEqual(['one', '', 'two']);
    });

    it('ends even when not one letter fits', () => {
        expect(wrapText('ab 👍👍', 20, 0).join('')).toBe('ab👍👍');
    });
});

describe('words in a shape', () => {
    it('are in the middle, also when it was drawn backwards', () => {
        for (const shape of [rect({ label: 'API' }), rect({ label: 'API', x: 200, y: 100, width: -200, height: -100 })]) {
            const box = labelLayout(shape);
            expect(box.x + box.width / 2).toBeCloseTo(100);
            expect(box.y + box.height / 2).toBeCloseTo(50);
        }
    });

    it('stay inside a circle', () => {
        const room = labelRoom({ type: 'circle', id: 'c', centerX: 10, centerY: 20, radius: 100 });
        expect(Math.hypot(room.x - 10, room.y - 20)).toBeCloseTo(100);
    });

    it('go to a slide line by line', () => {
        const pieces = labelElements(rect({ label: 'one\ntwo', textSize: 'small' }), '#123456', { x: 50, y: 10 });
        expect(pieces).toMatchObject([{ type: 'label', text: 'one', fontSize: 14, color: '#123456' }, { text: 'two' }]);
        expect(labelElements(rect(), '#123456', { x: 0, y: 0 })).toEqual([]);
    });

    it('are the name of the shape for the AI', () => {
        const words: Shape = { type: 'text', id: 't', text: 'a note', x: 20, y: 50 };
        const board: Shape[] = [rect({ label: 'Load\nbalancer' }), words, { type: 'circle', id: 'c', centerX: 500, centerY: 50, radius: 40, label: 'Cache' },
            { type: 'arrow', id: 'a', startX: 200, startY: 50, endX: 460, endY: 50, fromId: 'r', toId: 'c' }];
        expect(diagramToText(board)).toContain('Load balancer -> Cache');
        expect(diagramToText([rect(), ...board.slice(1)])).toContain('a note -> Cache');
    });
});

describe('the look', () => {
    it('is checked field by field when it comes from others, and the rest of the shape stays', () => {
        const good = { fill: true, stroke: 'thick', dash: true, textSize: 'large' };
        expect(parseShape(rect({ ...good, label: ' DB ' }))).toEqual(rect({ ...good, label: 'DB' }));
        expect(parseShape(rect({ fill: 'red', stroke: 99, dash: 1, textSize: {}, label: 5 }))).toEqual(rect());
        expect(parseShape(rect({ label: 'x'.repeat(5000) }))).toMatchObject({ label: 'x'.repeat(200) });
    });

    it('does not touch fields of the same name in other shapes', () => {
        const icon = { type: 'icon', id: 'i', path: 'M0 0', label: '', x: 0, y: 0, size: 64 };
        expect(parseShape(icon)).toEqual(icon);
        expect(stylesOf('icon')).toEqual([]);
        expect(stylesOf('constructor')).toEqual([]);
        expect(styleFor('pencil', { fill: true, stroke: 'thin' })).toEqual({ stroke: 'thin' });
    });

    it('goes back to the usual one without leaving a trace', () => {
        const changed = restyled(rect(), { fill: true, stroke: 'thin' });
        expect(changed).toEqual(rect({ fill: true, stroke: 'thin' }));
        expect(Object.keys(restyled(changed, { fill: undefined, stroke: undefined }))).toEqual(Object.keys(rect()));
        const text: Shape = { type: 'text', id: 't', text: 'a', x: 0, y: 0 };
        expect(restyled(text, { fill: true, textSize: 'large' })).toEqual({ ...text, textSize: 'large' });
    });

    it('and the words from someone else are kept while the shape is dragged', () => {
        expect(mergeWhileDragging(rect({ x: 70, fill: true }), rect({ label: 'new', dash: true }))).toEqual(rect({ x: 70, label: 'new', dash: true }));
        const line: Shape = { type: 'line', id: 'l', startX: 1, startY: 2, endX: 3, endY: 4 };
        expect(mergeWhileDragging(line, { ...line, startX: 9, stroke: 'thick' })).toEqual({ ...line, stroke: 'thick' });
    });
});

it('drops a look that this kind of shape does not have', () => {
    const line = parseShape({ type: 'pencil', id: 'p', points: [{ x: 0, y: 0 }, { x: 9, y: 9 }], fill: true, dash: 'x', stroke: 'thick' });
    expect(line).toEqual({ type: 'pencil', id: 'p', points: [{ x: 0, y: 0 }, { x: 9, y: 9 }], stroke: 'thick' });
});

it('sends the words to PowerPoint in the font they were measured in', () => {
    expect(labelElements(rect({ label: 'API' }), 'black', { x: 0, y: 0 })).toMatchObject([{ type: 'label', text: 'API', font: 'Arial' }]);
});
