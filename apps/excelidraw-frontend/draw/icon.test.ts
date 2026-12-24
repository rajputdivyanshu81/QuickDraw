import { describe, expect, it } from "vitest";
import icons from "../config/board-icons.json";
import { mergeWhileDragging } from "./edits";
import { MAX_ICON_LABEL, MAX_ICON_SIZE, MIN_ICON_SIZE, freePlace, iconArea, resizeIcon, type IconShape } from "./icon";
import { cloneShape, moveShape, parseShape, type Shape } from "./shapes";

const icon = (change: Partial<IconShape> = {}) =>
    ({ type: "icon", id: "a", path: "M2 2h20v20z", label: "Server", x: 100, y: 100, size: 64, ...change }) as Shape & IconShape;

describe("what is accepted from other people", () => {
    it("keeps every icon of the list as it is", () => {
        for (const { name, path, line } of icons as { name: string; path: string; line?: boolean }[]) {
            const shape = icon({ path, label: name, ...(line && { line }) });
            expect(parseShape(JSON.parse(JSON.stringify(shape))), name).toEqual(shape);
        }
    });
    it("refuses a drawing that is missing, too long or not a path", () => {
        for (const path of [undefined, 5, "", "M".repeat(20_000), "url(https://example.com)", "<script>"]) {
            expect(parseShape({ ...icon(), path })).toBeNull();
        }
        expect(parseShape({ ...icon(), size: "64" })).toBeNull();
    });
    it("limits the size and the label", () => {
        expect(parseShape(icon({ size: -5 }))).toMatchObject({ size: MIN_ICON_SIZE });
        expect(parseShape(icon({ size: 1e9 }))).toMatchObject({ size: MAX_ICON_SIZE });
        expect((parseShape(icon({ label: "x".repeat(500) })) as IconShape).label).toHaveLength(MAX_ICON_LABEL);
        expect(parseShape({ ...icon(), label: 7 })).toMatchObject({ label: "" });
    });
});

it("keeps lines relative where Lucide leaves out the letter", () => {
    // "m15.5 9.5-2 2" is a move and then a line. Read as "M15.5 9.5-2 2", the line would go to -2 2.
    const worker = (icons as { name: string; path: string }[]).find(({ name }) => name === "Worker")!;
    expect(worker.path).toMatch(/M[\d.-]+ [\d.-]+l/);
});

it("resizes from every corner and leaves the opposite one where it is", () => {
    const start = icon();
    expect(resizeIcon(start, "se", { x: 200, y: 150 })).toEqual({ x: 100, y: 100, size: 100 });
    expect(resizeIcon(start, "nw", { x: 64, y: 90 })).toEqual({ x: 64, y: 64, size: 100 });
    expect(resizeIcon(start, "ne", { x: 180, y: 120 })).toEqual({ x: 100, y: 84, size: 80 });
    expect(resizeIcon(start, "sw", { x: 84, y: 120 })).toEqual({ x: 84, y: 100, size: 80 });
    // Pulled past the other corner
    expect(resizeIcon(start, "se", { x: 0, y: 0 })).toEqual({ x: 100, y: 100, size: MIN_ICON_SIZE });
});

it("puts icons beside each other", () => {
    const board: Shape[] = [];
    for (let i = 0; i < 25; i++) board.push({ ...icon(), id: String(i), ...freePlace(board, { x: 0, y: 0 }) });
    expect(board[0]).toMatchObject({ x: -32, y: -32 });
    expect(new Set(board.map((s) => s.type === "icon" && `${s.x} ${s.y}`)).size).toBe(25);
    expect(freePlace(board, { x: 0, y: 0 })).toEqual({ x: -32, y: -32 }); // full, so on top again
});

it("counts a long label in the area that a picture has to show", () => {
    const area = iconArea(icon({ label: "Google Kubernetes Engine" }));
    expect(area.x).toBeLessThan(100);
    expect(area.width).toBeGreaterThan(64);
    expect(area.y + area.height).toBeGreaterThan(164);
    expect(iconArea(icon({ label: "" }))).toEqual({ x: 100, y: 100, width: 64, height: 64 });
});

it("moves, and keeps a new name that arrives while it is dragged", () => {
    const ours = cloneShape(icon());
    moveShape(ours, 10, -10);
    expect(ours).toMatchObject({ x: 110, y: 90 });
    expect(mergeWhileDragging(ours, icon({ label: "API" }))).toMatchObject({ x: 110, y: 90, label: "API" });
});
