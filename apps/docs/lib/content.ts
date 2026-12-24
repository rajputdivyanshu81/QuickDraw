import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { isDrawing } from "./drawings.ts";
import { docsPath } from "./links.ts";
import { linksOf, parseDocument, plainText, textOf, type Block, type Document } from "./markdown.ts";
import { GROUPS, SLUGS, type MenuGroup } from "./nav.ts";
import type { SearchEntry } from "./search.ts";

export interface Page extends Document {
    slug: string;
    /** The heading of its part of the menu. */
    group: string;
}

const ROOT = process.cwd();

function load(slug: string, group: string): Page {
    try {
        return { slug, group, ...parseDocument(readFileSync(path.join(ROOT, "content", `${slug}.md`), "utf8")) };
    } catch (error) {
        throw new Error(`content/${slug}.md: ${(error as Error).message}`);
    }
}

const idsOf = (blocks: Block[]) => blocks.flatMap((block) => (block.type === "heading" ? [block.id] : []));

/** Finds links to pages and headings that do not exist, missing pictures, and files that are in no menu. */
function check(pages: Page[]) {
    const headings = new Map(pages.map((page) => [docsPath(page.slug), new Set(idsOf(page.blocks))]));
    const mistakes: string[] = [];
    for (const page of pages) {
        const own = docsPath(page.slug);
        for (const href of linksOf(page.blocks)) {
            if (/^https?:\/\//.test(href) || href === "/") continue;
            const [target, id] = href.split("#") as [string, string?];
            const ids = headings.get(target || own);
            if (!ids) mistakes.push(`content/${page.slug}.md links to ${href}, which is not a page.`);
            else if (id && !ids.has(id)) mistakes.push(`content/${page.slug}.md links to ${href}, but that page has no such heading.`);
        }
        for (const block of page.blocks) {
            if (block.type === "image" && !statSync(path.join(ROOT, "public", block.src), { throwIfNoEntry: false })) {
                mistakes.push(`content/${page.slug}.md shows ${block.src}, which is not in public/.`);
            }
            if (block.type === "code" && block.language === "drawing" && !isDrawing(block.title)) {
                mistakes.push(`content/${page.slug}.md asks for the drawing ${block.title}, which is not in lib/drawings.ts.`);
            }
        }
    }
    const files = readdirSync(path.join(ROOT, "content"), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".md"));
    for (const file of files) {
        const slug = file.replaceAll("\\", "/").replace(/\.md$/, "");
        if (!SLUGS.includes(slug)) mistakes.push(`content/${slug}.md is missing in lib/nav.ts.`);
    }
    if (mistakes.length) throw new Error(mistakes.join("\n"));
}

let loaded: Page[] | undefined;

export function getPages(): Page[] {
    // While writing, a reload of the page has to show the new text
    if (loaded && process.env.NODE_ENV === "production") return loaded;
    const pages = GROUPS.flatMap((group) => group.pages.map((slug) => load(slug, group.title)));
    check(pages);
    return (loaded = pages);
}

export function getMenu(): MenuGroup[] {
    const pages = getPages();
    return GROUPS.map(({ title }) => ({
        title,
        pages: pages.filter((page) => page.group === title).map((page) => ({ href: docsPath(page.slug), title: page.title })),
    }));
}

export interface PageLink { href: string; title: string }

/** A link from a page that is not in content/, such as the home page. Stops the build if the page or the heading does not exist. */
export function linkTo(target: string): PageLink {
    const [slug, id] = target.split("#") as [string, string?];
    const page = getPages().find((each) => each.slug === slug);
    if (!page || (id && !idsOf(page.blocks).includes(id))) throw new Error(`There is no page or heading ${target}.`);
    return { href: `${docsPath(slug)}${id ? `#${id}` : ""}`, title: page.title };
}

/** One entry for the start of each page and one for each heading in it. */
export function getSearchIndex(): SearchEntry[] {
    return getPages().flatMap((page) => {
        const href = docsPath(page.slug);
        const entries: SearchEntry[] = [{ href, page: page.title, heading: "", group: page.group, text: page.description }];
        for (const block of page.blocks) {
            if (block.type === "heading") entries.push({ href: `${href}#${block.id}`, page: page.title, heading: plainText(block.children), group: page.group, text: "" });
            else {
                const entry = entries.at(-1)!;
                entry.text = `${entry.text} ${textOf(block)}`.trim();
            }
        }
        return entries;
    });
}
