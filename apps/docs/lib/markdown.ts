/**
 * Reads the part of Markdown that the pages in content/ use. Anything else is an error, so that a
 * typing mistake stops the build instead of showing up on the site.
 */

export type Inline =
    | { type: "text" | "code" | "kbd"; text: string }
    | { type: "strong"; children: Inline[] }
    | { type: "link"; href: string; children: Inline[] };

export type CalloutKind = "note" | "tip" | "warning";

export type Block =
    | { type: "heading"; level: 2 | 3; id: string; children: Inline[] }
    | { type: "paragraph"; children: Inline[] }
    | { type: "list"; ordered: boolean; items: Block[][] }
    | { type: "table"; head: Inline[][]; rows: Inline[][][] }
    /** `title` is a file name or a few words above the code. */
    | { type: "code"; language: string; title: string; text: string }
    | { type: "image"; src: string; alt: string; caption: string }
    | { type: "callout"; kind: CalloutKind; children: Block[] };

export interface Document {
    title: string;
    description: string;
    blocks: Block[];
}

const FENCE = /^```(\S*) ?(.*)$/;
const HEADING = /^(#+) (.+)$/;
const ITEM = /^(-|\d+\.) (.+)$/;
const IMAGE = /^!\[([^\]]+)\]\((\S+?)(?: "([^"]*)")?\)$/;
const CALLOUT = /^> \[!(NOTE|TIP|WARNING)\]$/;
const INLINE = /`([^`]+)`|<kbd>(.+?)<\/kbd>|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/;

/** What starts a block that is not a paragraph. */
const isSpecial = (line: string) => [FENCE, HEADING, ITEM, IMAGE].some((pattern) => pattern.test(line)) || /^[|>]/.test(line);

export function parseInline(text: string): Inline[] {
    const match = INLINE.exec(text);
    if (!match) {
        if (/\*\*|`|\]\(|<\/?[a-z]/.test(text)) throw new Error(`This does not end, or is not supported: "${text}"`);
        return text ? [{ type: "text", text: text.replace(/\\([|*[\]])/g, "$1") }] : [];
    }
    const [whole, code, kbd, strong, label, href] = match;
    const found: Inline =
        code !== undefined ? { type: "code", text: code.replaceAll("\\|", "|") }
        : kbd !== undefined ? { type: "kbd", text: kbd }
        : strong !== undefined ? { type: "strong", children: parseInline(strong) }
        : { type: "link", href: href!, children: parseInline(label!) };
    return [...parseInline(text.slice(0, match.index)), found, ...parseInline(text.slice(match.index + whole.length))];
}

export function plainText(parts: Inline[]): string {
    return parts.map((part) => ("children" in part ? plainText(part.children) : part.text)).join("");
}

export function slugify(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const indentOf = (line: string) => line.length - line.trimStart().length;
/** The cells of a table line. A bar inside a cell is written as \| */
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => parseInline(cell.trim()));

function parseBlocks(lines: string[], ids: Set<string>): Block[] {
    const blocks: Block[] = [];
    /** Takes lines from the front for as long as the test says so. */
    const takeWhile = (test: (line: string) => boolean) => {
        const end = lines.findIndex((line) => !test(line));
        return lines.splice(0, end === -1 ? lines.length : end);
    };

    while (lines.length) {
        const line = lines[0]!;
        if (!line.trim()) {
            lines.shift();
            continue;
        }

        const fence = FENCE.exec(line);
        if (fence) {
            lines.shift();
            const text = takeWhile((l) => l !== "```").join("\n");
            if (!lines.length) throw new Error(`This code does not end: ${line}`);
            lines.shift();
            blocks.push({ type: "code", language: fence[1]!, title: fence[2]!, text });
            continue;
        }

        const heading = HEADING.exec(line);
        if (heading) {
            lines.shift();
            const level = heading[1]!.length;
            if (level !== 2 && level !== 3) throw new Error(`Only ## and ### are for headings: "${line}"`);
            const children = parseInline(heading[2]!);
            const base = slugify(plainText(children));
            let id = base;
            for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
            ids.add(id);
            blocks.push({ type: "heading", level, id, children });
            continue;
        }

        const image = IMAGE.exec(line);
        if (image) {
            lines.shift();
            blocks.push({ type: "image", alt: image[1]!, src: image[2]!, caption: image[3] ?? "" });
            continue;
        }

        if (line.startsWith(">")) {
            const quoted = takeWhile((l) => l.startsWith(">"));
            const kind = CALLOUT.exec(quoted[0]!)?.[1];
            if (!kind) throw new Error(`A quote has to start with > [!NOTE], > [!TIP] or > [!WARNING]: "${line}"`);
            blocks.push({ type: "callout", kind: kind.toLowerCase() as CalloutKind, children: parseBlocks(quoted.slice(1).map((l) => l.replace(/^> ?/, "")), ids) });
            continue;
        }

        if (line.startsWith("|")) {
            const [head, rule, ...rows] = takeWhile((l) => l.startsWith("|"));
            if (!rule || !/^\|( ?:?-+:? ?\|)+$/.test(rule)) throw new Error(`A table needs a line of dashes below its first line: "${line}"`);
            const table = { type: "table" as const, head: cellsOf(head!), rows: rows.map(cellsOf) };
            const uneven = table.rows.findIndex((row) => row.length !== table.head.length);
            if (uneven !== -1) throw new Error(`This line of a table has another number of cells: "${rows[uneven]}"`);
            blocks.push(table);
            continue;
        }

        const item = ITEM.exec(line);
        if (item) {
            const ordered = item[1] !== "-";
            if (ordered && item[1] !== "1.") throw new Error(`A numbered list has to start with 1. Indent what belongs to the item before: "${line}"`);
            const items: Block[][] = [];
            while (lines.length) {
                const next = ITEM.exec(lines[0]!);
                if (!next || (next[1] !== "-") !== ordered) break;
                lines.shift();
                const depth = next[1]!.length + 1;
                const rest = takeWhile((l) => !l.trim() || indentOf(l) >= depth);
                items.push(parseBlocks([next[2]!, ...rest.map((l) => l.slice(depth))], ids));
            }
            blocks.push({ type: "list", ordered, items });
            continue;
        }

        if (/^\s/.test(line)) throw new Error(`This line is indented but belongs to nothing: "${line}"`);
        const text = [lines.shift()!, ...takeWhile((l) => !!l.trim() && !/^\s/.test(l) && !isSpecial(l))].join(" ");
        blocks.push({ type: "paragraph", children: parseInline(text) });
    }
    return blocks;
}

/** A page: title and description between two lines of dashes, and then the text. */
export function parseDocument(source: string): Document {
    const match = /^---\ntitle: (.+)\ndescription: (.+)\n---\n([\s\S]+)$/.exec(source.replaceAll("\r\n", "\n"));
    if (!match) throw new Error("A page has to start with ---, its title, its description and --- again.");
    const [, title, description, body] = match;
    return { title: title!, description: description!, blocks: parseBlocks(body!.trimEnd().split("\n"), new Set()) };
}

/** Everything inside a block, with the blocks and links it holds. */
export function textOf(block: Block): string {
    switch (block.type) {
        case "heading":
        case "paragraph": return plainText(block.children);
        case "list": return block.items.map((item) => item.map(textOf).join(" ")).join(" ");
        case "table": return [block.head, ...block.rows].map((row) => row.map(plainText).join(", ")).join(". ");
        case "code": return `${block.title} ${block.text}`.trim();
        case "image": return block.caption;
        case "callout": return block.children.map(textOf).join(" ");
    }
}

export function linksOf(blocks: Block[]): string[] {
    const inline = (parts: Inline[]): string[] =>
        parts.flatMap((part) => ("children" in part ? [...(part.type === "link" ? [part.href] : []), ...inline(part.children)] : []));
    return blocks.flatMap((block) => {
        switch (block.type) {
            case "heading":
            case "paragraph": return inline(block.children);
            case "list": return block.items.flatMap(linksOf);
            case "table": return [block.head, ...block.rows].flat().flatMap(inline);
            case "callout": return linksOf(block.children);
            default: return [];
        }
    });
}
