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

/** Arrows joined to any of these shapes, as changes that leave them loose where they are now. */
function loosened(shapes: Shape[], ids: Set<string>): Edit {
    return shapes.flatMap(s => {
        if (s.type !== "arrow" || ids.has(s.id)) return [];
        const after = cloneShape(s);
        if (ids.has(after.fromId ?? "")) delete after.fromId;
        if (ids.has(after.toId ?? "")) delete after.toId;
        return after.fromId === s.fromId && after.toId === s.toId ? [] : [{ before: cloneShape(s), after }];
    });
}

/** The fields of `after` that differ, so saving does not undo what someone else changed meanwhile. */
export function changedFields<T extends object>(before: object, after: T): Partial<T> {
    const old = before as Record<string, unknown>;
    return Object.fromEntries(
        Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(old[key]))
    ) as Partial<T>;
}

/** The fields that dragging a shape or its corners changes. */
const PLACE: Record<Shape["type"], readonly string[]> = {
    rect: ["x", "y", "width", "height"],
    image: ["x", "y", "width", "height"],
    circle: ["centerX", "centerY", "radius"],
    line: ["startX", "startY", "endX", "endY"],
    arrow: ["startX", "startY", "endX", "endY", "fromId", "toId"],
    pencil: ["points"],
    text: ["x", "y"],
    class: ["x", "y", "width"],
    sequence: ["x", "y"],
    icon: ["x", "y", "size"],
    connector: [],
};

/** Someone else's version of a shape this user is dragging: their content, our position. */
export function mergeWhileDragging(ours: Shape, theirs: Shape): Shape {
    if (ours.type !== theirs.type) return ours;
    const place = PLACE[ours.type].map((key) => [key, (ours as Record<string, unknown>)[key]]);
    return { ...theirs, ...Object.fromEntries(place) };
}

/** Deletes shapes together with the connectors attached to them. Connectors go first. Arrows stay, but are loose. */
export function deletionOf(shapes: Shape[], ids: string[]): Edit {
    const wanted = new Set(ids);
    const doomed = shapes.filter(s => wanted.has(s.id));
    return [
        ...loosened(shapes, wanted),
        ...[...attachedConnectors(shapes, wanted), ...doomed].map(before => ({ before: cloneShape(before) }))
    ];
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
 * Adds what was attached to a box since the edit was made, so undoing "add box" takes its
 * connectors away too and makes its arrows loose, and redo brings that back.
 */
function withAttached(shapes: Shape[], edit: Edit): Edit {
    const removed = new Set(edit.filter(c => !c.after && c.before).map(c => c.before!.id));
    if (removed.size === 0) return edit;
    return [
        ...loosened(shapes, removed),
        ...attachedConnectors(shapes, removed).map(before => ({ before: cloneShape(before) })),
        // Not the arrows that were loosened when this was first done, because they can be elsewhere by now
        ...edit.filter(({ before, after }) => !(before && after?.type === "arrow"))
    ];
}

/**
 * Joins arrows again to the shapes that this edit brings back. Only the end that was left loose changes,
 * and only if it is still where it was left, so a new label, move or join by someone else is kept.
 */
function rejoined(shapes: Shape[], edit: Edit): Edit {
    const restored = new Set(edit.filter(c => c.after && !c.before).map(c => c.after!.id));
    return edit.flatMap(change => {
        const { before: loose, after: joined } = change;
        if (loose?.type !== "arrow" || joined?.type !== "arrow") return [change];
        const from = joined.fromId !== loose.fromId && restored.has(joined.fromId ?? "");
        const to = joined.toId !== loose.toId && restored.has(joined.toId ?? "");
        if (!from && !to) return [change];
        const now = shapes.find(s => s.id === loose.id);
        if (now?.type !== "arrow") return [];
        const after = cloneShape(now);
        if (from && !now.fromId && now.startX === loose.startX && now.startY === loose.startY) after.fromId = joined.fromId;
        if (to && !now.toId && now.endX === loose.endX && now.endY === loose.endY) after.toId = joined.toId;
        return after.fromId === now.fromId && after.toId === now.toId ? [] : [{ before: cloneShape(now), after }];
    });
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
        const backwards = withAttached(shapes, rejoined(shapes, reverse(edit)));
        this.redoStack.push(reverse(backwards));
        return applyEdit(shapes, backwards);
    }

    redo(shapes: Shape[]): OutgoingMessage[] {
        this.openGroup = undefined;
        const edit = this.redoStack.pop();
        if (!edit) return [];
        const forwards = withAttached(shapes, rejoined(shapes, edit));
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

/** What to put on the clipboard: the chosen shapes, plus connectors and arrows between two of them. */
export function copyShapes(shapes: Shape[], ids: string[]): Shape[] {
    const chosen = new Set(ids);
    const between = ({ fromId = "", toId = "" }: { fromId?: string; toId?: string }) => chosen.has(fromId) && chosen.has(toId);
    return shapes
        .filter(s => s.type === "connector" ? between(s) : chosen.has(s.id) || (s.type === "arrow" && between(s)))
        .map(cloneShape);
}

/**
 * Fresh copies with new ids. Connectors and arrows are re-pointed at the pasted boxes. If a box was
 * not copied, its connectors are dropped, and its arrows are loose at that end.
 */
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
        } else if (shape.type === "arrow") {
            shape.fromId = newIds.get(shape.fromId ?? "");
            shape.toId = newIds.get(shape.toId ?? "");
        }
        moveShape(shape, offset, offset);
        pasted.push(shape);
    }
    return pasted;
}

