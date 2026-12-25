"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { MAX_BOARD_TITLE, type Board, type SharedBoard } from "@repo/common/board";
import { useCreateRoom } from "@/hooks/useCreateRoom";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { closeDeletedRoom } from "@/hooks/useRoomSocket";
import { formatDate } from "@/lib/interview-labels";
import { InterviewApiError } from "@/lib/interviews-api";
import { ErrorNote } from "./interview/ErrorNote";

const PAGE = "/boards";
const nameOf = (board: Pick<Board, "title">) => board.title ?? "Untitled board";

/** The boards this person made, last used first. */
export function Boards() {
    const api = useInterviewsApi();
    const { data, setData, error, reload } = useLoad(api.boards);
    useRefresh(reload, null);
    const { createRoom, isCreating, error: createError } = useCreateRoom();
    const [search, setSearch] = useState("");
    /** Said aloud, because the row that was deleted is gone. */
    const [deleted, setDeleted] = useState("");

    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = data?.boards.filter((board) => words.every((word) => nameOf(board).toLowerCase().includes(word))) ?? [];
    const change = (roomId: number, changed: Board | null) => setData((now) => now && {
        ...now, boards: now.boards.flatMap((b) => (b.roomId !== roomId ? [b] : changed ? [changed] : [])),
    });

    return (
        <>
            <div className="iv-title">
                <div>
                    <h1>My boards</h1>
                    <p className="iv-lead">The boards you made, last used first, and the ones shared with you. Interviews are on <Link href="/interviews">their own page</Link>.</p>
                </div>
                <button type="button" className="qd-btn" disabled={isCreating} onClick={() => createRoom()}>{isCreating ? "Creating…" : "New board"}</button>
            </div>
            {createError && <p role="alert" className="iv-alert">{createError}</p>}
            {error !== null && <ErrorNote error={error} onRetry={reload} returnTo={PAGE} />}
            {!data && error === null && <p role="status" className="iv-empty">Loading your boards…</p>}
            <p role="status" className="iv-sr">{deleted}</p>
            {data && data.boards.length === 0 && <p className="iv-empty">No boards yet. Press New board to start one.</p>}
            {data && data.boards.length > 0 && (
                <section aria-label="Boards">
                    <input type="search" className="iv-input iv-board-search" aria-label="Search your boards" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} />
                    {found.length === 0
                        ? <p className="iv-empty">No board has this name.</p>
                        : (
                            <ul className="iv-list">
                                {found.map((board) => (
                                    <Row key={board.roomId} board={board} onChange={(changed) => {
                                        change(board.roomId, changed);
                                        setDeleted(changed ? "" : `${nameOf(board)} was deleted.`);
                                    }} />
                                ))}
                            </ul>
                        )}
                    {data.more && <p className="iv-hint">These are the {data.boards.length} you used last. Older boards still open from their link.</p>}
                </section>
            )}
            {!!data?.shared?.length && (
                <section aria-labelledby="shared-title">
                    <h2 id="shared-title">Shared with you</h2>
                    <ul className="iv-list">
                        {data.shared.map((board) => (
                            <SharedRow key={board.roomId} board={board} onLeft={() => {
                                setData((now) => now && { ...now, shared: now.shared?.filter((b) => b.roomId !== board.roomId) });
                                setDeleted(`You left ${nameOf(board)}.`);
                                void reload(); // an older answer on its way would bring it back
                            }} />
                        ))}
                    </ul>
                </section>
            )}
        </>
    );
}

/** A board of somebody else. */
function SharedRow({ board, onLeft }: { board: SharedBoard; onLeft: () => void }) {
    const api = useInterviewsApi();

    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const name = nameOf(board);
    const leave = async () => {
        setBusy(true);
        setError(null);
        try {
            await api.leaveBoard(board.roomId);
        } catch (e) {
            // Removed by the owner meanwhile, or left in another window
            if (!(e instanceof InterviewApiError && e.status === 404)) {
                setError(e);
                setBusy(false);
                return;
            }
        }
        onLeft();
    };
    return (
        <li className="iv-board">
            <Link href={`/canvas/${board.roomId}`}>
                <strong>{name}</strong>
                <small>{board.ownerName ? `From ${board.ownerName}. ` : ""}{board.canEdit ? "You can edit" : "You can only look"}</small>
            </Link>
            <div className="iv-row">
                <button type="button" className="iv-link" aria-label={`Leave ${name}`} aria-expanded={asking} onClick={() => { setError(null); setAsking(!asking); }}>Leave</button>
            </div>
            {asking && (
                <div className="iv-confirm">
                    <p>Leave {name}? To come back, you need the link from its owner.</p>
                    <p className="iv-row">
                        <button type="button" className="iv-link" disabled={busy} onClick={leave}>{busy ? "Leaving…" : "Yes, leave"}</button>
                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={() => setAsking(false)}>Stay</button>
                    </p>
                </div>
            )}
            {error !== null && <ErrorNote error={error} returnTo={PAGE} />}
        </li>
    );
}

function Row({ board, onChange }: { board: Board; onChange: (changed: Board | null) => void }) {
    const api = useInterviewsApi();
    const { getToken } = useAuth();
    const [asking, setAsking] = useState<"name" | "delete" | null>(null);
    const [title, setTitle] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const { roomId, createdAt, lastOpenedAt } = board;
    const name = nameOf(board);

    const run = async (work: () => Promise<void>) => {
        setBusy(true);
        setError(null);
        try {
            await work();
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    };
    const open = (what: "name" | "delete") => {
        setError(null);
        setTitle(board.title ?? "");
        setAsking(asking === what ? null : what);
    };
    const rename = () => run(async () => {
        const { board: saved } = await api.renameBoard(roomId, title);
        setAsking(null);
        onChange(saved);
    });
    const remove = () => run(async () => {
        try {
            await api.deleteBoard(roomId);
        } catch (e) {
            // Deleted before, in another window or although no answer arrived
            if (!(e instanceof InterviewApiError && e.status === 404)) throw e;
        }
        void closeDeletedRoom(String(roomId), () => getToken());
        onChange(null);
    });

    return (
        <li className="iv-board">
            {asking === "name"
                ? (
                    <form className="iv-row" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
                        <input className="iv-input" autoFocus aria-label={`New name of ${name}`} placeholder="Untitled board" maxLength={MAX_BOARD_TITLE} value={title}
                            onChange={(e) => setTitle(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Escape") setAsking(null); }} />
                        <button type="submit" className="qd-btn qd-btn-small" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                        <button type="button" className="iv-link" disabled={busy} onClick={() => setAsking(null)}>Cancel</button>
                    </form>
                )
                : (
                    <>
                        <Link href={`/canvas/${roomId}`}>
                            <strong>{name}</strong>
                            <small>{lastOpenedAt ? `Last opened ${formatDate(lastOpenedAt)}` : `Made ${formatDate(createdAt)}`}</small>
                        </Link>
                        <div className="iv-row">
                            <button type="button" className="iv-link" aria-label={`Rename ${name}`} onClick={() => open("name")}>Rename</button>
                            <button type="button" className="iv-link" aria-label={`Delete ${name}`} aria-expanded={asking === "delete"} onClick={() => open("delete")}>Delete</button>
                        </div>
                    </>
                )}
            {asking === "delete" && (
                <div className="iv-confirm">
                    <p>Delete {name} for everyone? The drawing, notes, code, chat and call recordings are deleted too. This cannot be undone.</p>
                    <p className="iv-row">
                        <button type="button" className="iv-link" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Yes, delete it"}</button>
                        <button type="button" className="iv-link" autoFocus disabled={busy} onClick={() => setAsking(null)}>Keep it</button>
                    </p>
                </div>
            )}
            {error !== null && <ErrorNote error={error} returnTo={PAGE} />}
        </li>
    );
}
