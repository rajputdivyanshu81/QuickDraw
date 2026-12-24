import "../landing.css";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";

export default function BoardsLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="qd iv">
            <InterviewsHeader />
            <main className="iv-page">{children}</main>
        </div>
    );
}
