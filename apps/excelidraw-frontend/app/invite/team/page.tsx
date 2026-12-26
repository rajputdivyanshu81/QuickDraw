import type { Metadata } from "next";
import "../../landing.css";
import { AcceptTeamInvite } from "@/components/team/AcceptTeamInvite";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";
import { WakingNote } from "@/components/WakingNote";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join a team | QuickDraw", robots: { index: false } };

export default function TeamInvitePage() {
    return (
        <div className="qd iv">
            <InterviewsHeader />
            <main className="iv-page iv-page-narrow"><WakingNote /><AcceptTeamInvite /></main>
        </div>
    );
}
