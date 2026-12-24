import Link from "next/link";
import "../landing.css";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";

export default function ComingSoonPage() {
    return (
        <div className="qd flex flex-col">
            <InterviewsHeader />
            <main className="flex flex-1 flex-col items-start justify-center gap-6 px-[var(--gutter)] pb-24 pt-10">
                <h1 className="text-[clamp(38px,7vw,96px)]">Not built yet</h1>
                <p className="max-w-[46ch] text-xl text-muted">We are still working on this page. Everything else on QuickDraw is ready to use.</p>
                <Link href="/" className="qd-btn">Back to the home page</Link>
            </main>
        </div>
    );
}
