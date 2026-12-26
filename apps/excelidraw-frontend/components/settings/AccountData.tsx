"use client";

import { useState } from "react";
import { ErrorNote } from "@/components/interview/ErrorNote";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { collectData, saveFile } from "@/lib/account";

export function AccountData() {
    const api = useInterviewsApi();
    /** How many things are loaded. null: not working on it. */
    const [loaded, setLoaded] = useState<number | null>(null);
    const [status, setStatus] = useState("");
    const [error, setError] = useState<unknown>(null);

    const download = async () => {
        setError(null);
        setStatus("");
        setLoaded(0);
        try {
            const file = await collectData(api.accountData, setLoaded);
            saveFile(file, `quickdraw-data-${new Date().toISOString().slice(0, 10)}.html`);
            setStatus("Your file is ready. Open it from your downloads, in any browser.");
        } catch (e) {
            setError(e);
        } finally {
            setLoaded(null);
        }
    };

    return (
        <section className="iv-section" aria-labelledby="your-data-title">
            <h2 id="your-data-title">Your data</h2>
            <p className="iv-lead">
                One page that you can read, search and print, also without the internet. It has your boards as pictures, and your code, practice, submissions,
                interviews, questions and messages. Call recordings are not in it. Download those on the Recordings page.
            </p>
            <div className="iv-row iv-again">
                <button type="button" className="qd-btn qd-btn-quiet" disabled={loaded !== null} onClick={download}>
                    {loaded === null ? "Download my data" : "Collecting your data…"}
                </button>
            </div>
            <p role="status" className="iv-status">{loaded ? `${loaded} items so far` : status}</p>
            {error !== null && <ErrorNote error={error} onRetry={download} returnTo="/settings" />}
        </section>
    );
}
