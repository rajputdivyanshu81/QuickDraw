"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignedIn, UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/landing/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./interview.css";

const PAGES = [
    { href: "/boards", name: "My boards" },
    { href: "/problems", name: "DSA problems" },
    { href: "/interviews", name: "Interviews" },
    { href: "/interviews/schedule", name: "Schedule" },
    { href: "/interviews/practice", name: "Practice" },
    { href: "/interviews/questions", name: "My questions" },
    { href: "/interviews/recordings", name: "Recordings" },
    { href: "/settings", name: "AI settings" },
];

export function InterviewsHeader() {
    return (
        <header className="qd-nav iv-nav">
            <Link href="/" className="qd-logo"><Logo /></Link>
            <SignedIn><Pages /></SignedIn>
            <div className="qd-nav-actions">
                <ThemeToggle />
                <SignedIn><UserButton /></SignedIn>
            </div>
        </header>
    );
}

/** One line. On a phone it has its own row under the logo and scrolls, with the current page in view. */
function Pages() {
    const path = usePathname();
    const list = useRef<HTMLUListElement>(null);
    useEffect(() => {
        const all = list.current;
        const current = all?.querySelector<HTMLElement>("[aria-current]");
        if (all && current) all.scrollLeft = current.offsetLeft - (all.clientWidth - current.offsetWidth) / 2;
    }, [path]);

    return (
        <nav aria-label="Main" className="iv-nav-pages">
            <ul ref={list}>
                {PAGES.map(({ href, name }) => (
                    <li key={href}><Link href={href} aria-current={path === href ? "page" : undefined}>{name}</Link></li>
                ))}
            </ul>
        </nav>
    );
}
