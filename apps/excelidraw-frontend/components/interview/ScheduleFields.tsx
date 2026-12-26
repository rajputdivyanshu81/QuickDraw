"use client";

import { useId } from "react";
import { DEFAULT_ROUND_MINUTES } from "@repo/common/interview";
import type { Interview } from "@/lib/interviews-api";
import { NO_TIME, whenFrom, type ScheduleForm } from "@/lib/schedule";
import { WhenFields } from "./WhenFields";

export const EMPTY_FORM: ScheduleForm = { title: "", email: "", notes: "", when: NO_TIME, minutes: DEFAULT_ROUND_MINUTES };

export const formOf = ({ title, candidateEmail, candidateNotes, startsAt, roundMinutes }: Interview): ScheduleForm => ({
    title: title ?? "", email: candidateEmail ?? "", notes: candidateNotes ?? "", when: startsAt ? whenFrom(startsAt) : NO_TIME, minutes: roundMinutes,
});

/** What both booking and editing ask for. The question is chosen beside it. */
export function ScheduleFields({ form, onChange, original, hasCandidate = false }: {
    form: ScheduleForm;
    onChange: (change: Partial<ScheduleForm>) => void;
    original?: string | null;
    /** Chosen from a team, so the address is the one on their page */
    hasCandidate?: boolean;
}) {
    const id = useId();
    return (
        <>
            <div>
                <label className="iv-label" htmlFor={`${id}-title`}>Title</label>
                <input id={`${id}-title`} className="iv-input" required maxLength={120} placeholder="Backend engineer, first round" aria-describedby={`${id}-title-hint`} value={form.title} onChange={(e) => onChange({ title: e.target.value })} />
                <p id={`${id}-title-hint`} className="iv-hint">The candidate sees this, so do not name the problem.</p>
            </div>
            <WhenFields value={form.when} onChange={(when) => onChange({ when })} minutes={form.minutes} onMinutes={(minutes) => onChange({ minutes })} original={original} />
            {!hasCandidate && <div>
                <label className="iv-label" htmlFor={`${id}-email`}>Candidate email (optional)</label>
                <input id={`${id}-email`} className="iv-input" type="email" autoComplete="off" maxLength={254} aria-describedby={`${id}-email-hint`} value={form.email} onChange={(e) => onChange({ email: e.target.value })} />
                <p id={`${id}-email-hint`} className="iv-hint">The interview shows up under Interviews when they sign in with this email.{original === undefined && " Booking does not send anything. You send the invitation afterwards."}</p>
            </div>}
            <div>
                <label className="iv-label" htmlFor={`${id}-notes`}>Notes for the candidate (optional)</label>
                <textarea id={`${id}-notes`} className="iv-input" rows={4} maxLength={2000} placeholder="What to expect and what to prepare" value={form.notes} onChange={(e) => onChange({ notes: e.target.value })} />
            </div>
        </>
    );
}
