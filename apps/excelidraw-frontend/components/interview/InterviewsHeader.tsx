"use client";

import Link from "next/link";
import { SignedIn, UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/landing/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./interview.css";

export function InterviewsHeader() {
    return (
        <header className="qd-nav">
            <Link href="/" className="qd-logo"><Logo /></Link>
            <div className="qd-nav-actions">
                <ThemeToggle />
                <SignedIn>
                    <Link href="/interviews" className="iv-nav-link">Interviews</Link>
                    <Link href="/interviews/questions" className="iv-nav-link" aria-label="My questions"><span className="iv-nav-more">My </span>questions</Link>
                    <Link href="/settings" className="iv-nav-link" aria-label="AI settings">AI<span className="iv-nav-more"> settings</span></Link>
                    <UserButton />
                </SignedIn>
            </div>
        </header>
    );
}
