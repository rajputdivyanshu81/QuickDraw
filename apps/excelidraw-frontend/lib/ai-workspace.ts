import type { Shape } from "../draw/shapes";
import { timeLeft } from "./interview-stages";

/** What the AI interviewer sees. Must match src/workspace.ts in ai-interviewer-agent, which enforces the limits again. */
export const WORKSPACE_TOPIC = "quickdraw.workspace";
/** A JPEG of the board, for an AI that can see pictures. Must match src/board-picture.ts there. */
export const PICTURE_TOPIC = "quickdraw.board-picture";
/** In characters. */
export const LIMITS = { diagram: 8_000, code: 8_000, notes: 4_000, problem: 3_000, added: 1_500, together: 16_000 };
export const SEND_INTERVAL_MS = 3_000;
const CUT = "\n(the rest is left out)";

export interface Work {
    /** The last design screen that was open. null in an interview, where the server knows it. */
    round: "hld" | "lld" | null;
    /** The shared stage and timer of an interview. */
    stage: { name: string | null; stageEndsAt: string | null; pausedSeconds: number | null; offset: number } | null;
    /** null: nobody opened the notes here yet, so this browser does not know them. */
    notes: string | null;
    code: string;
    /** The name of the file that is open. */
    openFile: string | null;
    /** `added`: requirements that came later. */
    problem: { id: string | null; text: string; added: string } | null;
}

/** The work as the room has it now. The words for the board are worked out only when they can be sent. */
export interface RoomWork extends Work {
    /** The shapes themselves and no copy, so only read them. */
    shapes: Shape[];
    /** Goes up when the board may have changed. */
    version: number;
}

export interface Signs {
    /** Goes up while the person does something. */
    activity: number;
    /** They are in our own video call. */
    inCall: boolean;
}

/** The same for two boards that look the same, to tell a change from a board that only moved on the screen. */
export function boardPrint(shapes: Shape[]): string {
    return shapes.map((shape) => {
        // A picture and a line drawn by hand can be very long
        if (shape.type === "image") return JSON.stringify({ ...shape, data: undefined });
        if (shape.type !== "pencil") return JSON.stringify(shape);
        let x = 0, y = 0;
        for (const point of shape.points) {
            x += point.x;
            y += point.y;
        }
        return JSON.stringify({ ...shape, points: [shape.points.length, x, y] });
    }).join("\n");
}

/** Always says when something is missing, so that nobody takes a long text for a short one. */
const shorten = (text: string, max: number) => (text.length <= max ? text : text.slice(0, Math.max(0, max - CUT.length)) + CUT);

/** The end of a long text is cut, and that must not be the file they are writing in. */
function openFileFirst(code: string, name: string | null): string {
    if (name === null) return code;
    const files = code.split(/\n\n(?=\/\/ File: )/), at = files.findIndex((file) => file.startsWith(`// File: ${name}\n`));
    return at > 0 ? [files[at], ...files.slice(0, at), ...files.slice(at + 1)].join("\n\n") : code;
}

/** The message for the AI. `same` is equal for two messages when only time went by between them. */
export function packWork({ round, stage, notes, problem, ...work }: Work, diagram: string, signs: Signs, now: number): { text: string; same: string } {
    const code = shorten(openFileFirst(work.code, work.openFile), LIMITS.code);
    const added = shorten(problem?.added ?? "", LIMITS.added);
    const about = problem && { id: problem.id, text: shorten(problem.text, LIMITS.problem - added.length), added };
    // The notes are cut first, and then the board
    let left = LIMITS.together - code.length - (about ? about.text.length + added.length : 0);
    const board = shorten(diagram, Math.min(LIMITS.diagram, left));
    left -= board.length;
    const message = {
        round,
        stage: stage && { name: stage.name, secondsLeft: timeLeft(stage, now), paused: stage.pausedSeconds !== null },
        diagram: board,
        code,
        notes: notes === null ? null : shorten(notes, Math.min(LIMITS.notes, left)),
        problem: about,
        ...signs,
    };
    return {
        text: JSON.stringify(message),
        same: JSON.stringify({ ...message, stage: stage && [stage.name, stage.stageEndsAt, stage.pausedSeconds] }),
    };
}
