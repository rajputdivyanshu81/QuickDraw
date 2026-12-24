import type { Tool } from "@/components/Toolbar";

export type PanelView = "Brief" | "Notes" | "Code" | "Board" | "Split";
export type Shortcut =
    | { tool: Tool }
    | { view: PanelView }
    | { action: "undo" | "redo" | "fit" | "escape" | "help" | "icons" };

type Key = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

export const TOOL_KEYS: Partial<Record<Tool, { key: string; label: string }>> = {
    select: { key: "V", label: "Select" },
    pan: { key: "H", label: "Move the board" },
    pencil: { key: "P", label: "Pencil" },
    line: { key: "L", label: "Line" },
    arrow: { key: "A", label: "Arrow" },
    rect: { key: "R", label: "Rectangle" },
    circle: { key: "C", label: "Circle" },
    class: { key: "U", label: "Class box" },
    connector: { key: "K", label: "Connect classes" },
    sequence: { key: "S", label: "Sequence diagram" },
    text: { key: "T", label: "Text" },
    eraser: { key: "E", label: "Eraser" },
};
export const VIEWS: PanelView[] = ["Brief", "Notes", "Code", "Board", "Split"];

/** The panel keys that do something, when the text beside the board has these parts. */
export const viewKeys = (tabs: readonly PanelView[]) =>
    VIEWS.flatMap((view, i) => (view === "Board" || view === "Split" || tabs.includes(view) ? [{ view, key: `Alt+${i + 1}` }] : []));

const toolFor = new Map(Object.entries(TOOL_KEYS).map(([tool, { key }]) => [key.toLowerCase(), tool as Tool]));

/** What a key press means. While someone is typing, only the panel keys work. */
export function shortcutFor(e: Key, typing: boolean): Shortcut | null {
    const command = e.ctrlKey || e.metaKey;
    // By position, because Alt types other characters on a Mac. AltGr arrives as Ctrl+Alt.
    if (e.altKey) {
        const view = VIEWS[Number(/^Digit([1-9])$/.exec(e.code)?.[1]) - 1];
        return view && !command && !e.shiftKey ? { view } : null;
    }
    if (typing) return null;

    const key = e.key.toLowerCase();
    if (command) {
        if (key === "z") return { action: e.shiftKey ? "redo" : "undo" };
        return key === "y" ? { action: "redo" } : null;
    }
    if (e.key === "Escape") return { action: "escape" };
    if (e.key === "?") return { action: "help" };
    if (e.shiftKey) return e.code === "Digit1" ? { action: "fit" } : null;
    if (key === "i") return { action: "icons" };
    const tool = toolFor.get(key);
    return tool ? { tool } : null;
}

export function isTyping(element: Element | null): boolean {
    return element instanceof HTMLElement
        && (element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName));
}
