import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Ink, Note } from "@/components/Ink";
import { Navbar } from "@/components/Navbar";
import { SearchButton } from "@/components/SearchButton";
import { getMenu } from "@/lib/content";
import { docsPath } from "@/lib/links";
import { sketchArrow, sketchRect } from "@/lib/sketch";

export const metadata: Metadata = { title: "Page not found" };

const PLACES = [
    { slug: "getting-started", title: "Getting started" },
    { slug: "interviews", title: "Set up an interview" },
    { slug: "interviews/candidates", title: "For candidates" },
    { slug: "faq", title: "Questions and problems" },
    { slug: "local-setup", title: "Run it on your computer" },
];

export default function NotFound() {
    return (
        <div className="qd is-calm">
            <Navbar menu={getMenu()} />
            <main className="docs-lost">
                <div>
                    <p className="docs-group">404</p>
                    <h1>Nothing is drawn here</h1>
                    <p className="docs-lead">This page does not exist, or it has another address now.</p>
                    <div className="docs-lost-do">
                        <SearchButton />
                        <Link href="/" className="qd-btn qd-btn-quiet">To the start</Link>
                    </div>
                    <ul>{PLACES.map(({ slug, title }) => <li key={slug}><Link href={docsPath(slug)}>{title}</Link></li>)}</ul>
                </div>
                <svg viewBox="0 0 420 300" aria-hidden="true">
                    <Ink d={sketchRect(30, 60, 130, 80, 3)} />
                    <Note x={95} y={107} at={0.4}>You</Note>
                    <Ink d={sketchArrow(170, 102, 268, 150, 5)} at={0.6} tone="paper" />
                    <Ink d="M280,128 q18,-16 40,-12 M344,122 q22,8 26,30 M372,180 q-4,26 -28,34 M318,220 q-26,0 -36,-22 M274,176 q-4,-12 0,-24" at={0.9} tone="paper" />
                    <Ink d="M300,150 l44,42 M346,148 l-48,46" at={1.5} tone="red" width={4} />
                    <Note x={324} y={250} at={1.9} tone="red">the page</Note>
                </svg>
            </main>
            <Footer />
        </div>
    );
}
