import type { LldProblem } from "@/config/lld-problems";

interface BriefPanelProps {
    problem: Omit<LldProblem, "id"> | undefined;
    /** Text of the follow-ups revealed so far. */
    followUps: string[];
}

function List({ title, items }: { title: string; items: string[] }) {
    return (
        <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-100">{title}</h3>
            <ul className="list-disc space-y-1.5 pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
    );
}

/** The problem as the candidate sees it. */
export function BriefPanel({ problem, followUps }: BriefPanelProps) {
    if (!problem) return <p className="p-6 text-sm text-gray-400">This room has no problem brief.</p>;
    return (
        <article data-paper data-paper-text className="h-full overflow-y-auto space-y-6 p-6 pb-20 text-sm leading-relaxed text-gray-300">
            <header>
                <h2 className="text-xl font-bold text-white">{problem.title}</h2>
                <p className="mt-1 text-xs text-gray-400">{problem.difficulty}</p>
                <p className="mt-3 whitespace-pre-wrap">{problem.description}</p>
            </header>
            <List title="Requirements" items={problem.requirements} />
            {problem.constraints.length > 0 && <List title="Constraints" items={problem.constraints} />}
            <p className="text-gray-400">Some details are left out on purpose. Ask about them, or write down what you assume.</p>
            {/* Announced when one appears */}
            <section aria-live="polite" aria-label="Follow-up requirements">
                {followUps.length > 0 && (
                    <>
                        <h3 className="mb-2 text-sm font-semibold text-gray-100">New requirements</h3>
                        <ol className="space-y-2">
                            {followUps.map((text) => (
                                <li key={text} data-highlight className="rounded-lg border border-indigo-500/40 bg-indigo-950/40 p-3 text-gray-200">{text}</li>
                            ))}
                        </ol>
                    </>
                )}
            </section>
        </article>
    );
}
