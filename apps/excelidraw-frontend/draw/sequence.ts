/**
 * Sequence diagrams typed as text: parsing and geometry only, no canvas.
 *
 * One step per line: `Gate -> ParkingLot: park(car) => spot is taken`.
 * `-->` is a reply. The text is what is stored, everything else is worked out from it.
 */
import type { Box, Point } from "./shapes";

export type SequenceShape = {
    type: "sequence";
    title: string;
    text: string;
    x: number;
    y: number;
};

export type SequenceStep = { from: string; to: string; label: string; result?: string; reply: boolean };
/** `line` counts from 1, as people do. */
export type SequenceProblem = { line: number; message: string };
export type ParsedSequence = { participants: string[]; steps: SequenceStep[]; problems: SequenceProblem[] };

export const MAX_SEQUENCE_CHARS = 4000;
export const MAX_SEQUENCE_TITLE = 100;
export const MAX_PARTICIPANTS = 12;
export const MAX_STEPS = 60;
export const MAX_PARTICIPANT_LENGTH = 40;
export const MAX_STEP_TEXT = 120;

// The dashes are what some keyboards turn "--" into while typing
const ARROW = /(?:-{1,9}|[–—])>{1,2}|→/;
const isReply = (arrow: string) => /^(?:--|[–—])/.test(arrow);
const isComment = (line: string) => /^\s*(?:#|\/\/)/.test(line);

/** Cuts by character, not by code unit, so an emoji is never split in half. */
function cut(text: string, max: number): string {
    if (text.length <= max) return text;
    const chars = Array.from(text);
    return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : text;
}
const tidy = (text: string, max: number) => cut(text.replace(/\s+/g, " ").trim(), max);

/** Where "=>" starts the result. One inside brackets is code, as in `find(s => s.free)`. */
function resultStart(text: string): number {
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
        if (text[i] === "(") depth++;
        else if (text[i] === ")") depth = Math.max(0, depth - 1);
        else if (depth === 0 && text.startsWith("=>", i)) return i;
    }
    return -1;
}

type LineParts = { arrow: string; arrowStart: number; targetStart: number; colon: number; result: number };

/** Positions of the marks in one line. A mark that is missing is -1. */
function splitLine(line: string): LineParts | null {
    const arrow = ARROW.exec(line);
    if (!arrow) return null;
    const targetStart = arrow.index + arrow[0].length;
    const rest = line.slice(targetStart);
    const result = resultStart(rest);
    const colon = rest.indexOf(":");
    return {
        arrow: arrow[0],
        arrowStart: arrow.index,
        targetStart,
        // After "=>" a colon is just part of the result
        colon: colon === -1 || (result !== -1 && result < colon) ? -1 : targetStart + colon,
        result: result === -1 ? -1 : targetStart + result
    };
}

function readStep(line: string): SequenceStep | string {
    const parts = splitLine(line);
    if (!parts) return "Needs an arrow, like A -> B: message";
    const end = parts.result === -1 ? line.length : parts.result;
    const from = tidy(line.slice(0, parts.arrowStart), MAX_PARTICIPANT_LENGTH);
    const to = tidy(line.slice(parts.targetStart, parts.colon === -1 ? end : parts.colon), MAX_PARTICIPANT_LENGTH);
    if (!from) return "Needs a name before the arrow";
    if (!to) return "Needs a name after the arrow";
    if (from.includes(":") || from.includes("=>")) return "Start with the arrow, like A -> B: message";
    if (ARROW.test(to)) return "Only one arrow fits on a line";
    return {
        from,
        to,
        label: parts.colon === -1 ? "" : tidy(line.slice(parts.colon + 1, end), MAX_STEP_TEXT),
        result: parts.result === -1 ? undefined : tidy(line.slice(parts.result + 2), MAX_STEP_TEXT) || undefined,
        reply: isReply(parts.arrow)
    };
}

/** Reads what it can. A line that makes no sense yet becomes a problem and is not drawn. */
export function parseSequence(text: string): ParsedSequence {
    const participants = new Set<string>();
    const steps: SequenceStep[] = [];
    const problems: SequenceProblem[] = [];

    text.slice(0, MAX_SEQUENCE_CHARS).split(/\r\n|\r|\n/).forEach((line, index) => {
        if (!line.trim() || isComment(line)) return;
        const step = readStep(line);
        const fail = (message: string) => problems.push({ line: index + 1, message });
        if (typeof step === "string") return void fail(step);
        if (steps.length >= MAX_STEPS) return void fail(`Not drawn: ${MAX_STEPS} steps is the most`);
        const added = new Set([step.from, step.to].filter(name => !participants.has(name)));
        if (participants.size + added.size > MAX_PARTICIPANTS) return void fail(`Not drawn: ${MAX_PARTICIPANTS} names is the most`);
        added.forEach(name => participants.add(name));
        steps.push(step);
    });
    return { participants: [...participants], steps, problems };
}

export const SEQUENCE_FONT_SIZE = 16;
export const SEQUENCE_TITLE_SIZE = 18;
/** Same idea as the class boxes: a monospace font can be measured without a canvas. */
const CHAR_WIDTH = SEQUENCE_FONT_SIZE * 0.62;
const TITLE_CHAR_WIDTH = SEQUENCE_TITLE_SIZE * 0.62;
const widthOf = (text: string) => Math.ceil(Array.from(text).length * CHAR_WIDTH);

const SHOWN_NAME = 24;
const SHOWN_TEXT = 48;

const PADDING = 16;
const MIN_WIDTH = 280;
const TITLE_HEIGHT = 26;
const HEAD_HEIGHT = 36;
const HEAD_PADDING = 12;
const HEAD_GAP = 40;
const TEXT_HEIGHT = 22;
const NOTE_HEIGHT = 28;
const NOTE_PADDING = 10;
/** Room beside a label for the arrow head, and beside anything next to a lifeline. */
const LABEL_MARGIN = 20;
const LIFELINE_MARGIN = 12;
const LOOP_WIDTH = 36;
const LOOP_HEIGHT = 26;
const STEP_GAP = 18;

export type TextBox = Box & { text: string };
export type SequenceLayout = Box & {
    title: TextBox | null;
    heads: TextBox[];
    lifelines: { x: number; top: number; bottom: number }[];
    steps: {
        /** The last point is the tip of the arrow. A call to itself has four points. */
        arrow: Point[];
        reply: boolean;
        label: TextBox | null;
        result: TextBox | null;
    }[];
    /** Shown while there is nothing to draw, so the shape can still be seen and clicked. */
    empty: TextBox | null;
};

/** Centre of each column, moved right only as far as its text needs. */
function columnCentres(participants: string[], steps: SequenceStep[]): number[] {
    const needs = participants.map(() => new Map<number, number>());
    const need = (left: number, right: number, distance: number) => {
        if (left < 0 || right >= participants.length) return;
        needs[right].set(left, Math.max(distance, needs[right].get(left) ?? 0));
    };
    const headWidths = participants.map(name => widthOf(cut(name, SHOWN_NAME)) + 2 * HEAD_PADDING);
    for (let i = 1; i < participants.length; i++) need(i - 1, i, (headWidths[i - 1] + headWidths[i]) / 2 + HEAD_GAP);

    for (const step of steps) {
        const from = participants.indexOf(step.from);
        const to = participants.indexOf(step.to);
        const label = widthOf(cut(step.label, SHOWN_TEXT));
        if (from === to) need(to, to + 1, LOOP_WIDTH + 2 * LIFELINE_MARGIN + label);
        else need(Math.min(from, to), Math.max(from, to), label + 2 * LABEL_MARGIN);
        if (step.result) {
            const half = widthOf(cut(step.result, SHOWN_TEXT)) / 2 + NOTE_PADDING + LIFELINE_MARGIN;
            need(to - 1, to, half);
            need(to, to + 1, half);
        }
    }

    const centres: number[] = [];
    needs.forEach(distances => centres.push(Math.max(0, ...[...distances].map(([left, distance]) => centres[left] + distance))));
    return centres;
}

const shiftBox = <T extends Box>(box: T, dx: number, dy: number): T => ({ ...box, x: box.x + dx, y: box.y + dy });

function shiftLayout(layout: SequenceLayout, dx: number, dy: number): SequenceLayout {
    const move = (box: TextBox | null) => box && shiftBox(box, dx, dy);
    return {
        ...shiftBox(layout, dx, dy),
        title: move(layout.title),
        heads: layout.heads.map(head => shiftBox(head, dx, dy)),
        lifelines: layout.lifelines.map(l => ({ x: l.x + dx, top: l.top + dy, bottom: l.bottom + dy })),
        steps: layout.steps.map(step => ({
            arrow: step.arrow.map(p => ({ x: p.x + dx, y: p.y + dy })),
            reply: step.reply,
            label: move(step.label),
            result: move(step.result)
        })),
        empty: move(layout.empty)
    };
}

/** The whole diagram with its top left corner at 0, 0. */
function buildLayout(title: string, text: string): SequenceLayout {
    const { participants, steps } = parseSequence(text);
    const centres = columnCentres(participants, steps);
    const centred = (value: string, x: number, y: number, height: number, padding = 0): TextBox => {
        const width = widthOf(value) + 2 * padding;
        return { text: value, x: x - width / 2, y, width, height };
    };

    let y = PADDING;
    const shownTitle = tidy(title, SHOWN_TEXT);
    const titleTop = y;
    if (shownTitle) y += TITLE_HEIGHT + 10;

    const heads = participants.map((name, i) => centred(cut(name, SHOWN_NAME), centres[i], y, HEAD_HEIGHT, HEAD_PADDING));
    const lifelineTop = y + HEAD_HEIGHT;
    if (participants.length > 0) y = lifelineTop + STEP_GAP;

    const placed = steps.map(step => {
        const from = centres[participants.indexOf(step.from)];
        const to = centres[participants.indexOf(step.to)];
        const words = cut(step.label, SHOWN_TEXT);
        let label: TextBox | null = null;
        let arrow: Point[];
        if (from === to) {
            const right = to + LOOP_WIDTH;
            arrow = [{ x: to, y }, { x: right, y }, { x: right, y: y + LOOP_HEIGHT }, { x: to, y: y + LOOP_HEIGHT }];
            if (words) {
                label = { text: words, x: right + LIFELINE_MARGIN, y: y + (LOOP_HEIGHT - TEXT_HEIGHT) / 2, width: widthOf(words), height: TEXT_HEIGHT };
            }
            y += LOOP_HEIGHT;
        } else {
            if (words) {
                label = centred(words, (from + to) / 2, y, TEXT_HEIGHT);
                y += TEXT_HEIGHT + 4;
            } else y += 8;
            arrow = [{ x: from, y }, { x: to, y }];
        }
        let result: TextBox | null = null;
        if (step.result) {
            result = centred(cut(step.result, SHOWN_TEXT), to, y + 10, NOTE_HEIGHT, NOTE_PADDING);
            y += 10 + NOTE_HEIGHT;
        }
        y += STEP_GAP;
        return { arrow, reply: step.reply, label, result };
    });

    const boxes = [...heads, ...placed.flatMap(step => [step.label, step.result])].filter(box => box !== null);
    const left = Math.min(...(boxes.length ? boxes.map(box => box.x) : [0]));
    const right = Math.max(0, ...boxes.map(box => box.x + box.width), ...placed.flatMap(step => step.arrow.map(p => p.x)));
    const titleBox = shownTitle
        ? { text: shownTitle, x: left, y: titleTop, width: Math.ceil(Array.from(shownTitle).length * TITLE_CHAR_WIDTH), height: TITLE_HEIGHT }
        : null;
    const width = Math.max(MIN_WIDTH, Math.max(right - left, titleBox?.width ?? 0) + 2 * PADDING);
    const empty = participants.length === 0 ? centred("No steps yet", left - PADDING + width / 2, y, 2 * TEXT_HEIGHT) : null;
    if (empty) y += empty.height;

    // The box starts one padding left of the leftmost thing, and moving it to 0 moves the rest
    return shiftLayout({
        x: left - PADDING, y: 0, width, height: y + PADDING,
        title: titleBox,
        heads,
        lifelines: centres.map(x => ({ x, top: lifelineTop, bottom: y })),
        steps: placed,
        empty
    }, PADDING - left, 0);
}

const CACHE_SIZE = 50;
// Keyed by the words, not the shape: shapes are moved and replaced in place
const cache = new Map<string, { base: SequenceLayout; placed: SequenceLayout }>();

/** Everything needed to draw the diagram, in board positions. Shared between calls, so do not change it. */
export function layoutSequence(shape: SequenceShape): SequenceLayout {
    const title = shape.title.slice(0, MAX_SEQUENCE_TITLE);
    const text = shape.text.slice(0, MAX_SEQUENCE_CHARS);
    const key = `${title}\n${text}`;
    let entry = cache.get(key);
    if (!entry) {
        const base = buildLayout(title, text);
        entry = { base, placed: base };
        if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
        cache.set(key, entry);
    }
    if (entry.placed.x !== shape.x || entry.placed.y !== shape.y) entry.placed = shiftLayout(entry.base, shape.x, shape.y);
    return entry.placed;
}

export function sequenceBox(shape: SequenceShape): Box {
    const { x, y, width, height } = layoutSequence(shape);
    return { x, y, width, height };
}

export type SequenceClass = { name: string; methods: string[] };
/** Put `insert` in place of the text between `from` and `to`. */
export type Suggestion = { insert: string; label: string; from: number; to: number };

const MAX_SUGGESTIONS = 8;

/** `+ park(v: Vehicle): Ticket` and `public Ticket park(Vehicle v)` as they are called: `park(v: Vehicle)`. */
function asCall(method: string): { insert: string; label: string } {
    const label = method.replace(/^\s*(?:[+\-#~]|(?:public|private|protected)\s)\s*/, "").replace(/\s+/g, " ").trim();
    const open = label.indexOf("(");
    if (open === -1) return { insert: label.split(":")[0].trim(), label };
    const start = label.slice(0, open).trimEnd().lastIndexOf(" ") + 1;
    let depth = 0;
    let end = open;
    for (; end < label.length; end++) {
        if (label[end] === "(") depth++;
        else if (label[end] === ")" && --depth === 0) break;
    }
    return { insert: label.slice(start, end + 1), label };
}

/**
 * What could finish the word at the caret: names on either side of the arrow (classes on
 * the board, then names already used here), and after ":" the methods of the class called.
 */
export function suggestions(text: string, caret: number, classes: SequenceClass[]): Suggestion[] {
    const lineStart = text.slice(0, caret).lastIndexOf("\n") + 1;
    const newline = text.indexOf("\n", caret);
    const lineEnd = newline === -1 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd);
    const at = caret - lineStart;
    if (isComment(line)) return [];

    const parts = splitLine(line);
    let start = 0;
    let end = parts ? parts.arrowStart : line.length;
    let options: { insert: string; label: string }[];
    if (parts && at > parts.arrowStart && at < parts.targetStart) return [];
    if (parts && parts.colon !== -1 && at > parts.colon) {
        // What comes back in a reply is a value, not a method of the receiver
        if (isReply(parts.arrow)) return [];
        start = parts.colon + 1;
        end = parts.result === -1 ? line.length : parts.result;
        const target = line.slice(parts.targetStart, parts.colon).replace(/\s+/g, " ").trim();
        const called = classes.find(c => c.name.trim() === target)
            ?? classes.find(c => c.name.trim().toLowerCase() === target.toLowerCase());
        options = (called?.methods ?? []).map(asCall);
    } else {
        if (parts && at >= parts.targetStart) {
            start = parts.targetStart;
            end = [parts.colon, parts.result].find(mark => mark !== -1) ?? line.length;
        }
        const others = parseSequence(`${text.slice(0, lineStart)}\n${text.slice(lineEnd)}`).participants;
        const names = [...classes.map(c => c.name.replace(/\s+/g, " ").trim()), ...others];
        options = names.map(name => ({ insert: name, label: name }));
    }

    // Only at the end of a word, so that accepting never swallows what follows the caret
    if (at > end || line.slice(at, end).trim()) return [];
    const typed = line.slice(start, at);
    const from = lineStart + start + (typed.length - typed.trimStart().length);
    const query = typed.trim().toLowerCase();
    if (query && options.some(option => option.insert === typed.trim())) return [];
    const seen = new Set<string>();
    return options
        .filter(({ insert }) => insert && insert.toLowerCase().startsWith(query) && !seen.has(insert) && seen.add(insert))
        .slice(0, MAX_SUGGESTIONS)
        .map(option => ({ ...option, from, to: caret }));
}

/** The steps as numbered lines, for the AI interviewer. Empty if there are none. */
export function sequenceToText(shape: SequenceShape): string {
    const { steps } = parseSequence(shape.text);
    if (steps.length === 0) return "";
    const title = tidy(shape.title, MAX_SEQUENCE_TITLE);
    return [
        `Sequence${title ? ` "${title}"` : ""}:`,
        ...steps.map(({ from, to, label, result, reply }, i) =>
            `${i + 1}. ${from} ${reply ? "replies to" : "calls"} ${to}${label ? `: ${label}` : ""}${result ? ` (then: ${result})` : ""}`)
    ].join("\n");
}
