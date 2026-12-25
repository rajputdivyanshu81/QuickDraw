"use client";

import { LLD_PROBLEMS } from "@/config/lld-problems";
import { SYSTEM_DESIGN_PROBLEMS } from "@/config/problems";
import type { DsaStatus } from "@/lib/dsa-progress";
import { PROBLEMS_OF, type Round } from "@/lib/room-screen";
import { BriefPanel } from "./interview/BriefPanel";
import { ProblemOptions } from "./ProblemOptions";
import { DsaSheet, List, Sheet } from "./ProblemSheet";

function Problem({ round, problemId }: { round: Round; problemId: string }) {
    if (round === "lld") return <BriefPanel problem={LLD_PROBLEMS.find((p) => p.id === problemId)} followUps={[]} />;
    if (round === "hld") {
        const problem = SYSTEM_DESIGN_PROBLEMS.find((p) => p.id === problemId);
        return problem && (
            <Sheet {...problem}>
                <List title="Functional requirements" items={problem.functionalRequirements} />
                <List title="Non-functional requirements" items={problem.nonFunctionalRequirements} />
                <List title="Assumed scale" items={problem.scaleEstimations} />
            </Sheet>
        );
    }
    return (
        <DsaSheet problemId={problemId}>
            Write your answer in Code. You only fill in what is asked for: the rest of the program is ours. Run tries your code with these examples or your own test cases, and Submit checks it with all tests.
        </DsaSheet>
    );
}

/** A problem beside the board. People pick their own, except in an interview, where the interviewer picks it. */
export function ProblemPanel({ round, problemId, onProblem, onNotes, canShare, markOf, note, error, fixed }: {
    round: Round;
    /** null for a problem of their own. */
    problemId: string | null;
    onProblem: (problemId: string | null) => void;
    /** Whether the address, which holds the choice, is what others get from Share. */
    canShare: boolean;
    /** Opens the notes. */
    onNotes: () => void;
    /** Instead of saying that only they see it. */
    note?: string;
    error?: string | null;
    /** For a candidate, who gets this problem and no list. */
    fixed?: boolean;
    /** What this person solved, for the marks in the menu. */
    markOf?: (problemId: string) => DsaStatus;
}) {
    return (
        <div className="flex h-full flex-col">
            {!fixed && <div className="shrink-0 border-b border-rule px-4 py-2.5">
                <select aria-label="Problem" value={problemId ?? ""} onChange={(e) => onProblem(e.target.value || null)} className="rm-field w-full">
                    <option value="">Our own problem</option>
                    <ProblemOptions problems={PROBLEMS_OF[round]} markOf={markOf} />
                </select>
                <p className="mt-1.5 text-[13px] text-muted">{note ?? <>Only you see this choice.{canShare && " To show others the same problem, send them the link from Share."}</>}</p>
                {error && <p role="alert" className="mt-1.5 text-[13px] text-warn">{error}</p>}
            </div>}
            <div className="min-h-0 flex-1">
                {problemId ? <Problem key={problemId} round={round} problemId={problemId} /> : (
                    <div data-paper-text className="h-full space-y-4 overflow-y-auto px-6 pb-20 pt-5 leading-relaxed">
                        <p>Choose a problem above, or bring your own and write it in Notes. Everyone in the room can read and change the notes.</p>
                        {round === "dsa" && <p className="text-muted">Write your answer in Code, then use Run with your own input to try it.</p>}
                        <button type="button" onClick={onNotes} className="rm-btn">Open Notes</button>
                    </div>
                )}
            </div>
        </div>
    );
}
