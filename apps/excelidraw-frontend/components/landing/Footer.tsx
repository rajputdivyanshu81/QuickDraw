"use client";

import Link from "next/link";
import { DOCS_URL, GITHUB_URL, STATUS_URL, X_URL } from "@/config/links";
import { useCreateRoom } from "@/hooks/useCreateRoom";
import { Logo } from "./Logo";

export default function Footer() {
    const { createRoom, isCreating, error } = useCreateRoom();
    const external = { target: "_blank", rel: "noopener noreferrer" };

    return (
        <footer>
            <div className="qd-closing" data-grade="red">
                <h2>The board is empty. Your move.</h2>
                <div>
                    <button type="button" className="qd-btn" disabled={isCreating} onClick={() => createRoom()}>
                        {isCreating ? "Creating…" : "Create a room"}
                    </button>
                    <Link href="/interviews/schedule">Schedule a call</Link>
                </div>
                {error && <p role="alert">{error}</p>}
            </div>
            <div className="qd-footer">
                <Link href="/" className="qd-logo"><Logo /></Link>
                <nav aria-label="Footer">
                    <a href={GITHUB_URL} {...external}>Open source on GitHub</a>
                    <a href={DOCS_URL}>Docs</a>
                    {STATUS_URL && <a href={STATUS_URL}>Status</a>}
                    <a href={X_URL} {...external}>X</a>
                </nav>
                <small>© 2027 QuickDraw</small>
            </div>
        </footer>
    );
}
