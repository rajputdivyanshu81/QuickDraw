import type { Metadata } from "next";
import "../landing.css";
import { AcceptInvite } from "@/components/interview/AcceptInvite";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";
import { WakingNote } from "@/components/WakingNote";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join an interview | QuickDraw", robots: { index: false } };

export default function InvitePage() {
    return (
        <div className="qd iv">
            <InterviewsHeader />
            <main className="iv-page iv-page-narrow"><WakingNote /><AcceptInvite /></main>
        </div>
    );
}
