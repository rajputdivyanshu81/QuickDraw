"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { drawPicture, loadShapes } from "@/draw";
import { Pictures } from "@/draw/pictures";
import type { Shape } from "@/draw/shapes";
import { useLoad } from "@/hooks/useInterviews";
import { readSavedCode } from "@/lib/code-files";
import type { Report } from "@/lib/interviews-api";
import { loadPicture } from "@/lib/pictures";
import { sanitizeNotes } from "@/lib/sanitize-notes";
import { ErrorNote } from "./ErrorNote";

/** What was drawn and written, for reading later or saving as a PDF. */
export function WorkReport({ roomId, report: { interview, code, document: notesHtml } }: { roomId: string; report: Report }) {
    const files = useMemo(() => {
        try {
            return readSavedCode(code);
        } catch {
            return null;
        }
    }, [code]);
    // Written by the candidate, so it is cleaned before it goes on the page
    const notes = useMemo(() => sanitizeNotes(notesHtml), [notesHtml]);
    const hasNotes = useMemo(() => !!new DOMParser().parseFromString(notes, "text/html").body.textContent?.trim(), [notes]);

    return (
        <section aria-labelledby="iv-work-title" className="iv-work">
            <h2 id="iv-work-title">The work</h2>
            <h3>Diagram</h3>
            <Diagram roomId={roomId} />
            {interview.track === "LLD" && (
                <>
                    <h3>Code</h3>
                    {files === null
                        ? <p className="iv-empty">The code could not be read here. Open the room to see it.</p>
                        : files.length === 0
                            ? <p className="iv-empty">No code was written.</p>
                            : files.map((file) => (
                                <figure key={file.name}>
                                    <figcaption>{file.name}</figcaption>
                                    <pre tabIndex={0} aria-label={file.name}>{file.text}</pre>
                                </figure>
                            ))}
                </>
            )}
            <h3>Notes in the room</h3>
            {hasNotes
                ? <div className="notes iv-room-notes" dangerouslySetInnerHTML={{ __html: notes }} />
                : <p className="iv-empty">No notes were written.</p>}
        </section>
    );
}

function Diagram({ roomId }: { roomId: string }) {
    const { getToken } = useAuth();
    const latest = useRef(getToken);
    latest.current = getToken;
    const canvas = useRef<HTMLCanvasElement>(null);
    const [isEmpty, setIsEmpty] = useState(false);

    const load = useCallback(async () => {
        const shapes: Shape[] = [];
        const complete = await loadShapes(roomId, async () => (await latest.current()) ?? "", (page) => {
            shapes.push(...page);
            return true;
        });
        // A failed load must not look like an empty board
        if (!complete) throw new Error("The board did not load");
        return shapes;
    }, [roomId]);
    const { data: shapes, error, reload } = useLoad(load);

    useEffect(() => {
        const sheet = canvas.current;
        if (!shapes || !sheet) return;
        // Drawn again with each picture that arrives
        const draw = () => setIsEmpty(!drawPicture(sheet, shapes, pictures));
        const pictures = new Pictures((picture) => loadPicture(roomId, picture, () => latest.current()), draw);
        draw();
        return () => pictures.stop();
    }, [shapes, roomId]);

    if (error !== null) return <ErrorNote error={error} onRetry={reload} />;
    return (
        <>
            {!shapes && <p role="status" className="iv-empty">Loading the board…</p>}
            {isEmpty && <p className="iv-empty">Nothing was drawn.</p>}
            <canvas ref={canvas} role="img" aria-label="The diagram from the board" hidden={!shapes || isEmpty} />
        </>
    );
}
