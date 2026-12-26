"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignedIn, UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/landing/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./interview.css";

interface Page { href: string; name: string }
/** The menu, and the pages of each part, which are in a second line while you are in it. */
const PARTS: (Page & { pages?: Page[] })[] = [
    { href: "/boards", name: "My boards" },
    {
        href: "/problems", name: "Practice", pages: [
            { href: "/problems", name: "DSA problems" },
            { href: "/interviews/practice", name: "HLD and LLD" },
        ]
    },
    {
        href: "/interviews", name: "Interviews", pages: [
            { href: "/interviews", name: "My interviews" },
            { href: "/interviews/schedule", name: "Schedule" },
            { href: "/interviews/candidates", name: "Candidates" },
            { href: "/interviews/team", name: "Team" },
            { href: "/interviews/questions", name: "My questions" },
            { href: "/interviews/recordings", name: "Recordings" },
        ]
    },
    { href: "/settings", name: "Settings" },
];

/** The page of one interview has no name in the menu, but it is in that part. */
const partOf = (path: string) => PARTS.find(({ href, pages }) => (pages ?? [{ href }]).some((page) => page.href === path))
    ?? PARTS.find(({ href }) => path.startsWith(`${href}/`));

export function InterviewsHeader() {
    const path = usePathname();
    const part = partOf(path);
    return (
        <>
            <header className="qd-nav iv-nav">
                <Link href="/" className="qd-logo"><Logo /></Link>
                <SignedIn><Pages label="Main" pages={PARTS} current={part?.href} isPage={part?.href === path} /></SignedIn>
                <div className="qd-nav-actions">
                    <ThemeToggle />
                    <SignedIn><UserButton /></SignedIn>
                </div>
            </header>
            {part?.pages && <SignedIn><Pages key={part.href} label={part.name} pages={part.pages} current={path} isPage className="iv-nav-sub" /></SignedIn>}
        </>
    );
}

/** One line. If it does not fit it scrolls, with the current page in view. */
function Pages({ label, pages, current, isPage, className = "" }: {
    label: string;
    pages: Page[];
    current?: string;
    /** false when only the part is current, and not the page the link leads to. */
    isPage: boolean;
    className?: string;
}) {
    const list = useRef<HTMLUListElement>(null);
    useEffect(() => {
        const all = list.current;
        const current = all?.querySelector<HTMLElement>("[aria-current]");
        if (all && current) all.scrollLeft = current.offsetLeft - (all.clientWidth - current.offsetWidth) / 2;
    }, [current]);

    return (
        <nav aria-label={label} className={`iv-nav-pages ${className}`}>
            <ul ref={list}>
                {pages.map(({ href, name }) => (
                    <li key={href}><Link href={href} aria-current={current !== href ? undefined : isPage ? "page" : "true"}>{name}</Link></li>
                ))}
            </ul>
        </nav>
    );
}
