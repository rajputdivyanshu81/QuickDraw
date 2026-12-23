import type { Metadata } from "next";
import "../landing.css";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";

export const metadata: Metadata = { title: "AI settings | QuickDraw" };

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="qd iv">
            <InterviewsHeader />
            <main className="iv-page iv-page-narrow">{children}</main>
        </div>
    );
}
