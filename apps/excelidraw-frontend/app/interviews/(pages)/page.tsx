import { InterviewList } from "@/components/interview/InterviewList";
import { NewInterviewForm } from "@/components/interview/NewInterviewForm";

export const dynamic = "force-dynamic";

export default function InterviewsPage() {
    return (
        <>
            <h1>Interviews</h1>
            <div className="iv-columns iv-columns-even">
                <NewInterviewForm />
                <InterviewList />
            </div>
        </>
    );
}
