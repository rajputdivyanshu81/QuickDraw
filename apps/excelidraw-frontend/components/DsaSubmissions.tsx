"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CODE_LANGUAGE_INFO } from "@repo/common/code";
import { MAX_SUBMISSIONS, type DsaSubmission } from "@repo/common/dsa";
import { useInterviewsApi, useLoad } from "@/hooks/useInterviews";
import { formatDate } from "@/lib/interview-labels";
import { InterviewApiError } from "@/lib/interviews-api";

interface Props {
    problemId: string;
    /** Loads the list again when it changes: `saves` from useDsaProgress. */
    version?: number;
    /** Puts the code into the editor, after the question. Gives back what went wrong, or null. Leave out where nobody can edit. */
    onUse?: (submission: Pick<DsaSubmission, "language"> & { code: string }) => Promise<string | null>;
}

const said = (s: DsaSubmission) => s.accepted ? "Accepted" : s.total === 0 ? "Did not run" : "Not accepted";
const reason = (e: unknown) => (e instanceof InterviewApiError ? e.message : "Something went wrong. Try again.");

/** What this person handed in for a problem. */
export function DsaSubmissions(props: Props) {
    // Another problem must not show the answers of the last one while it loads
    return <List key={props.problemId} {...props} />;
}

function List({ problemId, version = 0, onUse }: Props) {
    const api = useInterviewsApi();
    const { data, error, reload } = useLoad(useCallback(() => api.dsaSubmissions(problemId), [api, problemId]));
    const [open, setOpen] = useState<string | null>(null);
    const loaded = useRef(version);
    useEffect(() => {
        if (loaded.current === version) return;
        loaded.current = version;
        void reload();
    }, [version, reload]);

    if (error !== null && !data) {
        return (
            <div role="alert" className="space-y-2 p-4 text-sm">
                <p className="text-warn">{reason(error)}</p>
                <button type="button" onClick={() => void reload()} className="rm-btn">Try again</button>
            </div>
        );
    }
    if (!data) return <p role="status" className="p-4 text-sm text-muted">Loading your submissions…</p>;
    if (!data.submissions.length) return <p className="p-4 text-sm text-muted">Nothing submitted yet. Every answer you check with Submit is kept here.</p>;
    return (
        <div className="p-4 text-sm">
            <ul className="border-t border-rule">
                {data.submissions.map((s) => (
                    <li key={s.id} className="border-b border-rule">
                        <button type="button" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)} className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-1 py-2.5 text-left hover:bg-raised">
                            <span>
                                <strong className={s.accepted ? "" : "text-warn"}>{s.accepted && <span aria-hidden="true">✓ </span>}{said(s)}</strong>
                                {s.total > 0 && <span className="text-muted">, {s.passed} of {s.total} tests</span>}
                            </span>
                            <span className="text-muted">{CODE_LANGUAGE_INFO[s.language].label}, {formatDate(s.createdAt)}</span>
                        </button>
                        {open === s.id && <Answer problemId={problemId} id={s.id} onUse={onUse} />}
                    </li>
                ))}
            </ul>
            <p className="mt-3 text-[13px] text-muted">Only you see these. The newest {MAX_SUBMISSIONS} are kept, and always your last accepted one.</p>
        </div>
    );
}

function Answer({ problemId, id, onUse }: { problemId: string; id: string; onUse: Props["onUse"] }) {
    const api = useInterviewsApi();
    const { data, error, reload } = useLoad(useCallback(() => api.dsaSubmission(problemId, id), [api, problemId, id]));
    const [isAsking, setIsAsking] = useState(false);
    /** What happened when they used it. */
    const [outcome, setOutcome] = useState("");
    if (error !== null) {
        return (
            <p role="alert" className="flex flex-wrap items-center gap-3 px-1 pb-3 text-warn">
                {reason(error)} <button type="button" onClick={() => void reload()} className="rm-btn">Try again</button>
            </p>
        );
    }
    if (!data) return <p role="status" className="px-1 pb-3 text-muted">Loading the code…</p>;
    const { code, language } = data.submission;
    const replace = async () => {
        setIsAsking(false);
        setOutcome(await onUse!({ code, language }) ?? "It is in the editor now. Undo there brings your old code back.");
    };
    return (
        <div className="space-y-2.5 pb-3.5">
            <pre tabIndex={0} aria-label="Your code" className="max-h-80 overflow-auto border border-rule bg-raised px-3 py-2 font-mono text-[13px] leading-normal">{code}</pre>
            {onUse && !isAsking && (
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setIsAsking(true)} className="rm-btn">Use this code</button>
                    <span role="status" className="text-muted">{outcome}</span>
                </div>
            )}
            {onUse && isAsking && (
                <div role="group" aria-label="Use this code" className="space-y-2.5 border-l-4 border-marigold bg-raised px-3 py-2.5">
                    <p>This replaces your {CODE_LANGUAGE_INFO[language].label} code for this problem.</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" autoFocus onClick={() => setIsAsking(false)} className="rm-btn">Keep my code</button>
                        <button type="button" onClick={() => void replace()} className="rm-btn">Replace it</button>
                    </div>
                </div>
            )}
        </div>
    );
}
