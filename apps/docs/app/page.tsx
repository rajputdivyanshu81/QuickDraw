import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/Footer";
import { InterviewSteps, Setup, ToolSheet } from "@/components/home/Exhibits";
import { Home, type Chapter } from "@/components/home/Home";
import { PARTS } from "@/components/home/stage/parts";
import type { Happening } from "@/components/home/WhatHappens";
import { InkOnView } from "@/components/InkOnView";
import { getMenu, linkTo } from "@/lib/content";
import "./home.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/** A link whose words are not the title of the page. */
const named = (page: string, title: string) => ({ ...linkTo(page), title });

export default function HomePage() {
    // The model links to pages by itself, so its addresses are checked here
    PARTS.forEach(({ href }) => linkTo(href.replace("/docs/", "")));

    const menu = getMenu();
    const happenings: Happening[] = [
        { action: "draw", name: "Draw", text: "You see it at once. The WebSocket server saves it, then sends it to everyone in the room.", link: named("architecture#how-a-shape-reaches-the-others", "How a shape reaches the others") },
        { action: "notes", name: "Write", more: "notes", text: "The HTTP server saves them. The other browsers ask for the newest text every 2.5 seconds.", link: named("chat-and-notes#notes", "Notes") },
        { action: "run", name: "Run", more: "code", text: "Python and TypeScript run in your browser. Java and C++ go to an outside service.", link: named("code#where-your-code-runs", "Where your code runs") },
        { action: "call", name: "Call", text: "The HTTP server gives you a token. Video and sound then go through Stream, not through our servers.", link: named("calls", "Video calls") },
        { action: "ask", name: "Ask AI", text: "Your key goes through the HTTP server to the AI provider you chose. The server does not save it.", link: named("ai#where-your-key-is-stored", "Where your key is stored") },
    ];
    const chapters: Chapter[] = [
        {
            id: "guides", grade: "red", side: "right",
            title: "Draw, write and talk in one room",
            body: "Start with the board. Notes, code, chat and video are in the same room.",
            exhibit: <ToolSheet />,
        },
        {
            id: "interviews", grade: "amber", side: "below",
            title: "Run an interview, step by step",
            body: <span>From the first plan to the report. Did someone invite you? <Link href={linkTo("interviews/candidates").href}>Read the page for candidates</Link>.</span>,
            exhibit: <InterviewSteps />,
        },
        {
            id: "developers", grade: "teal", side: "left",
            title: "Run it yourself",
            body: "The code is open. It is one site, two small servers and a PostgreSQL database.",
            exhibit: <Setup />,
        },
    ];

    return (
        <div className="qd" data-grade="theme">
            <a href="#content" className="skip">Skip to the text</a>
            <Home
                menu={menu}
                happenings={happenings}
                chapters={chapters}
                ending={
                    <nav aria-label="Every page" className="qd-index pages">
                        {menu.map((group) => (
                            <div key={group.title}>
                                <h3>{group.title}</h3>
                                <ul>{group.pages.map(({ href, title }) => <li key={href}><Link href={href}>{title}</Link></li>)}</ul>
                            </div>
                        ))}
                    </nav>
                }
            />
            <Footer closing />
            <InkOnView />
        </div>
    );
}
