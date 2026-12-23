import type { Metadata } from "next";
import "../../landing.css";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";

export const metadata: Metadata = { title: "Interviews | QuickDraw" };

export default function InterviewsLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="qd iv">
            <InterviewsHeader />
            <main className="iv-page">{children}</main>
        </div>
    );
}
