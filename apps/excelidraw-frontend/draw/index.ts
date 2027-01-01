import axios from "axios";
import { HTTP_BACKEND } from "@/config";
import { cloneShape, moveShape, newShapeId, parseShape, shapesFromRows, type Point, type Shape } from "./shapes";
import { ARROW_LABEL_SIZE, MAX_ARROW_LABEL, aimArrows, arrowLabelBox, arrowLabelElements, drawArrow, outlineOf, shapeAtEnd, type ArrowEnd } from "./arrow";
import { History, applyEdit, copyShapes, deletionOf, mergeSaved, mergeWhileDragging, pasteShapes, type Edit, type OutgoingMessage } from "./edits";
import {
    CLASS_KINDS, DEFAULT_CLASS_WIDTH, MIN_CLASS_WIDTH, clampClassWidth, classAt, classBox, boxContains, edgeToEdge, isOnConnector, layoutConnectors, widthFor,
    type ClassContent, type ClassKind, type ClassShape, type ConnectorContent, type ConnectorShape, type Relation
} from "./uml";
import { drawClass, drawConnector } from "./uml-render";
import { umlSlideElements } from "./uml-slides";
import { ICON_SIZE, MAX_ICON_LABEL, drawIcon, freePlace, iconArea, iconFontSize, iconLabelBox, iconSlideElements, resizeIcon } from "./icon";
import { MAX_SHAPE_LABEL, drawPlainShape, labelElements, labelLayout, labelRoom, restyled, styleFor, textSizeOf, type PlainShape, type Style } from "./style";
import { textWidth } from "./text";
import { sequenceBox } from "./sequence";
import { drawSequence } from "./sequence-render";
import { LIGHT_SHEET, MARK, inkOn, isDark } from "./ink";
import { Pictures, drawImageShape, imageSlideElements } from "./pictures";
import { loadPicture, loadPictureFrom, setPictureStore } from "@/lib/pictures";
import type { ReconnectedDetail } from "@/lib/room-socket";
import { isTyping } from "@/lib/shortcuts";
import { PointerLayer } from "./pointers";

interface BoardOptions {
    /** `token` expires, but the board loads again after a reconnect. */
    getToken?: () => Promise<string | null>;
    /** Called shortly after the board changes. */
    onShapes?: (shapes: Shape[]) => void;
    /** An empty element above the canvas, for the pointers of the other people. */
    pointerLayer?: HTMLElement | null;
    /** Called with the number of other people in the room when it changes. */
    onOthers?: (count: number) => void;
    /** Called when other shapes are chosen, or when they get another look. */
    onChosen?: (shapes: Shape[]) => void;
}

export type Tool = "rect" | "circle" | "pencil" | "eraser" | "text" | "select" | "line" | "pan" | "ppt-capture" | "laser" | "arrow" | "marquee-copy" | "lasso-copy" | "class" | "connector" | "sequence";

export type UmlShape = Extract<Shape, { type: "class" | "connector" }>;
/** A class box or connector the user asked to edit, and where on the screen they did it. */
export type UmlTarget = { shape: UmlShape; clientX: number; clientY: number };
export type SequenceTarget = { shape: Extract<Shape, { type: "sequence" }> };

type Arrow = Extract<Shape, { type: "arrow" }>;
/** How far outside a shape an arrow can end and still be joined to it, and how far from its end it can be picked up. In pixels on the screen. */
const JOIN_REACH = 10;

type LaserPointerData = {
    points: { x: number, y: number, timestamp: number }[],
    name: string,
    lastUpdate: number
};

const isTextShape = (shape: Shape): shape is Extract<Shape, { type: "text" }> => {
    return shape.type === "text";
};

export async function initDraw(canvas: HTMLCanvasElement, roomId: string, socket: WebSocket, initialTool: Tool, token: string, onZoomChange?: (scale: number) => void, initialBackgroundColor: string = LIGHT_SHEET, onCapture?: (captureData: any) => void, onEdit?: (target: UmlTarget | SequenceTarget) => void, { getToken, onShapes, pointerLayer, onOthers, onChosen }: BoardOptions = {}) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pictures = new Pictures(picture => loadPicture(roomId, picture, freshToken), () => redraw());

    let selectedTool: Tool = initialTool;
    /** You can look around and point, but not change anything. */
    let readOnly = false;
    let selectedColor: string = "black";
    /** For the next shape. */
    let nextStyle: Style = {};
    let classKind: ClassKind = "class";
    let relation: Relation = "association";
    let backgroundColor: string = initialBackgroundColor;
    /** Behind exported pictures and slides. */
    let pictureColor: string = initialBackgroundColor;
    canvas.style.backgroundColor = initialBackgroundColor;

    // Identity for local laser/interactions
    let myUserId = "anon";
    try {
        const parts = token.split('.');
        if (parts.length >= 2) {
            const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
            myUserId = (payload.sub || payload.userId || "anon").toString();
        }
    } catch (e) {
        console.warn("Could not decode token for identity", e);
    }

    const existingShapes: Shape[] = [];
    const laserPointers = new Map<string, LaserPointerData>();

    // A shape can be deleted while older pages of the board are still loading
    const deletedWhileLoading = new Set<string>();
    let stopped = false;

    // Camera state
    const camera = { x: 0, y: 0, scale: 1 };

    const pointers = pointerLayer ? new PointerLayer(pointerLayer, roomId, socket, camera, onOthers) : null;

    const screenToWorld = (x: number, y: number) => {
        return {
            x: (x - camera.x) / camera.scale,
            y: (y - camera.y) / camera.scale
        };
    };

    const worldToScreen = (x: number, y: number) => {
        return {
            x: x * camera.scale + camera.x,
            y: y * camera.scale + camera.y
        };
    };

    /** Shapes changed since the last reconnect, while the saved board is being fetched. */
    let recent: Set<string> | null = null;

    socket.onmessage = (event) => {
        const parsedData = JSON.parse(event.data);
        noteRecent(parsedData);
        if (parsedData.type === "chat") {
            let shapeMessage;
            try {
                shapeMessage = JSON.parse(parsedData.message);
            } catch (e) {
                return;
            }

            const newShape = parseShape(shapeMessage?.shape);
            if (!newShape) return;
            deletedWhileLoading.delete(newShape.id);

            if (existingShapes.some(s => s.id === newShape.id)) return;

            existingShapes.push(newShape);
            redraw();
        } else if (parsedData.type === "delete_shape") {
            const shapeId = parsedData.shapeId;
            deletedWhileLoading.add(shapeId);
            const index = existingShapes.findIndex(s => s.id === shapeId);
            if (index !== -1) {
                existingShapes.splice(index, 1);
                syncSelection();
            }
            redraw();
        } else if (parsedData.type === "update_shape") {
            const updatedShape = parseShape(parsedData.shape);
            if (!updatedShape) return;
            receiveUpdate(updatedShape);
            redraw();
        } else if (parsedData.type === "laser_pointer") {
            const userId = parsedData.userId;
            const existing = laserPointers.get(userId);
            const newPoint = { x: parsedData.x, y: parsedData.y, timestamp: Date.now() };

            if (existing) {
                existing.points.push(newPoint);
                if (existing.points.length > 20) existing.points.shift();
                existing.lastUpdate = Date.now();
                existing.name = parsedData.name || existing.name;
            } else {
                laserPointers.set(userId, {
                    points: [newPoint],
                    name: parsedData.name || "User",
                    lastUpdate: Date.now()
                });
            }
            redraw();
        }
    }

    const freshToken = async () => (await getToken?.().catch(() => null)) || token;

    loadShapes(roomId, freshToken, page => {
        if (stopped) return false;
        for (const shape of page) {
            if (!deletedWhileLoading.has(shape.id) && !existingShapes.some(s => s.id === shape.id)) {
                existingShapes.push(shape);
            }
        }
        redraw();
        return true;
    });

    const handleReconnected = async (event: Event) => {
        const changed = new Set((event as CustomEvent<ReconnectedDetail>).detail.shapeIds);
        pictures.retry();
        recent = changed;
        const saved: Shape[] = [];
        const complete = await loadShapes(roomId, freshToken, page => {
            saved.push(...page);
            return !stopped && recent === changed;
        });
        if (stopped || recent !== changed) return; // closed, or reconnected again meanwhile
        recent = null;
        if (!complete) return; // keep what is on the board rather than lose part of it
        existingShapes.splice(0, existingShapes.length, ...mergeSaved(existingShapes, saved, changed));
        syncSelection();
        redraw();
    };
    socket.addEventListener("reconnected", handleReconnected);

    // Cleanup old laser pointers every 100ms
    const laserCleanupInterval = setInterval(() => {
        let changed = false;
        const now = Date.now();
        for (const [userId, data] of laserPointers.entries()) {
            if (now - data.lastUpdate > 1500) {
                laserPointers.delete(userId);
                changed = true;
            }
        }
        if (changed || laserPointers.size > 0) {
            redraw();
        }
    }, 50);

    const history = new History();

    let shapesTimer: ReturnType<typeof setTimeout> | undefined;
    const redraw = () => {
        const board = draftArrow ? [...existingShapes, draftArrow] : existingShapes;
        aimArrows(board);
        const joining = draftArrow ?? (draggedEnd ? selectedShape : null);
        renderScene(board, canvas, ctx, camera, backgroundColor, pictures, { selectedShape, selectedShapes, joining, laserPointers });
        pointers?.place();
        tellChosen();
        if (onShapes) shapesTimer ??= setTimeout(() => { shapesTimer = undefined; onShapes(existingShapes); }, 500);
    };

    /** null: a new board tells it once, because the page may still show what was selected on the last one. */
    let toldChosen: string | null = null;
    const tellChosen = () => {
        if (!onChosen) return;
        const chosen = selectedIds().flatMap(id => shapeById(id) ?? []);
        const now = JSON.stringify(chosen.map(s => [s.id, styleFor(s.type, s)]));
        if (now === toldChosen) return;
        toldChosen = now;
        onChosen(chosen.map(cloneShape));
    };

    const noteRecent = (message: { type: string; message?: string; shape?: { id: string }; shapeId?: string }) => {
        if (!recent) return;
        let id = message.shapeId ?? message.shape?.id;
        if (message.type === "chat") {
            try { id = JSON.parse(message.message!).shape?.id; } catch { return; }
        }
        if (id) recent.add(id);
    };

    const send = (message: OutgoingMessage) => {
        noteRecent(message);
        socket.send(JSON.stringify({ ...message, roomId }));
    };

    const shapeById = (id: string) => existingShapes.find(s => s.id === id);

    /** Makes a change on this board, tells the room, and keeps it as one undo step. */
    const commit = (edit: Edit, group?: string) => {
        if (readOnly) return;
        history.record(edit, group);
        applyEdit(existingShapes, edit).forEach(send);
        syncSelection();
        redraw();
    };

    /** Same, for shapes that were already changed in place by dragging. */
    const commitDragged = (before: Shape[]) => {
        const edit: Edit = [];
        for (const old of before) {
            const current = shapeById(old.id);
            if (current && JSON.stringify(current) !== JSON.stringify(old)) {
                edit.push({ before: old, after: current });
                send({ type: "update_shape", shape: current });
            }
        }
        history.record(edit);
    };

    /**
     * Shapes get replaced or removed when messages arrive, including the server's
     * copy of our own. Point the selection at what is on the board now.
     */
    const syncSelection = () => {
        selectedShapes = selectedShapes.flatMap(s => shapeById(s.id) ?? []);
        if (selectedShape) selectedShape = shapeById(selectedShape.id) ?? null;
        if (startDragShape && !shapeById(startDragShape.id)) {
            startDragShape = null;
            isResizing = false;
        }
    };

    const receiveUpdate = (updated: Shape) => {
        const index = existingShapes.findIndex(s => s.id === updated.id);
        if (index === -1) {
            existingShapes.push(updated);
            return;
        }
        // Do not pull a shape out of the user's hand. Letting go sends their version.
        const held = [startDragShape, ...(startDragShapes ?? [])].find(s => s?.id === updated.id);
        const moved = held && JSON.stringify(held) !== JSON.stringify(existingShapes[index]);
        existingShapes[index] = moved ? mergeWhileDragging(existingShapes[index], updated) : updated;
        // The drag goes on from where it began, so their new place must not become its start
        const startOf = (start: Shape) => moved ? mergeWhileDragging(start, cloneShape(updated)) : cloneShape(updated);
        if (startDragShape?.id === updated.id) {
            startDragShape = startOf(startDragShape);
            startDragShapeBox = null; // worked out again from the shape above
        }
        if (startDragShapes) startDragShapes = startDragShapes.map(s => s.id === updated.id ? startOf(s) : s);
        syncSelection();
    };

    const openEditor = (shape: Shape, clientX: number, clientY: number) => {
        if (shape.type === "class" || shape.type === "connector") {
            onEdit?.({ shape: cloneShape(shape), clientX, clientY });
        } else if (shape.type === "sequence") {
            onEdit?.({ shape: cloneShape(shape) });
        } else if (shape.type === "icon") {
            editIconLabel(shape);
        } else if (shape.type === "arrow") {
            editArrowLabel(shape);
        } else if (shape.type === "rect" || shape.type === "circle") {
            editShapeLabel(shape);
        }
    };

    /** The class box a press at the start point and a release at `end` would make. */
    const draftClass = (end: { x: number, y: number }): ClassShape => {
        const dragged = Math.abs(end.x - startX);
        const width = dragged >= MIN_CLASS_WIDTH ? clampClassWidth(dragged) : DEFAULT_CLASS_WIDTH;
        return {
            type: "class",
            kind: classKind,
            name: `New${CLASS_KINDS.find(k => k.kind === classKind)?.name}`,
            fields: [],
            methods: [],
            x: dragged >= MIN_CLASS_WIDTH ? Math.min(startX, end.x) : startX,
            y: startY,
            width
        };
    };

    let clicked = false;
    let startX = 0;
    let startY = 0;
    let currentPath: { x: number, y: number }[] = [];
    let copiedShapes: Shape[] = [];
    let selectedShape: Shape | null = null;
    let selectedShapes: Shape[] = [];
    let startDragShapes: Shape[] | null = null;
    let startDragShape: Shape | null = null;
    let startDragShapeBox: { x: number, y: number, width: number, height: number } | null = null;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    // Last pointer position while moving several shapes at once
    let groupDragX = 0;
    let groupDragY = 0;
    // The class box a new connector is being dragged from
    let connectFromId: string | null = null;
    let leftSourceBox = false;
    let isResizing = false;
    let resizeHandle: "nw" | "ne" | "sw" | "se" | null = null;
    /** The arrow that is being drawn. */
    let draftArrow: Arrow | null = null;
    let draftId = "";
    let looseStart = false;
    /** The end of the selected arrow or line that is being dragged. */
    let draggedEnd: ArrowEnd | null = null;

    let isSpacePressed = false;
    /** This press moves the board and does not draw. */
    let panning = false;

    const restingCursor = () => {
        if (isSpacePressed || readOnly || selectedTool === "pan") return "grab";
        return selectedTool === "select" ? "default" : selectedTool === "text" ? "text" : "crosshair";
    };

    const joinReach = () => JOIN_REACH / camera.scale;

    /** The arrow from the press to `to`, with its ends joined to what is under them. */
    const arrowTo = (to: Point, looseEnd: boolean): Arrow | null => {
        if (Math.hypot(to.x - startX, to.y - startY) <= 3) return null;
        const arrow: Arrow = { type: "arrow", id: draftId, startX, startY, endX: to.x, endY: to.y, color: selectedColor, ...styleFor("arrow", nextStyle) };
        const fromId = looseStart ? undefined : shapeAtEnd(existingShapes, arrow, "start", joinReach());
        const toId = looseEnd ? undefined : shapeAtEnd(existingShapes, arrow, "end", joinReach());
        return { ...arrow, ...(fromId && { fromId }), ...(toId && { toId }) };
    };

    /** What this tool makes between the press and `to`. Null for a click, which would leave something that nobody can see. */
    const plainShapeTo = (to: Point): PlainShape | null => {
        const width = to.x - startX, height = to.y - startY, length = Math.hypot(width, height);
        const look = { id: newShapeId(), color: selectedColor, ...styleFor(selectedTool, nextStyle) };
        if (selectedTool === "pencil") return { type: "pencil", points: currentPath, ...look };
        if (length * camera.scale <= 3) return null;
        if (selectedTool === "rect") return { type: "rect", x: startX, y: startY, width, height, ...look };
        if (selectedTool === "circle") return { type: "circle", centerX: startX, centerY: startY, radius: length, ...look };
        if (selectedTool === "line") return { type: "line", startX, startY, endX: to.x, endY: to.y, ...look };
        return null;
    };

    /** The end of the selected arrow or line that is at this point. */
    const endAt = (p: Point): ArrowEnd | null => {
        if (selectedTool !== "select" || (selectedShape?.type !== "arrow" && selectedShape?.type !== "line")) return null;
        const reach = joinReach();
        if (Math.hypot(p.x - selectedShape.endX, p.y - selectedShape.endY) <= reach) return "end";
        return Math.hypot(p.x - selectedShape.startX, p.y - selectedShape.startY) <= reach ? "start" : null;
    };

    /** Puts one end at the pointer. The end of an arrow is joined to what is there. */
    const moveEnd = (shape: Shape, end: ArrowEnd, to: Point, loose: boolean) => {
        if (shape.type !== "arrow" && shape.type !== "line") return;
        if (end === "start") [shape.startX, shape.startY] = [to.x, to.y];
        else [shape.endX, shape.endY] = [to.x, to.y];
        if (shape.type === "arrow") shape[end === "start" ? "fromId" : "toId"] = loose ? undefined : shapeAtEnd(existingShapes, shape, end, joinReach());
    };

    /** The dragged end follows the pointer. A click that shakes a little changes nothing. */
    const dragEnd = (shape: Shape, to: Point, loose: boolean) => {
        if (!draggedEnd) return;
        if (Math.hypot(to.x - startX, to.y - startY) * camera.scale > 3) moveEnd(shape, draggedEnd, to, loose);
        else Object.assign(shape, { fromId: undefined, toId: undefined }, startDragShape);
    };

    const selectedIds = () => selectedShape ? [selectedShape.id] : selectedShapes.map(s => s.id);

    const handleKeyDown = (e: KeyboardEvent) => {
        // Alt keeps an arrow loose. In some browsers it would also open the menu.
        if (e.key === "Alt" && (clicked || selectedTool === "arrow") && !isTyping(document.activeElement)) e.preventDefault();
        if (e.repeat || isTyping(document.activeElement)) return;

        if (e.code === "Space" && !isSpacePressed) {
            isSpacePressed = true;
            canvas.style.cursor = "grab";
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key === "c") {
            // Copy Shape
            if (selectedTool === "select" && selectedIds().length > 0) {
                const copied = copyShapes(existingShapes, selectedIds());
                if (copied.length > 0) copiedShapes = copied;
                e.preventDefault();
            }
        } else if ((e.ctrlKey || e.metaKey) && e.key === "v") {
            // Paste Shape
            if (copiedShapes.length > 0) {
                e.preventDefault();
                const pasted = pasteShapes(copiedShapes);
                commit(pasted.map(after => ({ after })));
                selectedShapes = pasted.flatMap(s => shapeById(s.id) ?? []);
                selectedShape = null;
                redraw();
            }
        } else if (e.key === "Delete" || e.key === "Backspace") {
            // Delete Shape
            const ids = selectedIds();
            if (selectedTool === "select" && ids.length > 0) {
                e.preventDefault();
                commit(deletionOf(existingShapes, ids));
            }
        }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
        if (e.code === "Space") {
            isSpacePressed = false;
            canvas.style.cursor = restingCursor();
        }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    let lastMouseX = 0;
    let lastMouseY = 0;

    const handleMouseDown = (e: MouseEvent) => {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;

        clicked = true;
        const worldPos = screenToWorld(e.offsetX, e.offsetY);
        const pressedEnd = endAt(worldPos);
        // Alt moves the board too, except with an arrow, where it keeps the end loose
        panning = e.button === 1 || selectedTool === "pan" || readOnly || isSpacePressed
            || (e.button === 0 && e.altKey && selectedTool !== "arrow" && !pressedEnd);
        if (panning) {
            canvas.style.cursor = "grabbing";
            return;
        }

        startX = worldPos.x;
        startY = worldPos.y;

        if (selectedTool === "arrow") {
            draftId = newShapeId();
            looseStart = e.altKey;
        } else if (selectedTool === "select") {
            draggedEnd = pressedEnd;
            if (selectedShape && draggedEnd) {
                startDragShape = cloneShape(selectedShape);
                return;
            }
            if (selectedShape && (selectedShape.type === "image" || selectedShape.type === "rect" || selectedShape.type === "pencil" || selectedShape.type === "class" || selectedShape.type === "icon")) {
                const handleSize = 8 / camera.scale;
                let hX, hY, hW, hH;
                if (selectedShape.type === "pencil" || selectedShape.type === "class" || selectedShape.type === "icon") {
                    const box = getShapeBoundingBox(selectedShape, ctx);
                    if (box) { hX = box.x; hY = box.y; hW = box.width; hH = box.height; }
                } else {
                    hX = selectedShape.x; hY = selectedShape.y; hW = selectedShape.width; hH = selectedShape.height;
                }
                
                if (hX !== undefined && hY !== undefined && hW !== undefined && hH !== undefined) {
                    const handles = [
                        { id: "nw" as const, x: hX, y: hY },
                        { id: "ne" as const, x: hX + hW, y: hY },
                        { id: "sw" as const, x: hX, y: hY + hH },
                        { id: "se" as const, x: hX + hW, y: hY + hH }
                    ];
                    const clickedHandle = handles.find(h =>
                        worldPos.x >= h.x - handleSize && worldPos.x <= h.x + handleSize &&
                        worldPos.y >= h.y - handleSize && worldPos.y <= h.y + handleSize
                    );
                    if (clickedHandle) {
                        isResizing = true;
                        resizeHandle = clickedHandle.id;
                        startDragShape = JSON.parse(JSON.stringify(selectedShape));
                        if (startDragShape?.type === "pencil") {
                            startDragShapeBox = getShapeBoundingBox(startDragShape, ctx) || null;
                        } else {
                            startDragShapeBox = null;
                        }
                        return;
                    }
                }
            }

            const clickedShape = findShapeAt(worldPos.x, worldPos.y, existingShapes, ctx);
            if (clickedShape) {
                if (selectedShapes.some(s => s.id === clickedShape.id)) {
                    startDragShapes = JSON.parse(JSON.stringify(selectedShapes));
                    groupDragX = worldPos.x;
                    groupDragY = worldPos.y;
                    selectedShape = null;
                } else {
                    selectedShapes = [];
                    selectedShape = clickedShape;
                    // Deep copy for undo history
                    startDragShape = JSON.parse(JSON.stringify(selectedShape));

                    if (selectedShape.type === "circle") {
                        dragOffsetX = worldPos.x - selectedShape.centerX;
                        dragOffsetY = worldPos.y - selectedShape.centerY;
                    } else if (selectedShape.type === "text" || selectedShape.type === "sequence") {
                        dragOffsetX = worldPos.x - selectedShape.x;
                        dragOffsetY = worldPos.y - selectedShape.y;
                    } else if (selectedShape.type === "pencil") {
                        dragOffsetX = worldPos.x;
                        dragOffsetY = worldPos.y;
                    } else if (selectedShape.type === "image" || selectedShape.type === "rect" || selectedShape.type === "class" || selectedShape.type === "icon") {
                        isResizing = false;
                        dragOffsetX = worldPos.x - selectedShape.x;
                        dragOffsetY = worldPos.y - selectedShape.y;
                    }
                }
            } else {
                selectedShape = null;
                selectedShapes = [];
            }
        } else if (selectedTool === "pencil" || selectedTool === "lasso-copy") {
            currentPath = [{ x: worldPos.x, y: worldPos.y }];
        } else if (selectedTool === "eraser") {
            const shapeToErace = findShapeAt(worldPos.x, worldPos.y, existingShapes, ctx);
            if (shapeToErace) {
                commit(deletionOf(existingShapes, [shapeToErace.id]));
            }
        } else if (selectedTool === "connector") {
            connectFromId = classAt(existingShapes, worldPos)?.id ?? null;
            leftSourceBox = false;
        } else if (selectedTool === "text") {
            clicked = false;
            const shapeAt = findShapeAt(worldPos.x, worldPos.y, existingShapes, ctx!);
            if (shapeAt && shapeAt.type === "text") {
                showTextInput(e.clientX, e.clientY, worldPos, shapeAt);
            } else {
                showTextInput(e.clientX, e.clientY, worldPos);
            }
        }
    };

    const showTextInput = (clientX: number, clientY: number, worldPos: { x: number, y: number }, existingShape?: Shape) => {
        const input = document.createElement("textarea");
        input.style.position = "fixed";
        input.style.left = `${clientX}px`;
        input.style.top = `${clientY}px`;
        input.style.background = backgroundColor;
        input.style.border = `1px solid ${MARK}`;
        input.style.outline = "none";
        const size = textSizeOf(existingShape ?? nextStyle);
        input.style.font = `${size}px Arial`;
        input.style.color = inkOn(backgroundColor, existingShape?.color ?? selectedColor);
        input.style.padding = "4px";
        input.style.margin = "0";
        input.style.resize = "none";
        input.style.overflow = "hidden";
        input.style.whiteSpace = "nowrap";
        input.style.zIndex = "1000";

        if (existingShape && isTextShape(existingShape)) {
            input.value = existingShape.text;
            // Adjust position to match existing text
            const screenPos = worldToScreen(existingShape.x, existingShape.y);
            input.style.left = `${screenPos.x + canvas.getBoundingClientRect().left}px`;
            input.style.top = `${screenPos.y + canvas.getBoundingClientRect().top - size * camera.scale}px`;
            input.style.font = `${size * camera.scale}px Arial`;
        }

        input.onmousedown = (e) => e.stopPropagation();
        input.onmouseup = (e) => e.stopPropagation();
        input.onmousemove = (e) => e.stopPropagation();

        document.body.appendChild(input);
        setTimeout(() => {
            input.focus();
            if (existingShape) {
                input.setSelectionRange(input.value.length, input.value.length);
            }
        }, 0);

        const handleBlur = () => {
            const text = input.value.trim();
            if (existingShape && isTextShape(existingShape)) {
                if (text && text !== existingShape.text) {
                    const current = shapeById(existingShape.id);
                    if (current) commit([{ before: current, after: { ...current, text } as Shape }]);
                } else if (!text) {
                    // Delete if empty
                    commit(deletionOf(existingShapes, [existingShape.id]));
                }
            } else if (!existingShape && text) {
                const newShape: Shape = {
                    type: "text",
                    id: newShapeId(),
                    text,
                    x: worldPos.x,
                    y: worldPos.y,
                    color: selectedColor,
                    ...styleFor("text", nextStyle)
                };
                commit([{ after: newShape }]);
            }
            redraw();
            document.body.removeChild(input);
        };

        input.onblur = handleBlur;
        input.onkeydown = (event) => {
            if (event.key === "Enter") {
                input.blur();
            }
            if (event.key === "Escape") {
                if (existingShape && isTextShape(existingShape)) input.value = existingShape.text; // Revert
                else input.value = "";
                input.blur();
            }
        };
    };

    /** Types over a short text on the board. `box` is where the text is. It may be left empty. With `lines`, `box` is the room around it. */
    const typeOver = (text: string, box: { x: number, y: number, width: number }, { name, size, max, color, lines, save }: {
        name: string; size: number; max: number; color?: string; lines?: { height: number }; save: (text: string) => void;
    }) => {
        const input = document.createElement(lines ? "textarea" : "input");
        const board = canvas.getBoundingClientRect();
        const middle = worldToScreen(box.x + box.width / 2, box.y);
        const font = Math.max(12, size * camera.scale);
        // With lines, as wide as the shape, so they break at the same words. 10 is the padding and the border.
        const width = Math.max(140, box.width * camera.scale + (lines ? 10 : 40));
        input.value = text;
        input.maxLength = max;
        input.setAttribute("aria-label", name);
        Object.assign(input.style, {
            position: "fixed", left: `${board.left + middle.x - width / 2}px`, top: `${board.top + middle.y - 4}px`, width: `${width}px`,
            font: `${font}px Arial`, textAlign: "center", padding: "2px 4px", outline: "none", zIndex: "1000",
            border: `1px solid ${MARK}`, background: backgroundColor, color: inkOn(backgroundColor, color),
        });
        if (lines) {
            input.style.resize = "none";
            input.style.overflow = "hidden";
            const middleY = board.top + middle.y + lines.height * camera.scale / 2;
            const fit = () => {
                input.style.height = "0";
                const height = input.scrollHeight + 2; // the border
                input.style.height = `${height}px`;
                input.style.top = `${middleY - height / 2}px`;
            };
            input.oninput = fit;
            setTimeout(fit, 0);
        }
        let keep = true;
        input.onblur = () => {
            const typed = input.value.trim();
            if (keep && typed !== text) save(typed);
            input.remove();
        };
        input.onkeydown = (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== "Escape") return;
            if (lines && event.key === "Enter" && event.shiftKey) return;
            if (event.isComposing) return;
            event.stopPropagation(); // Escape also resets the board
            keep = event.key === "Enter";
            input.blur();
        };
        document.body.appendChild(input);
        // After the click that opened it, which would take the focus away again
        setTimeout(() => { input.focus(); input.select(); }, 0);
    };

    const editIconLabel = (icon: Extract<Shape, { type: "icon" }>) => typeOver(icon.label, iconLabelBox(icon), {
        name: "Name of the icon", size: iconFontSize(icon.size), max: MAX_ICON_LABEL, color: icon.color,
        save: (label) => {
            const current = shapeById(icon.id);
            if (current?.type === "icon") commit([{ before: current, after: { ...current, label } }]);
        },
    });

    const editArrowLabel = (arrow: Arrow) => typeOver(arrow.label ?? "", arrowLabelBox(arrow), {
        name: "Words on the arrow", size: ARROW_LABEL_SIZE, max: MAX_ARROW_LABEL, color: arrow.color,
        save: (label) => {
            const current = shapeById(arrow.id);
            if (current?.type === "arrow") commit([{ before: current, after: { ...current, label: label || undefined } }]);
        },
    });

    const editShapeLabel = (shape: Extract<Shape, { type: "rect" | "circle" }>) => {
        const room = labelRoom(shape);
        typeOver(shape.label ?? "", room, {
            name: "Words in the shape", size: textSizeOf(shape), max: MAX_SHAPE_LABEL, color: shape.color, lines: { height: room.height },
            save: (label) => {
                const current = shapeById(shape.id);
                if (current?.type === "rect" || current?.type === "circle") commit([{ before: current, after: { ...current, label: label || undefined } }]);
            },
        });
    };

    const handleDoubleClick = (e: MouseEvent) => {
        if (readOnly) return;
        const worldPos = screenToWorld(e.offsetX, e.offsetY);
        const shape = findShapeAt(worldPos.x, worldPos.y, existingShapes, ctx);
        if (shape && shape.type === "text") {
            showTextInput(e.clientX, e.clientY, worldPos, shape);
        } else if (shape && (selectedTool === "select" || selectedTool === "class" || selectedTool === "connector" || selectedTool === shape.type)) {
            openEditor(shape, e.clientX, e.clientY);
        }
    };

    /** Makes a slide of a part of the board, given in the coordinates of the board. */
    const capture = async (x: number, y: number, width: number, height: number) => {
        await pictures.ready(existingShapes.filter(shape => shapeIntersectRect(shape, x, y, width, height, ctx)));
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = width;
        tempCanvas.height = height;
        const tempCtx = tempCanvas.getContext("2d");
        if (!tempCtx || stopped) return;

        renderScene(existingShapes, tempCanvas, tempCtx, { x: -x, y: -y, scale: 1 }, pictureColor, pictures);

        const elements = [];
        const bgColor = pictureColor;
        const shapes = existingShapes.map(cloneShape);
        const connectorPaths = layoutConnectors(shapes);
        for (const saved of shapes) {
            const shape = { ...saved, color: inkOn(bgColor, saved.color) };
            if (shape.type === "class" || shape.type === "connector" || shape.type === "sequence") {
                const path = connectorPaths.get(shape.id);
                const box = getShapeBoundingBox(shape, ctx, connectorPaths);
                if (box && box.x <= x + width && box.x + box.width >= x && box.y <= y + height && box.y + box.height >= y) {
                    elements.push(...umlSlideElements(shape, path, { x, y }));
                }
            } else if (shape.type === "icon") {
                if (shapeIntersectRect(shape, x, y, width, height, ctx)) elements.push(...iconSlideElements(shape, shape.color, { x, y }));
            } else if (shapeIntersectRect(shape, x, y, width, height, ctx)) {
                if (shape.type === "image") {
                    elements.push(...await imageSlideElements(shape, pictures, shape.color, { x, y }));
                    continue;
                }
                const normalized = JSON.parse(JSON.stringify(shape)); // deep copy
                if (normalized.type === "rect" || normalized.type === "text") {
                    normalized.x -= x;
                    normalized.y -= y;
                } else if (normalized.type === "circle") {
                    normalized.centerX -= x;
                    normalized.centerY -= y;
                } else if (normalized.type === "line" || normalized.type === "arrow") {
                    normalized.startX -= x;
                    normalized.startY -= y;
                    normalized.endX -= x;
                    normalized.endY -= y;
                } else if (normalized.type === "pencil") {
                    normalized.points = simplifyPath(normalized.points.map((p: any) => ({ x: p.x - x, y: p.y - y })), 3);
                }

                elements.push(normalized);
                if (shape.type === "rect" || shape.type === "circle") elements.push(...labelElements(shape, shape.color, { x, y }));
                if (shape.type === "arrow") elements.push(...arrowLabelElements(shape, shape.color, { x, y }));
            }
        }

        onCapture?.({ image: tempCanvas.toDataURL("image/png"), elements, pencilImage: null, width, height, bgColor });
    };

    const handleMouseUp = (e: MouseEvent) => {
        if (!clicked) return;
        clicked = false;

        const worldPos = screenToWorld(e.offsetX, e.offsetY);

        const unfinished = draftArrow !== null;
        draftArrow = null;

        if (panning) {
            panning = false;
            canvas.style.cursor = restingCursor();
            // An arrow that was being drawn when the panning began would stay on the screen
            if (unfinished) redraw();
            return;
        }

        if (selectedTool === "lasso-copy") {
            if (currentPath.length > 2) {
                copiedShapes = copyShapes(existingShapes, existingShapes
                    .filter(shape => pointInPolygon(getShapeCenter(shape), currentPath))
                    .map(shape => shape.id));
            }
            redraw();
            return;
        }

        if (selectedTool === "ppt-capture") {
            const width = Math.abs(worldPos.x - startX);
            const height = Math.abs(worldPos.y - startY);
            const x = Math.min(worldPos.x, startX);
            const y = Math.min(worldPos.y, startY);

            if (width > 5 && height > 5) void capture(x, y, width, height);
            redraw();
            return;
        }

        let shape: Shape | null = null;
        const width = worldPos.x - startX;

        if (selectedTool === "arrow") {
            shape = arrowTo(worldPos, e.altKey);
            if (shape) aimArrows([...existingShapes, shape]);
        } else if (selectedTool === "class") {
            const pressed = classAt(existingShapes, { x: startX, y: startY });
            if (pressed && Math.abs(width) < MIN_CLASS_WIDTH) {
                openEditor(pressed, e.clientX, e.clientY);
            } else {
                shape = { ...draftClass(worldPos), id: newShapeId(), color: selectedColor };
            }
        } else if (selectedTool === "connector") {
            const from = connectFromId && shapeById(connectFromId);
            const to = classAt(existingShapes, worldPos);
            if (from && to && (to.id !== from.id || leftSourceBox)) {
                shape = { type: "connector", id: newShapeId(), fromId: from.id, toId: to.id, relation, color: selectedColor };
            } else if (!from && Math.hypot(width, worldPos.y - startY) < 5) {
                const pressed = findShapeAt(worldPos.x, worldPos.y, existingShapes, ctx);
                if (pressed) openEditor(pressed, e.clientX, e.clientY);
            }
            connectFromId = null;
        } else if (selectedTool === "sequence") {
            const pressed = findShapeAt(worldPos.x, worldPos.y, existingShapes, ctx);
            if (pressed?.type === "sequence") openEditor(pressed, e.clientX, e.clientY);
            else shape = { type: "sequence", id: newShapeId(), title: "", text: "", x: worldPos.x, y: worldPos.y, color: selectedColor };
        } else {
            shape = plainShapeTo(worldPos);
        }

        if (shape) {
            commit([{ after: shape }]);
            if (shape.type === "class" || shape.type === "sequence") openEditor(shape, e.clientX, e.clientY);
        }

        if (selectedTool === "select") {
            if (selectedShape && draggedEnd) {
                dragEnd(selectedShape, worldPos, e.altKey);
                aimArrows(existingShapes);
            }
            commitDragged(startDragShapes ?? (startDragShape ? [startDragShape] : []));
        }

        isResizing = false;
        draggedEnd = null;
        resizeHandle = null;
        startDragShape = null;
        startDragShapeBox = null;
        startDragShapes = null;
        redraw(); // clears any preview
    };

    const drawConnectorPreview = (worldPos: { x: number, y: number }) => {
        const from = connectFromId ? shapeById(connectFromId) : undefined;
        if (from?.type !== "class") return;
        const to = classAt(existingShapes, worldPos);
        if (to?.id !== from.id) leftSourceBox = true;

        ctx.save();
        ctx.strokeStyle = MARK;
        ctx.lineWidth = 2 / camera.scale;
        const target = to && (to.id !== from.id || leftSourceBox) ? to : null;
        for (const shape of target ? [from, target] : [from]) {
            const box = classBox(shape);
            ctx.strokeRect(box.x - 3, box.y - 3, box.width + 6, box.height + 6);
        }
        ctx.restore();

        if (target) {
            const draft: Shape = { type: "connector", id: "draft", fromId: from.id, toId: target.id, relation };
            const path = layoutConnectors([from, target, draft]).get("draft");
            if (path) drawConnector(ctx, path, selectedColor, backgroundColor);
        } else {
            const line = edgeToEdge(classBox(from), { x: worldPos.x - 1, y: worldPos.y - 1, width: 2, height: 2 });
            if (!line) return;
            ctx.beginPath();
            ctx.moveTo(line[0].x, line[0].y);
            ctx.lineTo(line[1].x, line[1].y);
            ctx.stroke();
        }
    };

    const handleMouseMove = (e: MouseEvent) => {
        // The laser takes the place of the pointer
        pointers?.move(e.offsetX, e.offsetY, selectedTool === "laser" ? "laser_pointer" : "pointer");

        if (clicked && panning) {
            const deltaX = e.clientX - lastMouseX;
            const deltaY = e.clientY - lastMouseY;
            camera.x += deltaX;
            camera.y += deltaY;
            lastMouseX = e.clientX;
            lastMouseY = e.clientY;
            redraw();
            return;
        }

        if (clicked) {
            const worldPos = screenToWorld(e.offsetX, e.offsetY);
            const width = worldPos.x - startX;
            const height = worldPos.y - startY;

            draftArrow = selectedTool === "arrow" ? arrowTo(worldPos, e.altKey) : null;
            redraw();

            ctx.strokeStyle = inkOn(backgroundColor, selectedColor);
            ctx.lineWidth = 2;

            if (selectedTool === "pencil" || selectedTool === "lasso-copy") currentPath.push({ x: worldPos.x, y: worldPos.y });
            const draft = plainShapeTo(worldPos);
            if (draft) drawPlainShape(ctx, draft, inkOn(backgroundColor, selectedColor));

            if (selectedTool === "ppt-capture") {
                ctx.fillStyle = `${MARK}26`;
                ctx.fillRect(startX, startY, width, height);
                ctx.strokeStyle = MARK;
                ctx.strokeRect(startX, startY, width, height);
            } else if (selectedTool === "lasso-copy") {
                ctx.beginPath();
                currentPath.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
                ctx.closePath();
                ctx.fillStyle = `${MARK}1a`;
                ctx.fill();
                ctx.strokeStyle = MARK;
                ctx.setLineDash([5, 5]);
                ctx.stroke();
                ctx.setLineDash([]);
            } else if (selectedTool === "class") {
                if (!classAt(existingShapes, { x: startX, y: startY }) || Math.abs(width) >= MIN_CLASS_WIDTH) {
                    drawClass(ctx, { ...draftClass(worldPos), color: selectedColor }, backgroundColor);
                }
            } else if (selectedTool === "connector") {
                drawConnectorPreview(worldPos);
            } else if (selectedTool === "eraser") {
                const shapeToErace = findShapeAt(worldPos.x, worldPos.y, existingShapes, ctx);
                if (shapeToErace) {
                    commit(deletionOf(existingShapes, [shapeToErace.id]));
                }
            } else if (selectedTool === "select" && selectedShapes.length > 0 && startDragShapes) {
                selectedShapes.forEach(shape => moveShape(shape, worldPos.x - groupDragX, worldPos.y - groupDragY));
                groupDragX = worldPos.x;
                groupDragY = worldPos.y;
                redraw();
            } else if (selectedTool === "select" && selectedShape) {
                if (selectedShape.type === "circle") {
                    selectedShape.centerX = worldPos.x - dragOffsetX;
                    selectedShape.centerY = worldPos.y - dragOffsetY;
                } else if (selectedShape.type === "text" || selectedShape.type === "sequence") {
                    selectedShape.x = worldPos.x - dragOffsetX;
                    selectedShape.y = worldPos.y - dragOffsetY;
                } else if (selectedShape.type === "pencil") {
                    if (isResizing && resizeHandle && startDragShape && startDragShape.type === "pencil") {
                        const box = startDragShapeBox || getShapeBoundingBox(startDragShape, ctx);
                        if (box) {
                            let newX = box.x;
                            let newY = box.y;
                            let newW = box.width;
                            let newH = box.height;
                            if (resizeHandle === "se") {
                                newW = worldPos.x - box.x;
                                newH = worldPos.y - box.y;
                            } else if (resizeHandle === "sw") {
                                newX = worldPos.x;
                                newW = box.x + box.width - newX;
                                newH = worldPos.y - box.y;
                            } else if (resizeHandle === "ne") {
                                newY = worldPos.y;
                                newH = box.y + box.height - newY;
                                newW = worldPos.x - box.x;
                            } else if (resizeHandle === "nw") {
                                newX = worldPos.x;
                                newY = worldPos.y;
                                newW = box.x + box.width - newX;
                                newH = box.y + box.height - newY;
                            }
                            if (newW < 5) newW = 5;
                            if (newH < 5) newH = 5;
                            const scaleX = newW / box.width;
                            const scaleY = newH / box.height;
                            for (let i = 0; i < selectedShape.points.length; i++) {
                                const sp = startDragShape.points[i];
                                selectedShape.points[i].x = newX + (sp.x - box.x) * scaleX;
                                selectedShape.points[i].y = newY + (sp.y - box.y) * scaleY;
                            }
                        }
                    } else {
                        const diffX = worldPos.x - dragOffsetX;
                        const diffY = worldPos.y - dragOffsetY;
                        for (const p of selectedShape.points) {
                            p.x += diffX;
                            p.y += diffY;
                        }
                        dragOffsetX = worldPos.x;
                        dragOffsetY = worldPos.y;
                    }
                } else if (selectedShape.type === "line" || selectedShape.type === "arrow") {
                    if (draggedEnd) {
                        dragEnd(selectedShape, worldPos, e.altKey);
                    } else if (startDragShape?.type === "line" || startDragShape?.type === "arrow") {
                        // From where the drag began, because the joined ends of an arrow do not come along
                        selectedShape.startX = startDragShape.startX + width;
                        selectedShape.startY = startDragShape.startY + height;
                        selectedShape.endX = startDragShape.endX + width;
                        selectedShape.endY = startDragShape.endY + height;
                    }
                } else if (selectedShape.type === "class") {
                    if (isResizing && resizeHandle && startDragShape?.type === "class") {
                        // Height follows the content, so only the width can be dragged
                        const right = startDragShape.x + startDragShape.width;
                        const fromLeft = resizeHandle === "nw" || resizeHandle === "sw";
                        selectedShape.width = clampClassWidth(fromLeft ? right - worldPos.x : worldPos.x - startDragShape.x);
                        if (fromLeft) selectedShape.x = right - selectedShape.width;
                    } else {
                        selectedShape.x = worldPos.x - dragOffsetX;
                        selectedShape.y = worldPos.y - dragOffsetY;
                    }
                } else if (selectedShape.type === "icon") {
                    if (isResizing && resizeHandle && startDragShape?.type === "icon") {
                        Object.assign(selectedShape, resizeIcon(startDragShape, resizeHandle, worldPos));
                    } else {
                        selectedShape.x = worldPos.x - dragOffsetX;
                        selectedShape.y = worldPos.y - dragOffsetY;
                    }
                } else if (selectedShape.type === "image" || selectedShape.type === "rect") {
                    if (isResizing && resizeHandle) {
                        if (resizeHandle === "se") {
                            selectedShape.width = worldPos.x - selectedShape.x;
                            selectedShape.height = worldPos.y - selectedShape.y;
                        } else if (resizeHandle === "sw") {
                            const newX = worldPos.x;
                            selectedShape.width += selectedShape.x - newX;
                            selectedShape.x = newX;
                            selectedShape.height = worldPos.y - selectedShape.y;
                        } else if (resizeHandle === "ne") {
                            const newY = worldPos.y;
                            selectedShape.height += selectedShape.y - newY;
                            selectedShape.y = newY;
                            selectedShape.width = worldPos.x - selectedShape.x;
                        } else if (resizeHandle === "nw") {
                            const newX = worldPos.x;
                            const newY = worldPos.y;
                            selectedShape.width += selectedShape.x - newX;
                            selectedShape.height += selectedShape.y - newY;
                            selectedShape.x = newX;
                            selectedShape.y = newY;
                        }
                    } else {
                        selectedShape.x = worldPos.x - dragOffsetX;
                        selectedShape.y = worldPos.y - dragOffsetY;
                    }
                }
                redraw();
            }
        }

        if (selectedTool === "pan" || readOnly || isSpacePressed) {
            canvas.style.cursor = clicked ? "grabbing" : "grab";
        }

        if (selectedTool === "laser") {
            const worldPos = screenToWorld(e.offsetX, e.offsetY);
            const now = Date.now();
            const newPoint = { x: worldPos.x, y: worldPos.y, timestamp: now };

            // Update locally for immediate feedback
            const existing = laserPointers.get(myUserId);
            if (existing) {
                existing.points.push(newPoint);
                if (existing.points.length > 20) existing.points.shift();
                existing.lastUpdate = now;
            } else {
                laserPointers.set(myUserId, {
                    points: [newPoint],
                    name: "You",
                    lastUpdate: now
                });
            }
            redraw();
        }

        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
    };

    const handleWheel = (e: WheelEvent) => {
        // ... (wheel logic unchanged) ...
        e.preventDefault();
        const zoomSpeed = 0.001;
        const delta = -e.deltaY;
        const newScale = Math.min(Math.max(camera.scale + delta * zoomSpeed * camera.scale, 0.1), 10);

        const worldPos = screenToWorld(e.offsetX, e.offsetY);
        camera.scale = newScale;
        camera.x = e.offsetX - worldPos.x * camera.scale;
        camera.y = e.offsetY - worldPos.y * camera.scale;

        onZoomChange?.(camera.scale);
        redraw();
    };

    const handleTouchStart = (e: TouchEvent) => {
        const touch = e.touches[0];
        if (!touch) return;
        const rect = canvas.getBoundingClientRect();
        const offsetX = touch.clientX - rect.left;
        const offsetY = touch.clientY - rect.top;

        // Treat touch as left click (button 0)
        handleMouseDown({
            clientX: touch.clientX,
            clientY: touch.clientY,
            offsetX,
            offsetY,
            button: 0,
            altKey: false,
            stopPropagation: () => e.stopPropagation()
        } as any);
    };

    const handleTouchMove = (e: TouchEvent) => {
        const touch = e.touches[0];
        if (!touch) return;
        const rect = canvas.getBoundingClientRect();
        const offsetX = touch.clientX - rect.left;
        const offsetY = touch.clientY - rect.top;

        handleMouseMove({
            clientX: touch.clientX,
            clientY: touch.clientY,
            offsetX,
            offsetY,
            buttons: 1 // Treat as left button held
        } as any);

        if (clicked && selectedTool !== "select") {
            e.preventDefault(); // Prevent scrolling while drawing
        }
    };

    let lastTap = { id: "", time: 0 };

    const handleTouchEnd = (e: TouchEvent) => {
        // use last known coordinates from mouse move if available or just complete
        handleMouseUp({
            offsetX: lastMouseX - canvas.getBoundingClientRect().left, // approximation if moved
            offsetY: lastMouseY - canvas.getBoundingClientRect().top,
            clientX: lastMouseX,
            clientY: lastMouseY,
            button: 0
        } as any);

        if (selectedTool === "class" || selectedTool === "connector" || selectedTool === "sequence") {
            // Browsers follow a tap with mouse events, which would add a second box
            e.preventDefault();
        } else if (selectedTool === "select" && !readOnly) {
            // Double-tap edits, as double-click does with a mouse
            const rect = canvas.getBoundingClientRect();
            const point = screenToWorld(lastMouseX - rect.left, lastMouseY - rect.top);
            const tapped = Math.hypot(point.x - startX, point.y - startY) < 10 / camera.scale
                ? findShapeAt(point.x, point.y, existingShapes, ctx) : null;
            if (tapped && tapped.id === lastTap.id && Date.now() - lastTap.time < 400) {
                e.preventDefault();
                openEditor(tapped, lastMouseX, lastMouseY);
                lastTap = { id: "", time: 0 };
            } else {
                lastTap = { id: tapped?.id ?? "", time: Date.now() };
            }
        }
    };

    // Keeps a drag going over the panels beside the board, and ends it there too
    const holdPointer = (e: PointerEvent) => canvas.setPointerCapture(e.pointerId);

    canvas.addEventListener('pointerdown', holdPointer);
    canvas.addEventListener('mousedown', handleMouseDown);
    canvas.addEventListener('mouseup', handleMouseUp);
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('dblclick', handleDoubleClick);
    canvas.addEventListener('wheel', handleWheel, { passive: false });

    canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false });

    const updateTool = (newTool: Tool) => {
        selectedTool = newTool;
        canvas.style.cursor = restingCursor();
        if (!draftArrow) return;
        draftArrow = null;
        redraw();
    };

    const setReadOnly = (value: boolean) => {
        if (readOnly === value) return;
        readOnly = value;
        // Put back anything that was being dragged, because it was never saved
        for (const old of startDragShapes ?? (startDragShape ? [startDragShape] : [])) {
            const index = existingShapes.findIndex(s => s.id === old.id);
            if (index !== -1) existingShapes[index] = old;
        }
        clicked = isResizing = panning = false;
        startDragShape = startDragShapes = startDragShapeBox = selectedShape = draftArrow = draggedEnd = null;
        selectedShapes = [];
        canvas.style.cursor = restingCursor();
        redraw();
    };

    const updateColor = (newColor: string) => {
        selectedColor = newColor;
    };

    /** For the next shape. */
    const updateStyle = (style: Style) => { nextStyle = style; };

    /** Gives the chosen shapes another look, as one undo step. */
    const restyleChosen = (change: Style) => commit(selectedIds().flatMap(id => {
        const before = shapeById(id);
        const after = before && restyled(before, change);
        return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ before, after }];
    }));

    /** `forPictures` is the colour behind exports and slides, when it is not the one on the screen. */
    const updateBackgroundColor = (newColor: string, forPictures = newColor) => {
        backgroundColor = newColor;
        pictureColor = forPictures;
        canvas.style.backgroundColor = newColor;
        redraw();
    };

    /** What the board shows now, without the dots, the selection and the pointers. */
    const picture = async (): Promise<{ address: string; missing: number }> => {
        await pictures.ready(existingShapes);
        const copy = document.createElement("canvas");
        copy.width = canvas.width;
        copy.height = canvas.height;
        copy.style.width = canvas.style.width;
        renderScene(existingShapes, copy, copy.getContext("2d")!, camera, pictureColor, pictures);
        return { address: copy.toDataURL("image/png"), missing: pictures.missing(existingShapes) };
    };

    /** The whole board as a small JPEG, for the AI interviewer. null when there is nothing to see. A picture that could not be loaded is left out. */
    const smallPicture = async (): Promise<Blob | null> => {
        await pictures.ready(existingShapes.filter(isOurs));
        // Copies, because drawing aims the arrows again, and some can be joined to a picture that is left out
        const shapes = existingShapes.filter(s => isOurs(s) && (s.type !== "image" || pictures.of(s).state === "ready")).map(s => ({ ...s }));
        const copy = document.createElement("canvas");
        try {
            if (!drawPicture(copy, shapes, pictures, SMALL_PICTURE.side)) return null;
            for (const quality of SMALL_PICTURE.qualities) {
                const blob = await new Promise<Blob | null>(resolve => copy.toBlob(resolve, "image/jpeg", quality));
                if (blob && blob.size <= SMALL_PICTURE.bytes) return blob;
            }
            return null;
        } finally {
            // Safari keeps the memory of canvases for a while, and there is a new one every few seconds
            copy.width = copy.height = 0;
        }
    };

    const resetView = () => {
        camera.x = 0;
        camera.y = 0;
        camera.scale = 1;
        onZoomChange?.(camera.scale);
        redraw();
    };

    /** Zooms and moves so that everything on the board can be seen. */
    const fitToBoard = () => {
        const box = boxAround(existingShapes, ctx);
        if (!box) return resetView();
        const { x: left, y: top, width, height } = box;
        const board = canvas.getBoundingClientRect();
        const margin = 40;
        const roomX = board.width - margin * 2, roomY = board.height - margin * 2;
        camera.scale = Math.min(Math.max(Math.min(roomX / Math.max(width, 1), roomY / Math.max(height, 1)), 0.1), 1.5);
        camera.x = margin + (roomX - width * camera.scale) / 2 - left * camera.scale;
        camera.y = margin + (roomY - height * camera.scale) / 2 - top * camera.scale;
        onZoomChange?.(camera.scale);
        redraw();
    };

    const undo = () => {
        if (readOnly) return;
        history.undo(existingShapes).forEach(send);
        syncSelection();
        redraw();
    };

    const redo = () => {
        if (readOnly) return;
        history.redo(existingShapes).forEach(send);
        syncSelection();
        redraw();
    };

    /** Saves the fields changed in the editor. False when the shape is no longer on the board. */
    const updateUml = (id: string, content: Partial<ClassContent> | Partial<ConnectorContent>): boolean => {
        const current = shapeById(id);
        if (readOnly || (current?.type !== "class" && current?.type !== "connector")) return false;
        const after = { ...current, ...content } as UmlShape;
        if (after.type === "class") after.width = widthFor(after, after.width);
        if (JSON.stringify(after) !== JSON.stringify(current)) commit([{ before: current, after }]);
        return true;
    };

    /** Saves what was typed so far. All the typing in one session is one undo step. */
    const updateSequence = (id: string, content: { title: string; text: string }): boolean => {
        const current = shapeById(id);
        if (readOnly || current?.type !== "sequence") return false;
        if (current.title !== content.title || current.text !== content.text) commit([{ before: current, after: { ...current, ...content } }], `sequence:${id}`);
        return true;
    };

    /** Moves the board so the end of a diagram shows above `clientY`, where an editor starts. */
    const showAbove = (id: string, clientY: number) => {
        const shape = shapeById(id);
        if (shape?.type !== "sequence") return;
        const box = sequenceBox(shape);
        const limit = clientY - canvas.getBoundingClientRect().top - 12;
        const bottom = (box.y + box.height) * camera.scale + camera.y;
        if (bottom <= limit) return;
        camera.y -= bottom - limit;
        redraw();
    };

    const shapes = (): Shape[] => existingShapes.map(cloneShape);

    /** Deletes a shape and anything attached to it. */
    const deleteShape = (id: string) => commit(deletionOf(existingShapes, [id]));

    const updateClassKind = (kind: ClassKind) => { classKind = kind; };
    const updateRelation = (newRelation: Relation) => { relation = newRelation; };

    /** `stored`: its name in the store, and the file so that it is not loaded again. False when nothing can be added now. */
    function insertImage(image: { data: string } | { stored: string; file: Blob }, x: number, y: number, width: number, height: number): boolean {
        if (readOnly) return false;
        if ("stored" in image) pictures.add(image.stored, image.file);
        const imageShape: Shape = {
            id: newShapeId(),
            type: "image",
            ...("stored" in image ? { picture: image.stored } : image),
            x,
            y,
            width,
            height
        };
        commit([{ after: imageShape }]);
        return true;
    }

    /** Puts an icon at a place on the screen, or near the middle of the view, and selects it. */
    const insertIcon = ({ name, path, line }: { name: string; path: string; line?: boolean }, at?: { clientX: number; clientY: number }): boolean => {
        const board = canvas.getBoundingClientRect();
        const point = at ? screenToWorld(at.clientX - board.left, at.clientY - board.top) : screenToWorld(board.width / 2, board.height / 2);
        const place = at ? { x: point.x - ICON_SIZE / 2, y: point.y - ICON_SIZE / 2 } : freePlace(existingShapes, point);
        // Checked, because a drag can come from another page
        const icon = parseShape({ type: "icon", path, line, label: name, ...place, size: ICON_SIZE, color: selectedColor }, newShapeId());
        if (readOnly || !icon) return false;
        commit([{ after: icon }]);
        selectedShapes = [];
        selectedShape = shapeById(icon.id) ?? null;
        redraw();
        return true;
    };

    function cleanup() {
        stopped = true;
        clearTimeout(shapesTimer);
        socket.removeEventListener("reconnected", handleReconnected);
        canvas.removeEventListener('dblclick', handleDoubleClick);
        canvas.removeEventListener('pointerdown', holdPointer);
        canvas.removeEventListener('mousedown', handleMouseDown);
        canvas.removeEventListener('mouseup', handleMouseUp);
        canvas.removeEventListener('mousemove', handleMouseMove);
        canvas.removeEventListener('wheel', handleWheel);
        canvas.removeEventListener('touchstart', handleTouchStart);
        canvas.removeEventListener('touchmove', handleTouchMove);
        canvas.removeEventListener('touchend', handleTouchEnd);
        window.removeEventListener("keydown", handleKeyDown);
        window.removeEventListener("keyup", handleKeyUp);
        clearInterval(laserCleanupInterval);
        pointers?.stop();
        pictures.stop();
    }

    return {
        camera,
        updateTool,
        setReadOnly,
        updateColor,
        updateStyle,
        restyleChosen,
        updateBackgroundColor,
        hidePointers: (hidden: boolean) => pointers?.setHidden(hidden),
        picture,
        smallPicture,
        resetView,
        fitToBoard,
        /** Call after the canvas changes size, which clears it. */
        redraw,
        undo,
        redo,
        insertImage,
        insertIcon,
        updateClassKind,
        updateRelation,
        updateUml,
        updateSequence,
        showAbove,
        shapes,
        deleteShape,
        cleanup
    };
}


function pointInPolygon(point: {x: number, y: number}, vs: {x: number, y: number}[]) {
    let x = point.x, y = point.y;
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        let xi = vs[i].x, yi = vs[i].y;
        let xj = vs[j].x, yj = vs[j].y;
        let intersect = ((yi > y) !== (yj > y))
            && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

function getShapeCenter(shape: Shape): {x: number, y: number} {
    if (shape.type === "rect" || shape.type === "image") {
        return { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
    } else if (shape.type === "circle") {
        return { x: shape.centerX, y: shape.centerY };
    } else if (shape.type === "icon") {
        return { x: shape.x + shape.size / 2, y: shape.y + shape.size / 2 };
    } else if (shape.type === "line" || shape.type === "arrow") {
        return { x: (shape.startX + shape.endX) / 2, y: (shape.startY + shape.endY) / 2 };
    } else if (shape.type === "text") {
        return { x: shape.x, y: shape.y };
    } else if (shape.type === "class" || shape.type === "sequence") {
        const box = shape.type === "class" ? classBox(shape) : sequenceBox(shape);
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    } else if (shape.type === "pencil") {
        if (shape.points.length === 0) return {x: 0, y: 0};
        return shape.points[Math.floor(shape.points.length / 2)];
    }
    return { x: 0, y: 0 };
}

function shapeIntersectRect(shape: Shape, x: number, y: number, w: number, h: number, ctx: CanvasRenderingContext2D): boolean {
    const rx = x, ry = y, rw = w, rh = h;
    if (shape.type === "rect") {
        const sx = Math.min(shape.x, shape.x + shape.width);
        const sy = Math.min(shape.y, shape.y + shape.height);
        const sw = Math.abs(shape.width);
        const sh = Math.abs(shape.height);
        return !(sx > rx + rw || sx + sw < rx || sy > ry + rh || sy + sh < ry);
    } else if (shape.type === "circle") {
        const cx = Math.max(rx, Math.min(shape.centerX, rx + rw));
        const cy = Math.max(ry, Math.min(shape.centerY, ry + rh));
        const dist = Math.sqrt(Math.pow(cx - shape.centerX, 2) + Math.pow(cy - shape.centerY, 2));
        return dist <= shape.radius;
    } else if (shape.type === "icon") {
        const area = iconArea(shape);
        return !(area.x > rx + rw || area.x + area.width < rx || area.y > ry + rh || area.y + area.height < ry);
    } else if (shape.type === "image") {
        const sx = Math.min(shape.x, shape.x + shape.width);
        const sy = Math.min(shape.y, shape.y + shape.height);
        const sw = Math.abs(shape.width);
        const sh = Math.abs(shape.height);
        return !(sx > rx + rw || sx + sw < rx || sy > ry + rh || sy + sh < ry);
    } else if (shape.type === "line" || shape.type === "arrow") {
        const minX = Math.min(shape.startX, shape.endX);
        const maxX = Math.max(shape.startX, shape.endX);
        const minY = Math.min(shape.startY, shape.endY);
        const maxY = Math.max(shape.startY, shape.endY);
        return !(minX > rx + rw || maxX < rx || minY > ry + rh || maxY < ry);
    } else if (shape.type === "text") {
        const textHeight = textSizeOf(shape);
        return !(shape.x > rx + rw || shape.x + textWidth(shape.text, textHeight) < rx || shape.y - textHeight > ry + rh || shape.y < ry);
    } else if (shape.type === "pencil") {
        for (const p of shape.points) {
            if (p.x >= rx && p.x <= rx + rw && p.y >= ry && p.y <= ry + rh) return true;
        }
        return false;
    }
    return false;
}

function findShapeAt(x: number, y: number, existingShapes: Shape[], ctx: CanvasRenderingContext2D): Shape | null {
    const threshold = 10;
    const connectorPaths = layoutConnectors(existingShapes);
    for (let i = existingShapes.length - 1; i >= 0; i--) {
        const shape = existingShapes[i];
        if (shape.type === "rect") {
            const minX = Math.min(shape.x, shape.x + shape.width);
            const maxX = Math.max(shape.x, shape.x + shape.width);
            const minY = Math.min(shape.y, shape.y + shape.height);
            const maxY = Math.max(shape.y, shape.y + shape.height);
            if (x >= minX - threshold && x <= maxX + threshold && y >= minY - threshold && y <= maxY + threshold) return shape;
        } else if (shape.type === "circle") {
            const dist = Math.sqrt(Math.pow(x - shape.centerX, 2) + Math.pow(y - shape.centerY, 2));
            if (Math.abs(dist - shape.radius) < threshold || dist < shape.radius) return shape;
        } else if (shape.type === "pencil") {
            if (shape.points.some(p => Math.sqrt(Math.pow(x - p.x, 2) + Math.pow(y - p.y, 2)) < threshold)) return shape;
        } else if (shape.type === "text") {
            const height = textSizeOf(shape);
            const width = textWidth(shape.text, height);
            if (x >= shape.x && x <= shape.x + width && y >= shape.y - height && y <= shape.y) return shape;
        } else if (shape.type === "line" || shape.type === "arrow") {
            if (shape.type === "arrow" && shape.label && boxContains(arrowLabelBox(shape), { x, y })) return shape;
            const len = Math.sqrt(Math.pow(shape.endY - shape.startY, 2) + Math.pow(shape.endX - shape.startX, 2));
            if (len < 5) {
                const distToPoint = Math.sqrt(Math.pow(x - shape.startX, 2) + Math.pow(y - shape.startY, 2));
                if (distToPoint < threshold) return shape;
            } else {
                const dist = Math.abs((shape.endY - shape.startY) * x - (shape.endX - shape.startX) * y + shape.endX * shape.startY - shape.endY * shape.startX) / len;
                if (dist < threshold && x >= Math.min(shape.startX, shape.endX) - threshold && x <= Math.max(shape.startX, shape.endX) + threshold && y >= Math.min(shape.startY, shape.endY) - threshold && y <= Math.max(shape.startY, shape.endY) + threshold) return shape;
            }
        } else if (shape.type === "image") {
            if (x >= shape.x - threshold && x <= shape.x + shape.width + threshold &&
                y >= shape.y - threshold && y <= shape.y + shape.height + threshold) {
                return shape;
            }
        } else if (shape.type === "icon") {
            if (boxContains({ x: shape.x, y: shape.y, width: shape.size, height: shape.size }, { x, y })) return shape;
            if (shape.label && boxContains(iconLabelBox(shape), { x, y })) return shape;
        } else if (shape.type === "class") {
            if (boxContains(classBox(shape), { x, y })) return shape;
        } else if (shape.type === "sequence") {
            if (boxContains(sequenceBox(shape), { x, y })) return shape;
        } else if (shape.type === "connector") {
            const path = connectorPaths.get(shape.id);
            if (path && isOnConnector(path, { x, y })) return shape;
        }
    }
    return null;
}

/** Pass `connectorPaths` to include connectors, whose position depends on other shapes. */
function getShapeBoundingBox(shape: Shape, ctx: CanvasRenderingContext2D, connectorPaths?: ReturnType<typeof layoutConnectors>): { x: number, y: number, width: number, height: number } | null {
    if (shape.type === "rect" || shape.type === "image") {
        const x = Math.min(shape.x, shape.x + shape.width);
        const y = Math.min(shape.y, shape.y + shape.height);
        const width = Math.abs(shape.width);
        const height = Math.abs(shape.height);
        return { x, y, width, height };
    }
    if (shape.type === "class") return classBox(shape);
    // Without the label, so the corners to pull are on the icon
    if (shape.type === "icon") return { x: shape.x, y: shape.y, width: shape.size, height: shape.size };
    if (shape.type === "sequence") return sequenceBox(shape);
    if (shape.type === "connector") return connectorPaths?.get(shape.id)?.bounds ?? null;
    if (shape.type === "circle") {
        return {
            x: shape.centerX - shape.radius,
            y: shape.centerY - shape.radius,
            width: shape.radius * 2,
            height: shape.radius * 2
        };
    }
    if (shape.type === "text") {
        const size = textSizeOf(shape);
        return {
            x: shape.x - 4,
            y: shape.y - size,
            width: textWidth(shape.text, size) + 8,
            height: size * 1.2
        };
    }
    if (shape.type === "line" || shape.type === "arrow") {
        const minX = Math.min(shape.startX, shape.endX);
        const maxX = Math.max(shape.startX, shape.endX);
        const minY = Math.min(shape.startY, shape.endY);
        const maxY = Math.max(shape.startY, shape.endY);
        return {
            x: minX - 4,
            y: minY - 4,
            width: (maxX - minX) + 8,
            height: (maxY - minY) + 8
        };
    }
    if (shape.type === "pencil") {
        if (!shape.points || shape.points.length === 0) return null;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of shape.points) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }
        return {
            x: minX - 4,
            y: minY - 4,
            width: (maxX - minX) + 8,
            height: (maxY - minY) + 8
        };
    }
    return null;
}

/** The area that holds everything on the board, or null when it is empty. */
function boxAround(shapes: Shape[], ctx: CanvasRenderingContext2D): { x: number, y: number, width: number, height: number } | null {
    const paths = layoutConnectors(shapes);
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const shape of shapes) {
        const boxes = [
            shape.type === "icon" ? iconArea(shape) : getShapeBoundingBox(shape, ctx, paths),
            shape.type === "arrow" && shape.label ? arrowLabelBox(shape) : null,
            (shape.type === "rect" || shape.type === "circle") && shape.label ? labelLayout(shape) : null
        ];
        for (const box of boxes) {
            if (!box) continue;
            left = Math.min(left, box.x);
            top = Math.min(top, box.y);
            right = Math.max(right, box.x + box.width);
            bottom = Math.max(bottom, box.y + box.height);
        }
    }
    return left > right ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

const PICTURE_MARGIN = 24;
/** Browsers refuse much larger canvases. */
const MAX_PICTURE_SIDE = 4000;
const MAX_PICTURE_AREA = 32_000_000;
/** The AI interviewer takes no picture with more bytes. The second quality is for a board full of photos. */
const SMALL_PICTURE = { side: 1200, bytes: 1_000_000, qualities: [0.9, 0.5] };

/** A picture from another website would stop us from saving the canvas. */
const isOurs = (shape: Shape) => shape.type !== "image" || !shape.data || shape.data.startsWith("data:image/");

/** Draws the whole board as one picture, for the report. Returns false when there is nothing on it. */
export function drawPicture(canvas: HTMLCanvasElement, shapes: Shape[], pictures: Pictures, maxSide = MAX_PICTURE_SIDE): boolean {
    const ctx = canvas.getContext("2d");
    aimArrows(shapes);
    const box = ctx && boxAround(shapes, ctx);
    if (!ctx || !box) return false;
    const width = box.width + PICTURE_MARGIN * 2, height = box.height + PICTURE_MARGIN * 2;
    const ratio = Math.min(2, maxSide / Math.max(width, height), Math.sqrt(MAX_PICTURE_AREA / (width * height)));
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    canvas.style.width = `${width}px`;
    renderScene(shapes, canvas, ctx, { x: PICTURE_MARGIN - box.x, y: PICTURE_MARGIN - box.y, scale: 1 }, "#ffffff", pictures);
    return true;
}

/**
 * The whole board as an address that holds the picture itself, for a file. It waits for pasted pictures, and `missing`
 * counts those that could not be read. No picture when there is nothing to see.
 */
export async function boardPicture(shapes: Shape[]): Promise<{ picture: string | null; missing: number }> {
    const addresses = new Map(shapes.flatMap((s) => (s.type === "image" && s.picture && s.pictureUrl ? [[s.picture, s.pictureUrl]] : [])));
    const pictures = new Pictures(async (picture) => {
        const address = addresses.get(picture);
        if (!address) throw new Error("The server gave no address for this picture");
        return loadPictureFrom(address);
    });
    const ours = shapes.filter(isOurs);
    await pictures.ready(ours);
    // A broken picture is left out
    const ready = ours.filter((s) => s.type !== "image" || pictures.of(s).state === "ready");
    const canvas = document.createElement("canvas");
    try {
        return { picture: drawPicture(canvas, ready, pictures, 8000) ? canvas.toDataURL("image/png") : null, missing: ours.length - ready.length };
    } finally {
        pictures.stop();
    }
}

const DOT_GAP = 24;

/** Dots that move and grow with the board. Further out there are fewer, so they never fill the sheet. */
function drawDots(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, camera: Camera, backgroundColor: string, ratio: number) {
    let gap = DOT_GAP * camera.scale;
    while (gap < 16) gap *= 2;
    const width = canvas.width / ratio, height = canvas.height / ratio;
    const size = Math.max(1, Math.round(1.5 * ratio)) / ratio;
    // On whole pixels, so the dots stay sharp
    const snap = (at: number) => Math.round(at * ratio) / ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.beginPath();
    for (let x = ((camera.x % gap) + gap) % gap; x < width; x += gap) {
        for (let y = ((camera.y % gap) + gap) % gap; y < height; y += gap) ctx.rect(snap(x), snap(y), size, size);
    }
    ctx.fillStyle = isDark(backgroundColor) ? "rgb(230 237 228 / .17)" : "rgb(14 42 47 / .2)";
    ctx.fill();
}

type Camera = { x: number, y: number, scale: number };

/** What only people looking at the board see. Left out of exports, slides and reports. */
interface OnScreen {
    selectedShape: Shape | null;
    selectedShapes: Shape[];
    /** The arrow in the user's hand. The shapes it is joined to are marked. */
    joining: Shape | null;
    laserPointers: Map<string, LaserPointerData>;
}

function renderScene(existingShapes: Shape[], canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, camera: Camera, backgroundColor: string, pictures: Pictures, onScreen?: OnScreen) {
    const { selectedShape, selectedShapes, joining, laserPointers }: Partial<OnScreen> = onScreen ?? {};
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // The board has more pixels than its size on the page on scaled and high-density screens
    const ratio = canvas.width / (parseFloat(canvas.style.width) || canvas.width);
    if (onScreen) drawDots(canvas, ctx, camera, backgroundColor, ratio);
    ctx.setTransform(camera.scale * ratio, 0, 0, camera.scale * ratio, camera.x * ratio, camera.y * ratio);

    const connectorPaths = layoutConnectors(existingShapes);

    existingShapes.forEach((shape) => {
        const color = inkOn(backgroundColor, shape.color);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        if (shape.type === "rect" || shape.type === "circle" || shape.type === "line" || shape.type === "pencil") {
            drawPlainShape(ctx, shape, color);
        } else if (shape.type === "text") {
            ctx.font = `${textSizeOf(shape)}px Arial`;
            ctx.fillStyle = color;
            ctx.fillText(shape.text, shape.x, shape.y);
        } else if (shape.type === "arrow") {
            drawArrow(ctx, shape, color);
        } else if (shape.type === "image") {
            drawImageShape(ctx, shape, pictures, backgroundColor);
        } else if (shape.type === "icon") {
            drawIcon(ctx, shape, color);
        } else if (shape.type === "class") {
            drawClass(ctx, shape, backgroundColor);
        } else if (shape.type === "sequence") {
            drawSequence(ctx, shape, backgroundColor);
        } else if (shape.type === "connector") {
            const path = connectorPaths.get(shape.id);
            if (path) drawConnector(ctx, path, shape.color, backgroundColor);
        }
    });

    // Draw Laser Pointers with Trail
    if (laserPointers) {
        const now = Date.now();
        laserPointers.forEach((data) => {
            if (data.points.length === 0) return;

            const age = now - data.lastUpdate;
            if (age > 1500) return;
            const overallOpacity = Math.max(0, 1 - age / 1500);

            // 1. Draw Trail segments
            if (data.points.length > 1) {
                ctx.save();
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.shadowColor = "red";

                for (let i = 1; i < data.points.length; i++) {
                    const p1 = data.points[i - 1];
                    const p2 = data.points[i];
                    const pointAge = now - p2.timestamp;
                    const trailOpacity = Math.max(0, 1 - pointAge / 800);

                    if (trailOpacity <= 0) continue;

                    ctx.beginPath();
                    ctx.strokeStyle = `rgba(255, 0, 0, ${overallOpacity * trailOpacity * 0.5})`;
                    ctx.lineWidth = (6 / camera.scale) * trailOpacity;
                    ctx.shadowBlur = (8 / camera.scale) * trailOpacity;

                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(p2.x, p2.y);
                    ctx.stroke();
                }
                ctx.restore();
            }

            // 2. Draw Current Pointer Head
            const head = data.points[data.points.length - 1];
            ctx.save();
            ctx.beginPath();
            const radius = 6 / camera.scale;

            // Draw glow
            const gradient = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, radius * 3);
            gradient.addColorStop(0, `rgba(255, 0, 0, ${overallOpacity * 0.6})`);
            gradient.addColorStop(1, `rgba(255, 0, 0, 0)`);
            ctx.fillStyle = gradient;
            ctx.arc(head.x, head.y, radius * 3, 0, Math.PI * 2);
            ctx.fill();

            // Draw core
            ctx.beginPath();
            ctx.fillStyle = `rgba(255, 0, 0, ${overallOpacity})`;
            ctx.arc(head.x, head.y, radius, 0, Math.PI * 2);
            ctx.fill();

            // Draw Name tag
            ctx.font = `${12 / camera.scale}px sans-serif`;
            const nameWidth = ctx.measureText(data.name).width;
            ctx.fillStyle = `rgba(0, 0, 0, ${overallOpacity * 0.7})`;
            ctx.fillRect(head.x + radius + 2, head.y - radius - 15 / camera.scale, nameWidth + 8 / camera.scale, 16 / camera.scale);
            ctx.fillStyle = `rgba(255, 255, 255, ${overallOpacity})`;
            ctx.fillText(data.name, head.x + radius + 6, head.y - radius - 2);

            ctx.restore();
        });
    }

    if (joining?.type === "arrow") {
        ctx.save();
        ctx.strokeStyle = MARK;
        ctx.lineWidth = 2 / camera.scale;
        for (const shape of existingShapes) {
            const box = (shape.id === joining.fromId || shape.id === joining.toId) && outlineOf(shape);
            if (!box) continue;
            ctx.beginPath();
            if (box.round) ctx.arc(box.x + box.width / 2, box.y + box.height / 2, box.width / 2 + 3, 0, 2 * Math.PI);
            else ctx.rect(box.x - 3, box.y - 3, box.width + 6, box.height + 6);
            ctx.stroke();
        }
        ctx.restore();
    }

    // Draw handles / selection highlight for ANY selected shape
    if (selectedShapes && selectedShapes.length > 0) {
        ctx.save();
        ctx.strokeStyle = MARK;
        ctx.lineWidth = 1.5 / camera.scale;
        selectedShapes.forEach(shape => {
            const bbox = getShapeBoundingBox(shape, ctx, connectorPaths);
            if (bbox) {
                ctx.strokeRect(bbox.x, bbox.y, bbox.width, bbox.height);
            }
        });
        ctx.restore();
    }

    if (selectedShape) {
        const bbox = getShapeBoundingBox(selectedShape, ctx, connectorPaths);
        if (bbox) {
            ctx.save();
            ctx.strokeStyle = MARK;
            ctx.lineWidth = 1.5 / camera.scale;
            // Lines and arrows only get a dot at each end
            const isLine = selectedShape.type === "arrow" || selectedShape.type === "line";
            if (!isLine) ctx.strokeRect(bbox.x, bbox.y, bbox.width, bbox.height);
            
            // Draw resize corner handles for resizable shapes
            if (selectedShape.type === "image" || selectedShape.type === "rect" || selectedShape.type === "pencil" || selectedShape.type === "class" || selectedShape.type === "icon") {
                const handleSize = 8 / camera.scale;
                ctx.fillStyle = "white";
                
                const handles = [
                    { x: bbox.x, y: bbox.y },
                    { x: bbox.x + bbox.width, y: bbox.y },
                    { x: bbox.x, y: bbox.y + bbox.height },
                    { x: bbox.x + bbox.width, y: bbox.y + bbox.height }
                ];
                
                handles.forEach(h => {
                    ctx.beginPath();
                    ctx.rect(h.x - handleSize / 2, h.y - handleSize / 2, handleSize, handleSize);
                    ctx.fill();
                    ctx.stroke();
                });
            } else if (selectedShape.type === "arrow" || selectedShape.type === "line") {
                ctx.fillStyle = "white";
                for (const [x, y] of [[selectedShape.startX, selectedShape.startY], [selectedShape.endX, selectedShape.endY]]) {
                    ctx.beginPath();
                    ctx.arc(x, y, 5 / camera.scale, 0, 2 * Math.PI);
                    ctx.fill();
                    ctx.stroke();
                }
            }
            ctx.restore();
        }
    }
}

/**
 * Loads the whole board, one page at a time, oldest first. `onPage` returns false
 * to stop. If a page fails, the pages already loaded stay on the board.
 */
/** Returns true once every page has been read. */
export async function loadShapes(roomId: string, getToken: () => Promise<string>, onPage: (shapes: Shape[]) => boolean): Promise<boolean> {
    let after: number | undefined;
    try {
        do {
            const res = await axios.get(`${HTTP_BACKEND}/chats/${roomId}`, {
                headers: { "Authorization": `Bearer ${await getToken()}` },
                params: { after }
            });
            // An older server does not say it, and then we ask when a picture is added
            if (typeof res.data.hasPictureStore === "boolean") setPictureStore(res.data.hasPictureStore);
            if (!onPage(shapesFromRows(res.data.messages))) return false;
            after = res.data.nextCursor ?? undefined;
        } while (after !== undefined);
        return true;
    } catch (e: any) {
        if (e.response) {
            console.error(`Failed to fetch existing shapes. Server said: ${e.response.status}`, e.response.data);
            if (e.response.status === 403) {
                console.error("403 Forbidden: Check if CLERK_SECRET_KEY is identical in both http-backend and ws-backend, and matches your Clerk dashboard.");
            }
        } else {
            console.error("Failed to fetch existing shapes", e.message || e);
        }
        return false;
    }
}

function simplifyPath(points: { x: number, y: number }[], tolerance: number = 3): { x: number, y: number }[] {
    if (points.length <= 2) return points;
    
    const result = [points[0]];
    let lastPoint = points[0];
    
    for (let i = 1; i < points.length - 1; i++) {
        const point = points[i];
        const dist = Math.sqrt(Math.pow(point.x - lastPoint.x, 2) + Math.pow(point.y - lastPoint.y, 2));
        if (dist >= tolerance) {
            result.push(point);
            lastPoint = point;
        }
    }
    
    result.push(points[points.length - 1]);
    return result;
}
