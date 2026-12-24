import { expect, it } from 'vitest';
import { DARK_SHEET, INKS, LIGHT_SHEET, inkOn, isDark } from './ink';

const light = (hex: string) => [1, 3, 5]
    .map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string) => {
    const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
    return (high! + 0.05) / (low! + 0.05);
};

it('every ink is easy to read on the sheets, on paper and on a black board', () => {
    for (const { value } of INKS) {
        for (const board of [LIGHT_SHEET, DARK_SHEET, '#ffffff', '#000000', '#1f2937', '#fff1e6']) {
            expect(contrast(inkOn(board, value), board), `${value} on ${board}`).toBeGreaterThan(4.5);
        }
    }
});

it('shapes without a colour are drawn like black ones', () => {
    expect(inkOn(DARK_SHEET)).toBe(inkOn(DARK_SHEET, 'black'));
    expect(isDark(inkOn(LIGHT_SHEET))).toBe(true);
    expect(isDark(inkOn(DARK_SHEET))).toBe(false);
});

it('leaves other colours alone, so mapping twice changes nothing', () => {
    expect(inkOn(DARK_SHEET, '#123456')).toBe('#123456');
    for (const { value } of INKS) expect(inkOn(DARK_SHEET, inkOn(DARK_SHEET, value))).toBe(inkOn(DARK_SHEET, value));
});
