import type { ReactNode } from "react";
import { DSA_PROBLEMS } from "@/config/dsa-problems";

/** Looks like BriefPanel, for problems with other parts. */
export function Sheet({ title, difficulty, description, heading: Heading = "h2", children }: {
    title: string;
    difficulty: string;
    description: string;
    /** h1 where the problem is the page. */
    heading?: "h1" | "h2";
    children: ReactNode;
}) {
    return (
        <article data-paper-text className="h-full space-y-6 overflow-y-auto px-6 pb-20 pt-5 leading-relaxed">
            <header>
                <Heading className="text-[26px] font-bold leading-tight tracking-[-.02em] [font-stretch:116%]">{title}</Heading>
                <p className="mt-1.5 text-sm font-semibold text-marigold">{difficulty}</p>
                <p className="mt-3 whitespace-pre-wrap">{description}</p>
            </header>
            {children}
        </article>
    );
}

export function List({ title, items }: { title: string; items: string[] }) {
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

/** A DSA problem. The topic is not here, because it often gives the technique away. */
export function DsaSheet({ problemId, heading, children }: { problemId: string; heading?: "h1"; children: ReactNode }) {
    const problem = DSA_PROBLEMS.find((p) => p.id === problemId);
    return problem && (
        <Sheet {...problem} heading={heading}>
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
            <p className="text-muted">{children}</p>
        </Sheet>
    );
}
