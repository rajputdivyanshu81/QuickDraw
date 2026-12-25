import "../../landing.css";
import { InterviewsHeader } from "@/components/interview/InterviewsHeader";
import { WakingNote } from "@/components/WakingNote";

export default function ProblemsLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="qd iv">
            <InterviewsHeader />
            <main className="iv-page"><WakingNote />{children}</main>
        </div>
    );
}
