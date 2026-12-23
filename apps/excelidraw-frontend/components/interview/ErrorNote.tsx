"use client";

import Link from "next/link";
import { InterviewApiError, errorMessage } from "@/lib/interviews-api";

/** Says what went wrong, with a way forward. */
export function ErrorNote({ error, onRetry, returnTo }: {
    error: unknown;
    onRetry?: () => void;
    /** Where to come back to after logging in. */
    returnTo?: string;
}) {
    const needsLogin = error instanceof InterviewApiError && error.session;
    const canRetry = onRetry && (!(error instanceof InterviewApiError) || error.retryable);
    return (
        <div role="alert" className="iv-alert">
            <p>{errorMessage(error)}</p>
            {(needsLogin || canRetry) && (
                <div className="iv-row">
                    {canRetry && <button type="button" className="iv-link" onClick={onRetry}>Try again</button>}
                    {needsLogin && returnTo && (
                        <Link className="iv-link" href={`/signin?redirect_url=${encodeURIComponent(returnTo)}`}>Log in</Link>
                    )}
                </div>
            )}
        </div>
    );
}
