/** Parts of the notes that begin on a line of their own. */
const BLOCKS = new Set(["DIV", "P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "PRE", "BLOCKQUOTE", "TABLE", "TR"]);
const BULLET = "- ";

/**
 * The notes as plain text with their lines, for the AI interviewer. Works from the elements and not from innerText, which
 * is wrong while the notes are hidden. The problem card at the top is left out: the AI gets the problem on its own.
 */
export function notesToText(notes: Node): string {
    const lines = [""];
    const write = (text: string) => { lines[lines.length - 1] += text; };
    const startLine = () => {
        const last = lines[lines.length - 1]!;
        if (last.trim() && last !== BULLET) lines.push("");
        // Spaces between two parts are not there on the page
        else if (last !== BULLET) lines[lines.length - 1] = "";
    };
    const read = (node: Node, isCode = false) => {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.nodeValue ?? "";
            if (isCode) text.split(/\r?\n/).forEach((line, i) => { if (i > 0) lines.push(""); write(line); });
            else write(text.replace(/\s+/g, " ")); // as the browser shows it
            return;
        }
        const { tagName } = node as Element;
        if ((node as Element).getAttribute?.("contenteditable") === "false") return;
        if (tagName === "BR") return void lines.push("");
        const isBlock = BLOCKS.has(tagName);
        if (isBlock) startLine();
        if (tagName === "LI") write(BULLET);
        node.childNodes.forEach((child) => read(child, isCode || tagName === "PRE"));
        if (isBlock) startLine();
    };
    read(notes);
    return lines.map((line) => line.trimEnd())
        // A list without words, and the line under the card that says where to write
        .filter((line) => line !== BULLET.trim() && line !== NOTES_START)
        .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Under the problem card of an interview, until somebody writes there. */
export const NOTES_START = "// Write your system design notes or API designs here...";
