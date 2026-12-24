"use client";

import type { ReactNode } from "react";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { LLD_PROBLEMS } from "@/config/lld-problems";
import { SYSTEM_DESIGN_PROBLEMS } from "@/config/problems";
import type { DsaStatus } from "@/lib/dsa-progress";
import { PROBLEMS_OF, type Round } from "@/lib/room-screen";
import { BriefPanel } from "./interview/BriefPanel";
import { ProblemOptions } from "./ProblemOptions";

/** Looks like BriefPanel, for problems with other parts. */
function Sheet({ title, difficulty, description, children }: { title: string; difficulty: string; description: string; children: ReactNode }) {
    return (
        <article data-paper-text className="h-full space-y-6 overflow-y-auto px-6 pb-20 pt-5 leading-relaxed">
            <header>
                <h2 className="text-[26px] font-bold leading-tight tracking-[-.02em] [font-stretch:116%]">{title}</h2>
                <p className="mt-1.5 text-sm font-semibold text-marigold">{difficulty}</p>
                <p className="mt-3 whitespace-pre-wrap">{description}</p>
            </header>
            {children}
        </article>
    );
}

function List({ title, items }: { title: string; items: string[] }) {
    return (
        <section>
            <h3 className="mb-2 font-bold">{title}</h3>
            <ul className="list-[square] space-y-1.5 pl-5 marker:text-muted">{items.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
    );
}

function Value({ name, children }: { name: string; children: string }) {
    return (
        <>
            <dt className="text-muted">{name}</dt>
            <dd className="min-w-0 font-mono text-[.9em] [overflow-wrap:anywhere]">{children}</dd>
        </>
    );
}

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
    const problem = DSA_PROBLEMS.find((p) => p.id === problemId);
    return problem && (
        <Sheet {...problem}>
            {problem.examples.map((example, i) => (
                <section key={example.input}>
                    <h3 className="mb-2 font-bold">Example {i + 1}</h3>
                    <div className="border border-rule bg-raised px-4 py-3">
                        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1.5">
                            <Value name="Input">{example.input}</Value>
                            <Value name="Output">{example.output}</Value>
                        </dl>
                        <p className="mt-2.5">{example.explanation}</p>
                    </div>
                </section>
            ))}
            <List title="Constraints" items={problem.constraints} />
            <p className="text-muted">Write your answer in Code. You only fill in what is asked for: the rest of the program is ours. Run tries your code with these examples or your own test cases, and Submit checks it with all tests.</p>
        </Sheet>
    );
}

/** A problem this person picks for themselves. It is not saved, only kept in the address. */
export function ProblemPanel({ round, problemId, onProblem, onNotes, canShare, markOf }: {
    round: Round;
    /** null for a problem of their own. */
    problemId: string | null;
    onProblem: (problemId: string | null) => void;
    /** Whether the address, which holds the choice, is what others get from Share. */
    canShare: boolean;
    /** Opens the notes. */
    onNotes: () => void;
    /** What this person solved, for the marks in the menu. */
    markOf?: (problemId: string) => DsaStatus;
}) {
    return (
        <div className="flex h-full flex-col">
            <div className="shrink-0 border-b border-rule px-4 py-2.5">
                <select aria-label="Problem" value={problemId ?? ""} onChange={(e) => onProblem(e.target.value || null)} className="rm-field w-full">
                    <option value="">Our own problem</option>
                    <ProblemOptions problems={PROBLEMS_OF[round]} markOf={markOf} />
                </select>
                <p className="mt-1.5 text-[13px] text-muted">Only you see this choice.{canShare && " To show others the same problem, send them the link from Share."}</p>
            </div>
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
