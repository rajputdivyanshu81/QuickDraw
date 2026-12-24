import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Pencil } from "lucide-react";
import { Blocks } from "@/components/Blocks";
import { PageContents, type ContentsItem } from "@/components/PageContents";
import { Stroke } from "@/components/Stroke";
import { getPages } from "@/lib/content";
import { docsPath, editUrl } from "@/lib/links";
import { plainText } from "@/lib/markdown";

// Every page is made when the site is built. Any other address is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => getPages().map(({ slug }) => ({ slug: slug.split("/") }));

interface Props { params: Promise<{ slug: string[] }> }

async function find({ params }: Props) {
    const slug = (await params).slug.join("/");
    const pages = getPages();
    const at = pages.findIndex((page) => page.slug === slug);
    if (at === -1) notFound();
    return { page: pages[at]!, before: pages[at - 1], after: pages[at + 1] };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { page: { slug, title, description } } = await find(props);
    return { title, description, alternates: { canonical: docsPath(slug) }, openGraph: { type: "article", title, description, url: docsPath(slug), images: ["/images/landing.png"] } };
}

export default async function DocsPage(props: Props) {
    const { page, before, after } = await find(props);
    const contents: ContentsItem[] = page.blocks.flatMap((block) =>
        (block.type === "heading" ? [{ id: block.id, level: block.level, text: plainText(block.children) }] : []));

    return (
        <>
            <main id="content" tabIndex={-1} className="docs-page">
                <article>
                    <header data-ink="">
                        <p className="docs-group">{page.group}</p>
                        <h1>{page.title}</h1>
                        <Stroke tone="red" long />
                        <p className="docs-lead">{page.description}</p>
                    </header>
                    {contents.length > 2 && (
                        <details className="docs-contents-small">
                            <summary>On this page</summary>
                            <PageContents items={contents} />
                        </details>
                    )}
                    <Blocks blocks={page.blocks} />
                </article>

                <div className="qd-ticks qd-ticks-up" data-ink="" />
                <p className="docs-edit">
                    <a href={editUrl(page.slug)} target="_blank" rel="noopener noreferrer"><Pencil size={15} aria-hidden="true" /> Edit this page on GitHub</a>
                </p>
                <nav className="docs-turn" aria-label="Previous and next page">
                    {before && <Link href={docsPath(before.slug)} rel="prev"><ArrowLeft size={20} aria-hidden="true" /><span><small>Previous</small> {before.title}</span></Link>}
                    {after && <Link href={docsPath(after.slug)} rel="next"><span><small>Next</small> {after.title}</span><ArrowRight size={20} aria-hidden="true" /></Link>}
                </nav>
            </main>
            {contents.length > 1 && (
                <nav className="docs-contents" aria-label="On this page">
                    <p>On this page</p>
                    <PageContents items={contents} />
                </nav>
            )}
        </>
    );
}
