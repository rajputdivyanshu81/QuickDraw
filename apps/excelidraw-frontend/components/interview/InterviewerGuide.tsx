import type { Guide } from "@/lib/interviews-api";

/** Answer notes for the interviewer. Follow-ups and the rubric are shown where they are used. */
export function InterviewerGuide({ guide }: { guide: Guide }) {
    return (
        <details className="iv-panel-section iv-guide">
            <summary>Interviewer guide</summary>
            <p className="iv-hint">The candidate can't see this. Close it before you share your screen.</p>
            <p>{guide.alternativeDesigns}</p>
            <h4>If they ask</h4>
            <dl>{guide.clarifications.map((c, i) => <div key={i}><dt>{c.question}</dt><dd>{c.answer}</dd></div>)}</dl>
            <h4>Classes</h4>
            <dl>{guide.entities.map((e, i) => <div key={i}><dt>{e.name}</dt><dd>{e.responsibility}</dd></div>)}</dl>
            <h4>Relationships</h4>
            <dl>{guide.relationships.map((r, i) => <div key={i}><dt>{r.from} to {r.to}, {r.kind}</dt><dd>{r.note}</dd></div>)}</dl>
            <h4>Useful patterns</h4>
            <dl>{guide.patterns.map((p, i) => <div key={i}><dt>{p.name}</dt><dd>{p.why}</dd></div>)}</dl>
            <h4>Common mistakes</h4>
            <ul>{guide.commonMistakes.map((mistake, i) => <li key={i}>{mistake}</li>)}</ul>
        </details>
    );
}
