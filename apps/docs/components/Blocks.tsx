import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { DRAWINGS, isDrawing } from "@/lib/drawings";
import { plainText, type Block, type CalloutKind, type Inline } from "@/lib/markdown";
import { pictureSize } from "@/lib/pictures";
import { CopyButton } from "./CopyButton";
import { Stroke } from "./Stroke";
import { SystemSketch } from "./SystemSketch";

const CALLOUTS: Record<CalloutKind, string> = { note: "Good to know", tip: "Tip", warning: "Careful" };
const LANGUAGES: Record<string, string> = { bash: "Terminal", powershell: "PowerShell", json: "JSON", http: "HTTP" };

/** Paths may break after a slash. By itself Chrome does not do that. */
const breakable = (text: string) => text.split(/(?<=\w\/)(?=[\w:])/).flatMap((piece, i) => (i ? [<wbr key={i} />, piece] : [piece]));

export function Text({ parts }: { parts: Inline[] }) {
    return parts.map((part, i) => {
        switch (part.type) {
            case "text": return <Fragment key={i}>{part.text}</Fragment>;
            case "code": return <code key={i}>{breakable(part.text)}</code>;
            case "kbd": return <kbd key={i}>{part.text}</kbd>;
            case "strong": return <strong key={i}><Text parts={part.children} /></strong>;
            case "link": return /^https?:/.test(part.href)
                ? <a key={i} href={part.href}><Text parts={part.children} /></a>
                : <Link key={i} href={part.href}><Text parts={part.children} /></Link>;
        }
    });
}

function Heading({ block: { level, id, children } }: { block: Extract<Block, { type: "heading" }> }) {
    const Tag = level === 2 ? "h2" : "h3";
    return (
        <Tag id={id} data-ink={level === 2 ? "" : undefined}>
            <Text parts={children} />{" "}
            <a href={`#${id}`} className="docs-anchor" aria-label="Link to this part">#</a>
            {level === 2 && <Stroke tone="teal" />}
        </Tag>
    );
}

function Code({ block: { language, title, text } }: { block: Extract<Block, { type: "code" }> }) {
    const name = title || LANGUAGES[language];
    return (
        <figure className="docs-code" data-grade="night">
            <figcaption><span>{name}</span><CopyButton text={text} /></figcaption>
            <pre tabIndex={0} aria-label={name ?? "Example"}><code>{text}</code></pre>
        </figure>
    );
}

function Table({ block: { head, rows } }: { block: Extract<Block, { type: "table" }> }) {
    return (
        // Wide tables scroll inside this box, and the keyboard can reach it
        <div className="docs-table" tabIndex={0} role="group" aria-label={`Table: ${head.map(plainText).filter(Boolean).join(", ")}`}>
            <table data-columns={head.length}>
                <thead><tr>{head.map((cell, i) => <th key={i} scope="col"><Text parts={cell} /></th>)}</tr></thead>
                <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} data-name={plainText(head[j]!)}><span><Text parts={cell} /></span></td>)}</tr>)}</tbody>
            </table>
        </div>
    );
}

function Picture({ block: { src, alt, caption } }: { block: Extract<Block, { type: "image" }> }) {
    return (
        <figure className="docs-picture">
            <Image src={src} alt={alt} {...pictureSize(src)} sizes="(max-width: 800px) 100vw, 760px" />
            {caption && <figcaption>{caption}</figcaption>}
        </figure>
    );
}

function One({ block }: { block: Block }) {
    switch (block.type) {
        case "heading": return <Heading block={block} />;
        case "paragraph": return <p><Text parts={block.children} /></p>;
        case "table": return <Table block={block} />;
        case "image": return <Picture block={block} />;
        case "callout": return (
            <aside className="docs-callout" data-kind={block.kind}>
                <b>{CALLOUTS[block.kind]}</b>
                <Blocks blocks={block.children} />
            </aside>
        );
        case "code": return block.language === "drawing" && isDrawing(block.title)
            ? <figure className="docs-drawing" data-ink=""><SystemSketch label={DRAWINGS[block.title]} /></figure>
            : <Code block={block} />;
        case "list": {
            const Tag = block.ordered ? "ol" : "ul";
            return <Tag>{block.items.map((item, i) => <li key={i}><Item blocks={item} /></li>)}</Tag>;
        }
    }
}

/** The first paragraph of an item is only text, so that short lists stay close together. */
function Item({ blocks: [first, ...rest] }: { blocks: Block[] }) {
    if (first?.type !== "paragraph") return <Blocks blocks={first ? [first, ...rest] : rest} />;
    return <><Text parts={first.children} />{rest.length > 0 && <Blocks blocks={rest} />}</>;
}

export function Blocks({ blocks }: { blocks: Block[] }) {
    return blocks.map((block, i) => <One key={i} block={block} />);
}
