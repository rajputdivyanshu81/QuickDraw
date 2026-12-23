/**
 * Slightly imperfect SVG paths, so illustrations look drawn by hand.
 * Deterministic on purpose: server and client must render the same path.
 */
function wobble(seed: number, amount: number) {
    const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return (n - Math.floor(n) - 0.5) * 2 * amount;
}

const f = (n: number) => n.toFixed(1);

export function sketchLine(x1: number, y1: number, x2: number, y2: number, seed = 1) {
    const bend = Math.min(5, Math.hypot(x2 - x1, y2 - y1) / 30);
    const cx = (x1 + x2) / 2 + wobble(seed, bend);
    const cy = (y1 + y2) / 2 + wobble(seed + 1, bend);
    return `M${f(x1)},${f(y1)} Q${f(cx)},${f(cy)} ${f(x2)},${f(y2)}`;
}

export function sketchRect(x: number, y: number, w: number, h: number, seed = 1) {
    const j = (i: number) => wobble(seed * 7 + i, 1.8);
    const o = 3; // Strokes overshoot the corners a little
    return [
        sketchLine(x - o, y + j(1), x + w + j(2), y + j(3), seed),
        sketchLine(x + w + j(4), y - o, x + w + j(5), y + h + j(6), seed + 2),
        sketchLine(x + w + o, y + h + j(7), x + j(8), y + h + j(9), seed + 4),
        sketchLine(x + j(10), y + h + o, x + j(11), y + j(12), seed + 6),
    ].join(" ");
}

export function sketchArrow(x1: number, y1: number, x2: number, y2: number, seed = 1, head = 11) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const tip = (d: number) => `${f(x2 - head * Math.cos(a + d))},${f(y2 - head * Math.sin(a + d))}`;
    return `${sketchLine(x1, y1, x2, y2, seed)} M${tip(0.5)} L${f(x2)},${f(y2)} L${tip(-0.5)}`;
}

export function sketchCylinder(x: number, y: number, w: number, h: number) {
    const r = w / 2;
    const e = 10;
    return `M${x},${y} a${r},${e} 0 1,0 ${w},0 a${r},${e} 0 1,0 ${-w},0 V${y + h} a${r},${e} 0 0,0 ${w},0 V${y}`;
}
