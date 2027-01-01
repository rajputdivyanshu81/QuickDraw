import { formatDate } from "@/lib/interview-labels";
import type { Interview } from "@/lib/interviews-api";

/** What a candidate sees until the interviewer starts. The server keeps the problem back until then. */
export function WaitingPanel({ interview }: { interview?: Pick<Interview, "title" | "startsAt" | "roundMinutes" | "cancelledAt" | "aiEnabled"> }) {
    const { title, startsAt, roundMinutes, cancelledAt, aiEnabled } = interview ?? {};
    const plan = [startsAt && `Planned for ${formatDate(startsAt)}`, roundMinutes && `${roundMinutes} minutes`].filter(Boolean).join(", ");
    return (
        <div role="status" className="flex h-full flex-col justify-center gap-4 overflow-y-auto p-8 text-lg md:px-12">
            {title && <p className="font-semibold text-marigold [overflow-wrap:anywhere]">{title}</p>}
            <h2 className="text-[32px] font-bold leading-tight tracking-[-.02em] [font-stretch:116%]">{cancelledAt ? "This interview was cancelled" : "Your interviewer will start soon"}</h2>
            {cancelledAt
                ? <p>Ask your interviewer if you have questions.</p>
                : (
                    <>
                        {startsAt && <p>{plan}.</p>}
                        <p>The problem, notes and code open here when the interview starts. Keep this tab open.</p>
                        {aiEnabled && <p>An AI interviewer will take part. It asks you questions by voice, and gets your board, notes and code. You join it with one click.</p>}
                        <p className="text-muted">You can try the board while you wait. Anything you draw stays, so erase it when you are done.</p>
                    </>
                )}
        </div>
    );
}
