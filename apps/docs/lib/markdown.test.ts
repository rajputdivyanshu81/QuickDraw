import assert from "node:assert/strict";
import { test } from "node:test";
import { linksOf, parseDocument, parseInline, textOf, type Block } from "./markdown.ts";

const page = (body: string) => parseDocument(`---\ntitle: A page\ndescription: What it is.\n---\n\n${body}\n`).blocks;

test("reads the title and the description", () => {
    const { title, description } = parseDocument("---\r\ntitle: A: page\r\ndescription: What it is.\r\n---\r\nText\r\n");
    assert.deepEqual([title, description], ["A: page", "What it is."]);
    assert.throws(() => parseDocument("# A page\n"), /has to start with/);
});

test("reads text with code, keys, bold and links", () => {
    assert.deepEqual(parseInline("Press <kbd>Ctrl</kbd> or `a \\| b`, **not [this](/docs/faq)**."), [
        { type: "text", text: "Press " },
        { type: "kbd", text: "Ctrl" },
        { type: "text", text: " or " },
        { type: "code", text: "a | b" },
        { type: "text", text: ", " },
        { type: "strong", children: [{ type: "text", text: "not " }, { type: "link", href: "/docs/faq", children: [{ type: "text", text: "this" }] }] },
        { type: "text", text: "." },
    ]);
});

test("stops at what it does not know", () => {
    for (const text of ["**open", "a `tick", "<b>bold</b>", "[a](b c)", "# Too big", "#### Too small", "> A plain quote", "```js\nno end", "  indented", "Text\n  - indented too little to be inside", "| a |\n| b |", "1. One\n\nText\n\n2. Two"]) {
        assert.throws(() => page(text), Error, text);
    }
    assert.throws(() => page("| a | b |\n| --- | --- |\n| 1 |"), /another number of cells/);
});

test("gives headings with the same text different ids", () => {
    const ids = page("## Limits\n\n### POST /rooms/:roomId/call\n\n## Limits").map((block) => (block as Extract<Block, { type: "heading" }>).id);
    assert.deepEqual(ids, ["limits", "post-rooms-roomid-call", "limits-2"]);
});

test("keeps lists, code and callouts together", () => {
    const [list, after] = page("1. First\n   and more\n\n   ```bash Terminal\n   pnpm dev\n   ```\n2. Second\n   - Inside\n\nAfter") as [Extract<Block, { type: "list" }>, Block];
    assert.equal(list.ordered, true);
    assert.deepEqual(list.items.map((item) => item.map((block) => block.type)), [["paragraph", "code"], ["paragraph", "list"]]);
    assert.equal(textOf(list.items[0]![0]!), "First and more");
    assert.deepEqual(list.items[0]![1], { type: "code", language: "bash", title: "Terminal", text: "pnpm dev" });
    assert.equal(textOf(after), "After");
    const [callout] = page("> [!WARNING]\n> Do not.\n> - Really\n") as [Extract<Block, { type: "callout" }>];
    assert.deepEqual([callout.kind, callout.children.map((block) => block.type)], ["warning", ["paragraph", "list"]]);
});

test("reads tables and finds the links in them", () => {
    const blocks = page("| Name | Use |\n| --- | :--: |\n| `a \\| b` | [Board](/docs/board#tools) |");
    assert.equal(textOf(blocks[0]!), "Name, Use. a | b, Board");
    assert.deepEqual(linksOf(blocks), ["/docs/board#tools"]);
});
