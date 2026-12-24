import type { LldProblem } from "@/config/lld-problems";

interface BriefPanelProps {
    problem: Omit<LldProblem, "id"> | undefined;
    /** Text of the follow-ups revealed so far. */
    followUps: string[];
}

function List({ title, items }: { title: string; items: string[] }) {
    return (
        <section>
            <h3 className="mb-2 font-bold">{title}</h3>
            <ul className="list-[square] space-y-1.5 pl-5 marker:text-muted">{items.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
    );
}

/** The problem as the candidate sees it. */
export function BriefPanel({ problem, followUps }: BriefPanelProps) {
    if (!problem) return <p className="p-6 text-muted">This room has no problem brief.</p>;
    return (
        <article data-paper-text className="h-full space-y-6 overflow-y-auto px-6 pb-20 pt-5 leading-relaxed">
            <header>
                <h2 className="text-[26px] font-bold leading-tight tracking-[-.02em] [font-stretch:116%]">{problem.title}</h2>
                <p className="mt-1.5 text-sm font-semibold text-marigold">{problem.difficulty}</p>
                <p className="mt-3 whitespace-pre-wrap">{problem.description}</p>
            </header>
            <List title="Requirements" items={problem.requirements} />
            {problem.constraints.length > 0 && <List title="Constraints" items={problem.constraints} />}
            <p className="text-muted">Some details are left out on purpose. Ask about them, or write down what you assume.</p>
            {/* Announced when one appears */}
            <section aria-live="polite" aria-label="Follow-up requirements">
                {followUps.length > 0 && (
                    <>
                        <h3 className="mb-2 font-bold">New requirements</h3>
                        <ol className="space-y-2">
                            {followUps.map((text) => (
                                <li key={text} className="border border-marigold bg-raised px-4 py-3">{text}</li>
                            ))}
                        </ol>
                    </>
                )}
            </section>
        </article>
    );
}
