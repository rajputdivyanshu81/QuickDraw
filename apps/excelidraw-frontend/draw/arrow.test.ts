import { describe, expect, it } from "vitest";
import { MAX_ARROW_LABEL, aimArrows, arrowLabelBox, arrowLabelElements, outlineOf, shapeAtEnd, shapeFinder, type ArrowShape } from "./arrow";
import { cloneShape, parseShape, type Shape } from "./shapes";

type Arrow = ArrowShape & { id: string };
const arrow = (startX: number, startY: number, endX: number, endY: number, more: Partial<Arrow> = {}) =>
    ({ type: "arrow", id: "a", startX, startY, endX, endY, ...more }) as Arrow;
const rect = (id: string, x: number, y: number, width = 100, height = 60): Shape => ({ type: "rect", id, x, y, width, height });
const icon = (id: string, x: number, y: number, label = "") => ({ type: "icon", id, path: "M2 2h20v20z", label, x, y, size: 64 }) as Shape & { type: "icon" };
const text = (id: string, words: string, x: number, y: number): Shape => ({ type: "text", id, text: words, x, y });
const aimed = (shapes: Shape[], id = "a") => { aimArrows(shapes); return shapes.find(s => s.id === id) as Arrow; };
const ends = ({ startX, startY, endX, endY }: Arrow) => [startX, startY, endX, endY].map(n => Math.round(n * 100) / 100);

describe("an arrow joined to shapes", () => {
    it("goes from edge to edge, and follows when one of them moves", () => {
        const from = rect("from", 0, 0), to = rect("to", 300, 0);
        const board = [from, to, arrow(9, 9, 9, 9, { fromId: "from", toId: "to" })];
        expect(ends(aimed(board))).toEqual([100, 30, 300, 30]);
        Object.assign(to, { x: 0, y: 200 });
        expect(ends(aimed(board))).toEqual([50, 60, 50, 200]);
    });

    it("keeps its loose end where it is", () => {
        const board = [rect("from", 0, 0), arrow(9, 9, 400, 30, { fromId: "from" })];
        expect(ends(aimed(board))).toEqual([100, 30, 400, 30]);
        board[1] = arrow(400, 30, 9, 9, { toId: "from" });
        expect(ends(aimed(board))).toEqual([400, 30, 100, 30]);
    });

    it("stops at a circle, not at the box around it", () => {
        const circle: Shape = { type: "circle", id: "c", centerX: 0, centerY: 0, radius: 50 };
        const { endX, endY } = aimed([circle, arrow(200, 200, 0, 0, { toId: "c" })]);
        expect(Math.hypot(endX, endY)).toBeCloseTo(50);
        expect(endX).toBeCloseTo(endY);
    });

    it("does not run through the name below an icon", () => {
        const board = [icon("top", 0, 0, "Load balancer"), icon("below", 0, 300), arrow(0, 0, 0, 0, { fromId: "top", toId: "below" })];
        const name = outlineOf(board[0]!)!.label!;
        const { startY, startX, endY } = aimed(board);
        expect(startX).toBeCloseTo(32);
        expect(startY).toBeCloseTo(name.y + name.height);
        expect(startY).toBeGreaterThan(80);
        expect(endY).toBeCloseTo(294);
        // Sideways the name is not in the way
        expect(ends(aimed([board[0]!, icon("side", 300, 0), arrow(0, 0, 0, 0, { fromId: "top", toId: "side" })]))).toEqual([70, 32, 294, 32]);
    });

    it("runs beside another arrow between the same two shapes, whichever way they point", () => {
        const board = [icon("x", 0, 0), icon("y", 300, 0), arrow(0, 0, 0, 0, { id: "ask", fromId: "x", toId: "y" }), arrow(0, 0, 0, 0, { id: "tell", fromId: "y", toId: "x" })];
        const [ask, tell] = [aimed(board, "ask"), aimed(board, "tell")];
        expect(ask.startY).toBeCloseTo(ask.endY);
        expect(Math.abs(ask.startY - tell.startY)).toBeGreaterThan(20);
        expect([ask.startX, tell.endX]).toEqual([70, 70]);
    });

    it("can still be seen when the shapes cover each other", () => {
        expect(ends(aimed([rect("from", 0, 0), rect("to", 40, 0), arrow(9, 9, 9, 9, { fromId: "from", toId: "to" })]))).toEqual([50, 30, 90, 30]);
        // The loose end is inside the shape
        expect(ends(aimed([rect("from", 0, 0), arrow(9, 9, 80, 30, { fromId: "from" })]))).toEqual([50, 30, 80, 30]);
    });

    it("stays where it was last when a shape is missing or cannot be joined", () => {
        const loose = arrow(1, 2, 30, 40, { fromId: "gone", toId: "line" });
        expect(ends(aimed([{ type: "line", id: "line", startX: 0, startY: 0, endX: 9, endY: 9 }, loose]))).toEqual([1, 2, 30, 40]);
        expect(ends(aimed([rect("same", 0, 0), arrow(1, 2, 30, 40, { fromId: "same", toId: "same" })]))).toEqual([1, 2, 30, 40]);
    });

    it("leaves arrows from before as they are", () => {
        const old = arrow(1, 2, 30, 40), board = [rect("r", 0, 0), old];
        const copy = cloneShape(old as Shape);
        aimArrows(board);
        expect(board[1]).toEqual(copy);
    });
});

describe("the shape under the end of an arrow", () => {
    const at = (shapes: Shape[], line: Arrow, reach = 8) => [shapeAtEnd(shapes, line, "start", reach), shapeAtEnd(shapes, line, "end", reach)];

    it("is found inside it and a little outside", () => {
        const board = [rect("from", 0, 0), icon("to", 300, 0)];
        expect(at(board, arrow(50, 30, 332, 32))).toEqual(["from", "to"]);
        expect(at(board, arrow(105, 30, 290, 32))).toEqual(["from", "to"]);
        expect(at(board, arrow(130, 30, 270, 32))).toEqual([undefined, undefined]);
    });

    it("is the box and not the words in it", () => {
        const board = [rect("api", 0, 0), text("words", "API", 30, 35), text("alone", "Database", 300, 35)];
        expect(at(board, arrow(45, 30, 340, 30))).toEqual(["api", "alone"]);
    });

    it("is what is inside a frame, and not the frame around both ends", () => {
        const board = [icon("web", 100, 100), icon("db", 400, 100), rect("frame", 0, 0, 600, 300), text("title", "Private network", 200, 30)];
        expect(at(board, arrow(132, 132, 432, 132))).toEqual(["web", "db"]);
        expect(at(board, arrow(132, 132, 300, 250))).toEqual(["web", undefined]);
        // From outside, the frame itself can be meant
        expect(at(board, arrow(-200, 150, 300, 250))).toEqual([undefined, "frame"]);
        expect(at(board, arrow(-200, 132, 432, 132))).toEqual([undefined, "db"]);
    });

    it("is never the same one twice", () => {
        const board = [rect("r", 0, 0)];
        expect(at(board, arrow(10, 10, 90, 50))).toEqual([undefined, undefined]);
        expect(at(board, arrow(-5, 30, 105, 30))).toEqual([undefined, undefined]);
        // The start is already at the edge of its shape
        const joined = aimed([rect("r", 0, 0), arrow(0, 0, 400, 30, { fromId: "r" })]);
        expect(shapeAtEnd(board, { ...joined, endX: 40, endY: 30 }, "end", 8)).toBeUndefined();
    });

    it("is not one that cannot be seen or joined", () => {
        const board: Shape[] = [rect("dot", 50, 50, 0, 0), { type: "circle", id: "c", centerX: 50, centerY: 50, radius: 0 }, { type: "pencil", id: "p", points: [{ x: 50, y: 50 }, { x: 51, y: 51 }] }];
        expect(at(board, arrow(50, 50, 400, 50))).toEqual([undefined, undefined]);
    });

    it("is the same for all ends at once, and the first reach that finds one counts", () => {
        const board = [
            icon("web", 100, 100, "Web server"), rect("under", 380, 90), icon("db", 400, 100), rect("twin", 380, 90), rect("frame", 0, 0, 600, 300),
            text("title", "Private network", 200, 30), { type: "circle", id: "round", centerX: 700, centerY: 150, radius: 50 } as Shape
        ];
        const find = shapeFinder(board, [8]);
        for (let x = -50; x <= 800; x += 25) for (let y = -50; y <= 350; y += 25) for (const other of [{ x: 132, y: 132 }, { x: -200, y: -200 }]) {
            expect(find({ x, y }, other), `${x}, ${y}`).toBe(shapeAtEnd(board, arrow(x, y, other.x, other.y), "start", 8));
        }
        // Far away, and wider than anything on a real board
        const huge = shapeFinder([rect("far", 1e300, 0), rect("wide", -1e300, 0, 2e300), rect("small", -1e6, 0)], [8]);
        expect([huge({ x: -1e6, y: 30 }, { x: 0, y: 900 }), huge({ x: 9e5, y: 30 }, { x: 0, y: 900 }), huge({ x: 1e300, y: 30 }, { x: 0, y: 900 })]).toEqual(["small", "wide", "far"]);

        const near = shapeFinder([rect("a", 0, 0), rect("b", 130, 0)], [10, 25, 50]);
        expect([near({ x: 104, y: 30 }, { x: 126, y: 30 }), near({ x: 126, y: 30 }, { x: 104, y: 30 }), near({ x: 270, y: 30 }, { x: 900, y: 30 }), near({ x: 300, y: 30 }, { x: 900, y: 30 })])
            .toEqual(["a", "b", "b", undefined]);
    });

    it("works for shapes drawn from right to left", () => {
        expect(at([rect("r", 100, 60, -100, -60)], arrow(50, 30, 400, 30))).toEqual(["r", undefined]);
    });
});

describe("words on an arrow", () => {
    const touches = (line: Arrow) => {
        const box = arrowLabelBox(line);
        // Any point of the line that is inside the words
        return Array.from({ length: 101 }, (_, i) => i / 100).some(t => {
            const x = line.startX + (line.endX - line.startX) * t, y = line.startY + (line.endY - line.startY) * t;
            return x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
        });
    };

    it("are above a flat line and to the right of a steep one, whichever way it points", () => {
        for (const line of [arrow(0, 0, 200, 0, { label: "HTTP" }), arrow(200, 0, 0, 0, { label: "HTTP" })]) {
            const box = arrowLabelBox(line);
            expect(box.y + box.height).toBeLessThan(0);
            expect(box.x + box.width / 2).toBeCloseTo(100);
        }
        for (const line of [arrow(0, 0, 0.001, 200, { label: "HTTP" }), arrow(0, 200, 0.001, 0, { label: "HTTP" })]) expect(arrowLabelBox(line).x).toBeGreaterThan(0);
    });

    it("never cover the line", () => {
        for (let angle = 0; angle < 360; angle += 5) {
            const line = arrow(0, 0, 300 * Math.cos(angle * Math.PI / 180), 300 * Math.sin(angle * Math.PI / 180), { label: "a long label on it" });
            expect(touches(line), `${angle} degrees`).toBe(false);
        }
        expect(arrowLabelBox(arrow(5, 5, 5, 5, { label: "x" })).width).toBeGreaterThan(0); // no length at all
    });

    it("go on slides beside the arrow", () => {
        const [element] = arrowLabelElements(arrow(100, 100, 300, 100, { label: "Kafka" }), "#000000", { x: 100, y: 50 });
        if (element?.type !== "label") throw new Error("no label");
        expect(element).toMatchObject({ text: "Kafka", align: "center", color: "#000000" });
        expect(element.x + element.width / 2).toBeCloseTo(100);
        expect(element.y + element.height).toBeLessThan(50);
        expect(arrowLabelElements(arrow(0, 0, 9, 9), "#000000", { x: 0, y: 0 })).toEqual([]);
    });
});

it("drops a bad link or label from someone else, but keeps the arrow", () => {
    const good = arrow(0, 0, 10, 10, { fromId: "abc", toId: "row-12", label: "HTTP" });
    expect(parseShape(JSON.parse(JSON.stringify(good)))).toEqual(good);
    const bad = parseShape({ ...good, fromId: 5, toId: "a%", label: ["x"] });
    expect(bad).toEqual(arrow(0, 0, 10, 10));
    expect(Object.keys(bad!)).not.toContain("label");
    expect(parseShape({ ...good, label: "  " })).toEqual({ ...good, label: undefined });
    expect((parseShape({ ...good, label: "x".repeat(500) }) as Arrow).label).toHaveLength(MAX_ARROW_LABEL);
});
