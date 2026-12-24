import Link from "next/link";
import { APP_URL, GITHUB_URL, X_URL } from "@/lib/links";
import { Logo } from "./Logo";

/** With the red band of the main site on the home page, and without it under an article. */
export function Footer({ closing = false }: { closing?: boolean }) {
    const external = { target: "_blank", rel: "noopener noreferrer" };
    return (
        <footer>
            {closing && (
                <div className="qd-closing" data-grade="red">
                    <h2>The board is empty. Your move.</h2>
                    <div>
                        <a href={APP_URL} className="qd-btn">Create a room</a>
                        <a href={`${APP_URL}/interviews/schedule`}>Schedule a call</a>
                    </div>
                </div>
            )}
            <div className="qd-footer">
                <Link href="/" className="qd-logo"><Logo /></Link>
                <nav aria-label="Footer">
                    <a href={APP_URL}>QuickDraw</a>
                    <a href={GITHUB_URL} {...external}>Open source on GitHub</a>
                    <a href={X_URL} {...external}>X</a>
                </nav>
                <small>© 2026 QuickDraw</small>
            </div>
        </footer>
    );
}
