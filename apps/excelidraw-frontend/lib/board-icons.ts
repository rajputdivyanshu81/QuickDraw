/** One icon of config/board-icons.json, which scripts/make-icons.mjs writes. */
export interface BoardIcon {
    name: string;
    group: string;
    /** More words to find it with. */
    words: string;
    path: string;
    line?: boolean;
}

export const ICON_GROUPS = [
    { id: "parts", name: "System parts" },
    { id: "aws", name: "AWS" },
    { id: "gcp", name: "Google Cloud" },
    { id: "azure", name: "Azure" },
    { id: "data", name: "Data and queues" },
    { id: "devops", name: "DevOps" },
    { id: "code", name: "Languages" },
    { id: "apps", name: "Apps and brands" },
    { id: "things", name: "Everyday things" },
] as const;

/** What a drag from the panel to the board carries. */
export const ICON_DRAG = "application/x-quickdraw-icon";

/** Large, so it is only loaded when someone opens the panel. */
export const loadIcons = (): Promise<BoardIcon[]> => import("@/config/board-icons.json").then((file) => file.default);

const NO_MATCH = 9;
const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);
/** "Node.js", "node js" and "nodejs" are the same. */
const squash = (text: string) => wordsOf(text).join("");

/** How well an icon fits, lower is better. */
function rank(icon: BoardIcon, whole: string, parts: string[]): number {
    const name = squash(icon.name);
    if (name === whole) return 0;
    if (name.startsWith(whole)) return 1;
    const nameWords = wordsOf(icon.name), more = wordsOf(icon.words);
    // Every word has to fit somewhere, and the worst one counts
    return Math.max(...parts.map((part) =>
        nameWords.some((word) => word.startsWith(part)) ? 2
            : more.includes(part) ? 3
                : more.some((word) => word.startsWith(part)) ? 4
                    : part.length > 2 && name.includes(part) ? 5 : NO_MATCH));
}

/** The icons that fit the text, best first. Without text, all of the group. */
export function findIcons(icons: BoardIcon[], text: string, group?: string): BoardIcon[] {
    const inGroup = group ? icons.filter((icon) => icon.group === group) : icons;
    const parts = wordsOf(text);
    if (parts.length === 0) return inGroup;
    const whole = parts.join("");
    return inGroup
        .map((icon) => ({ icon, at: rank(icon, whole, parts) }))
        .filter(({ at }) => at < NO_MATCH)
        .sort((a, b) => a.at - b.at)
        .map(({ icon }) => icon);
}
