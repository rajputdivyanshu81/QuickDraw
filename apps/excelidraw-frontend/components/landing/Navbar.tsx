"use client";

import { useState } from "react";
import Link from "next/link";
import { SignedIn, SignedOut, UserButton } from "@clerk/nextjs";
import { Menu, X } from "lucide-react";
import { DOCS_URL } from "@/config/links";
import { useCreateRoom } from "@/hooks/useCreateRoom";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LogoMark } from "./Logo";

/** `grade` is the colour of the section behind the bar. */
export default function Navbar({ grade = "theme" }: { grade?: string }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const { createRoom, isCreating, error } = useCreateRoom();
    const closeMenu = () => setMenuOpen(false);

    return (
        <header className="qd-nav" data-grade={grade}>
            <Link href="/" className="qd-logo">
                <LogoMark />
                <span className="flex flex-col leading-tight">
                    <span>Hackerrank</span>
                    <span className="text-[11px] font-normal opacity-75">QuickDraw -&gt; Open Source Hackerrank</span>
                </span>
            </Link>

            <nav id="site-menu" className={menuOpen ? "is-open" : ""} aria-label="Main">
                <a href="#whiteboard" onClick={closeMenu}>Whiteboard</a>
                <a href="#interviews" onClick={closeMenu}>Interviews</a>
                <a href="#practice" onClick={closeMenu}>HLD and LLD</a>
                <a href={DOCS_URL} onClick={closeMenu}>Docs</a>
                <SignedOut>
                    <Link href="/signin" onClick={closeMenu}>Log in</Link>
                </SignedOut>
                <SignedIn>
                    <Link href="/problems" onClick={closeMenu}>Practice</Link>
                    <Link href="/boards" onClick={closeMenu}>My boards</Link>
                    <Link href="/interviews" onClick={closeMenu}>My interviews</Link>
                    <Link href="/settings" onClick={closeMenu}>Settings</Link>
                </SignedIn>
            </nav>

            <div className="qd-nav-actions">
                <ThemeToggle />
                <SignedOut>
                    <Link href="/signup" className="qd-btn qd-btn-small">Sign up</Link>
                </SignedOut>
                <SignedIn>
                    <button type="button" className="qd-btn qd-btn-small" disabled={isCreating} onClick={() => createRoom()}>
                        {isCreating ? "Creating…" : "New room"}
                    </button>
                    <UserButton />
                </SignedIn>
                <button
                    type="button"
                    className="qd-icon-btn qd-menu-btn"
                    aria-label={menuOpen ? "Close menu" : "Open menu"}
                    aria-expanded={menuOpen}
                    aria-controls="site-menu"
                    onClick={() => setMenuOpen(!menuOpen)}
                >
                    {menuOpen ? <X size={22} /> : <Menu size={22} />}
                </button>
            </div>

            {error && <p role="alert" className="qd-error qd-nav-error">{error}</p>}
        </header>
    );
}
