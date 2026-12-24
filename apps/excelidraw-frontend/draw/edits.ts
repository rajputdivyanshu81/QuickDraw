/** Changes to the board that can be undone, sent to the room and tested without a canvas. */
import { cloneShape, moveShape, newShapeId, type Shape } from "./shapes";

/** No `before` means the shape was added; no `after` means it was deleted. */
export type Change = { before?: Shape; after?: Shape };
/** One undo step. */
export type Edit = Change[];

export type OutgoingMessage =
    | { type: "chat"; message: string }
    | { type: "update_shape"; shape: Shape }
    | { type: "delete_shape"; shapeId: string };

/** Connectors attached to any of these boxes. */
function attachedConnectors(shapes: Shape[], ids: Set<string>): Shape[] {
    return shapes.filter(s => s.type === "connector" && !ids.has(s.id) && (ids.has(s.fromId) || ids.has(s.toId)));
}

/** The fields of `after` that differ, so saving does not undo what someone else changed meanwhile. */
export function changedFields<T extends object>(before: object, after: T): Partial<T> {
    const old = before as Record<string, unknown>;
    return Object.fromEntries(
        Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(old[key]))
    ) as Partial<T>;
}

/** Someone else's version of a shape this user is dragging: their content, our position. */
export function mergeWhileDragging(ours: Shape, theirs: Shape): Shape {
    if (ours.type === "class" && theirs.type === "class") return { ...theirs, x: ours.x, y: ours.y, width: ours.width };
    if (ours.type === "sequence" && theirs.type === "sequence") return { ...theirs, x: ours.x, y: ours.y };
    if (ours.type === "icon" && theirs.type === "icon") return { ...theirs, x: ours.x, y: ours.y, size: ours.size };
    return ours;
}

/** Deletes shapes together with the connectors attached to them. Connectors go first. */
export function deletionOf(shapes: Shape[], ids: string[]): Edit {
    const wanted = new Set(ids);
    const doomed = shapes.filter(s => wanted.has(s.id));
    return [...attachedConnectors(shapes, wanted), ...doomed].map(before => ({ before: cloneShape(before) }));
}

/** Applies an edit to `shapes` in place and returns what to tell the room. */
export function applyEdit(shapes: Shape[], edit: Edit): OutgoingMessage[] {
    const messages: OutgoingMessage[] = [];
    for (const { before, after } of edit) {
        const id = (after ?? before)?.id;
        const index = shapes.findIndex(s => s.id === id);
        if (after && before) {
            // Someone else deleted it: an update would bring it back unsaved
            if (index === -1) continue;
            shapes[index] = cloneShape(after);
            messages.push({ type: "update_shape", shape: shapes[index] });
        } else if (after) {
            if (index !== -1) continue;
            shapes.push(cloneShape(after));
            messages.push({ type: "chat", message: JSON.stringify({ shape: after }) });
        } else if (before) {
            if (index === -1) continue;
            shapes.splice(index, 1);
            messages.push({ type: "delete_shape", shapeId: before.id });
        }
    }
    return messages;
}

const reverse = (edit: Edit): Edit => edit.map(({ before, after }) => ({ before: after, after: before })).reverse();

/**
 * Adds connectors that were attached to a box since the edit was made, so undoing
 * "add box" takes them away too and redo brings them back.
 */
function withAttached(shapes: Shape[], edit: Edit): Edit {
    const removed = new Set(edit.filter(c => !c.after && c.before).map(c => c.before!.id));
    return [...attachedConnectors(shapes, removed).map(before => ({ before: cloneShape(before) })), ...edit];
}

export class History {
    private undoStack: Edit[] = [];
    private redoStack: Edit[] = [];
    private openGroup: string | undefined;

    /** Edits in a row with the same `group`, such as typing in one diagram, become one undo step. */
    record(edit: Edit, group?: string) {
        if (edit.length === 0) return;
        const last = this.undoStack.at(-1);
        const continues = group !== undefined && group === this.openGroup && last?.length === 1 && edit.length === 1;
        this.openGroup = group;
        if (continues) {
            last[0]!.after = edit[0]!.after && cloneShape(edit[0]!.after);
            this.redoStack.length = 0;
            return;
        }
        this.undoStack.push(edit.map(({ before, after }) => ({
            before: before && cloneShape(before),
            after: after && cloneShape(after)
        })));
        this.redoStack.length = 0;
    }

    undo(shapes: Shape[]): OutgoingMessage[] {
        this.openGroup = undefined;
        const edit = this.undoStack.pop();
        if (!edit) return [];
        const backwards = withAttached(shapes, reverse(edit));
        this.redoStack.push(reverse(backwards));
        return applyEdit(shapes, backwards);
    }

    redo(shapes: Shape[]): OutgoingMessage[] {
        this.openGroup = undefined;
        const edit = this.redoStack.pop();
        if (!edit) return [];
        const forwards = withAttached(shapes, edit);
        this.undoStack.push(forwards);
        return applyEdit(shapes, forwards);
    }
}

/**
 * The board after a reconnect: the saved one, except for shapes in `recent`. Those changed
 * here or arrived since, so the copy on this board is newer than what was fetched.
 */
export function mergeSaved(local: Shape[], saved: Shape[], recent: Set<string>): Shape[] {
    const mine = new Map(local.map(s => [s.id, s]));
    const merged = saved.flatMap(s => (recent.has(s.id) ? mine.get(s.id) ?? [] : s));
    const known = new Set(saved.map(s => s.id));
    return [...merged, ...local.filter(s => recent.has(s.id) && !known.has(s.id))];
}

/** What to put on the clipboard: the chosen shapes, plus connectors whose two boxes are both chosen. */
export function copyShapes(shapes: Shape[], ids: string[]): Shape[] {
    const chosen = new Set(ids);
    return shapes
        .filter(s => s.type === "connector" ? chosen.has(s.fromId) && chosen.has(s.toId) : chosen.has(s.id))
        .map(cloneShape);
}

/** Fresh copies with new ids. Connectors are re-pointed at the pasted boxes, or dropped if a box was not copied. */
export function pasteShapes(copied: Shape[], offset = 20): Shape[] {
    const newIds = new Map(copied.map(s => [s.id, newShapeId()]));
    const pasted: Shape[] = [];
    for (const original of copied) {
        const shape = cloneShape(original);
        shape.id = newIds.get(original.id)!;
        if (shape.type === "connector") {
            const fromId = newIds.get(shape.fromId);
            const toId = newIds.get(shape.toId);
            if (!fromId || !toId) continue;
            shape.fromId = fromId;
            shape.toId = toId;
        }
        moveShape(shape, offset, offset);
        pasted.push(shape);
    }
    return pasted;
}

