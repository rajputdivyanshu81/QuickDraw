"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, X } from "lucide-react";
import { APP_URL, docsPath, GITHUB_URL } from "@/lib/links";
import type { MenuGroup } from "@/lib/nav";
import { Logo } from "./Logo";
import { Pages } from "./Pages";
import { useSearch } from "./Search";
import { ThemeToggle } from "./ThemeToggle";

const PARTS = [
    { name: "Guides", slug: "getting-started" },
    { name: "Interviews", slug: "interviews" },
    { name: "Developers", slug: "local-setup" },
];

/** `grade` is the colour of the section behind the bar. */
export function Navbar({ grade, menu }: { grade?: string; menu: MenuGroup[] }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const openSearch = useSearch();
    const path = usePathname();
    const closeMenu = () => setMenuOpen(false);

    useEffect(() => {
        if (!menuOpen) return;
        const close = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
        // The page behind it must not scroll
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", close);
        return () => {
            document.body.style.overflow = "";
            window.removeEventListener("keydown", close);
        };
    }, [menuOpen]);

    /** The groups of the menu belong to three parts. */
    const group = menu.find(({ pages }) => pages.some(({ href }) => href === path))?.title;
    const current = !group ? null : group === "Developers" || group === "Interviews" ? group : "Guides";

    return (
        <>
            <header className="qd-nav" data-grade={menuOpen ? undefined : grade}>
                <Link href="/" className="qd-logo" onClick={closeMenu}><Logo /></Link>

                <nav aria-label="Main">
                    {PARTS.map(({ name, slug }) => (
                        <Link key={slug} href={docsPath(slug)} aria-current={name === current ? "true" : undefined}>{name}</Link>
                    ))}
                    <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
                </nav>

                <div className="qd-nav-actions">
                    <button type="button" className="qd-search-btn" aria-label="Search the docs" aria-keyshortcuts="Control+K Meta+K" onClick={() => openSearch()}>
                        <Search size={18} aria-hidden="true" /><span>Search</span><kbd>Ctrl K</kbd>
                    </button>
                    <ThemeToggle />
                    <a href={APP_URL} className="qd-btn qd-btn-small qd-open">Open QuickDraw</a>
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
            </header>
            {menuOpen && (
                <div id="site-menu" className="qd-menu">
                    <a href={APP_URL} className="qd-btn">Open QuickDraw</a>
                    <Pages menu={menu} onOpen={closeMenu} />
                </div>
            )}
        </>
    );
}
