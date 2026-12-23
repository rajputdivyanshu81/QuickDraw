"use client";

import Link from "next/link";
import { SignedIn, UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/landing/Logo";
import "./interview.css";

export function InterviewsHeader() {
    return (
        <header className="qd-nav">
            <Link href="/" className="qd-logo"><Logo /></Link>
            <div className="qd-nav-actions">
                <SignedIn>
                    <Link href="/interviews" className="iv-nav-link">Interviews</Link>
                    <UserButton />
                </SignedIn>
            </div>
        </header>
    );
}
