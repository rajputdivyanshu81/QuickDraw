import type { Metadata } from "next";
import "../../landing.css";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";
import { WakingNote } from "@/components/WakingNote";

export const metadata: Metadata = { title: "Interviews | QuickDraw" };

export default function InterviewsLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="qd iv">
            <InterviewsHeader />
            <main className="iv-page"><WakingNote />{children}</main>
        </div>
    );
}
