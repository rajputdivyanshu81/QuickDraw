"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { LINK_ACCESS, type LinkAccess, type RoomAccessMessage, type SharedPerson, type SharedRole, type Sharing } from "@repo/common/share";
import { useInterviewsApi, useLoad, useRefresh } from "@/hooks/useInterviews";
import { ROLE_LABELS } from "@/lib/interview-labels";
import { errorMessage } from "@/lib/interviews-api";
import { shareUrl } from "@/lib/share-link";
import { copyLink } from "./RoomRail";

const LINK_TEXT: Record<LinkAccess, { label: string; hint: string }> = {
    EDIT: { label: "Can edit", hint: "They draw, write and code with you." },
    VIEW: { label: "Can only look", hint: "They see everything live, and can chat and join the call." },
    NONE: { label: "Nobody new", hint: "Only the people who are on the board already." },
};

/** Who may open a board. Only its owner can change that. */
export function ShareDialog({ access, practice, onChanged, onClose }: {
    access: RoomAccessMessage;
    /** Design practice, with hints and a review that stay private. */
    practice: boolean;
    /** Tells the drawing server, so that a change counts at once for whoever has the board open. */
    onChanged: () => void;
    onClose: () => void;
}) {
    // The native dialog traps focus and closes on Escape
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    return (
        <dialog
            ref={dialog}
            aria-labelledby="share-title"
            onClose={onClose}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
            className="rm-float m-auto max-h-[92dvh] w-[min(540px,94vw)] overflow-y-auto p-0 backdrop:bg-black/50"
        >
            <div className="p-5 text-[15px] sm:p-6">
                <header className="mb-4 flex items-center justify-between">
                    <h2 id="share-title" className="rm-title !text-xl">Share this board</h2>
                    <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rm-icon -mr-2"><X /></button>
                </header>
                {access.role === "OWNER"
                    ? <Manage roomId={access.id} practice={practice} onChanged={onChanged} />
                    : <p>Only the owner of this board can share it. Ask them for the link, or to let someone in.</p>}
            </div>
        </dialog>
    );
}

function Manage({ roomId, practice, onChanged }: { roomId: number; practice: boolean; onChanged: () => void }) {
    const api = useInterviewsApi();
    const id = useId();
    const { data, setData, error: loadError, reload } = useLoad(useCallback(() => api.sharing(roomId), [api, roomId]));
    // Someone may use the link while this is open
    useRefresh(() => { if (!busy.current) void reload(); }, 10_000);
    /** Nothing is disabled meanwhile, or the keyboard would lose its place. */
    const busy = useRef(false);
    const [error, setError] = useState<unknown>(null);
    /** Said aloud too */
    const [done, setDone] = useState("");
    const status = useRef<HTMLParagraphElement>(null);
    // The button that was pressed may be gone
    useEffect(() => {
        if (done && document.activeElement === document.body) status.current?.focus();
    }, [done]);

    const change = async (work: () => Promise<Sharing>, message: string) => {
        if (busy.current) return;
        busy.current = true;
        setError(null);
        setDone("");
        try {
            setData(await work());
            onChanged();
            void reload(); // so that an answer that was asked for before the change is thrown away
            setDone(message);
        } catch (e) {
            setError(e);
            // It may have worked although no answer came
            onChanged();
            void reload();
        } finally {
            busy.current = false;
        }
    };

    if (!data) {
        return loadError === null
            ? <p role="status">Loading...</p>
            : <div role="alert" className="grid justify-items-start gap-3"><p>{errorMessage(loadError)}</p><button type="button" className="rm-btn" onClick={reload}>Try again</button></div>;
    }

    const { key, linkAccess, people } = data;
    const url = shareUrl(window.location, roomId, key);
    return (
        <div className="grid gap-5">
            {key === null ? (
                <>
                    <div className="grid justify-items-start gap-3 border border-line p-4">
                        <p>This is an older board. Everyone who is logged in and guesses its number, {roomId}, can open and change it.</p>
                        <button type="button" className="rm-btn rm-btn-main" onClick={() => change(() => api.changeSharing(roomId, { newLink: true }), "This board has a secret link now. Send it to the people who need the board.")}>Make a secret link</button>
                        <p className="text-[13px] text-muted">The old link stops working. People who have the board open now need the new one.</p>
                    </div>
                    <CopyRow url={url} />
                </>
            ) : (
                <>
                    <fieldset className="grid gap-2">
                        <legend className="mb-2 font-bold">What people with the link can do</legend>
                        {LINK_ACCESS.map((option) => (
                            <label key={option} className="flex cursor-pointer items-start gap-3 border border-line px-3 py-2.5 has-[:checked]:bg-raised">
                                <input type="radio" name={`${id}-link`} className="mt-1 h-4 w-4 shrink-0 accent-[var(--vermilion)]" checked={linkAccess === option}
                                    onChange={() => change(() => api.changeSharing(roomId, { linkAccess: option }), "Saved.")} />
                                <span><span className="block font-semibold">{LINK_TEXT[option].label}</span><span className="block text-[13px] text-muted">{LINK_TEXT[option].hint}</span></span>
                            </label>
                        ))}
                        <p className="text-[13px] text-muted">This is for new people, and everyone has to log in. {practice && "They never see your hints, model answer or reviews."}</p>
                    </fieldset>
                    {linkAccess !== "NONE" && (
                        <div className="grid justify-items-start gap-2">
                            <CopyRow key={url} url={url} />
                            <button type="button" className="rm-link text-[14px]" onClick={() => change(() => api.changeSharing(roomId, { newLink: true }), "Here is a new link. The old one does not work any more.")}>Make a new link</button>
                        </div>
                    )}
                </>
            )}
            {people.length > 0 && (
                <section aria-labelledby={`${id}-people`}>
                    <h3 id={`${id}-people`} className="mb-1 font-bold">People on this board</h3>
                    <ul>
                        {people.map((person) => (
                            <Person
                                key={person.userId}
                                person={person}
                                onRole={(role) => change(() => api.changePerson(roomId, person.userId, role), `${person.name}: ${ROLE_LABELS[role].toLowerCase()}.`)}
                                onRemove={() => change(() => api.removePerson(roomId, person.userId), `${person.name} was removed, and the link is new.`)}
                            />
                        ))}
                    </ul>
                </section>
            )}
            <p ref={status} role="status" tabIndex={-1} className="text-[14px] text-muted outline-none empty:hidden">{done}</p>
            {error !== null && <p role="alert" className="text-[14px] text-warn">{errorMessage(error)}</p>}
        </div>
    );
}

function CopyRow({ url }: { url: string }) {
    const field = useRef<HTMLInputElement>(null);
    const [copied, setCopied] = useState<boolean | null>(null);
    const copy = async () => {
        const worked = await copyLink(url, field.current!.parentElement!).then(() => true, () => false);
        setCopied(worked);
        // Then Ctrl+C works
        if (!worked) field.current?.select();
    };
    return (
        <div className="w-full">
            <div className="flex gap-2">
                <input ref={field} readOnly aria-label="Link to this board" value={url} onFocus={(e) => e.target.select()} className="rm-field flex-1" />
                <button type="button" className="rm-btn" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
            </div>
            {copied === false && <p role="alert" className="mt-1 text-[13px] text-muted">Your browser did not copy it. The link is selected, so press Ctrl+C or Cmd+C.</p>}
        </div>
    );
}

function Person({ person: { name, role }, onRole, onRemove }: { person: SharedPerson; onRole: (role: SharedRole) => void; onRemove: () => void }) {
    const [asking, setAsking] = useState(false);
    return (
        <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule py-2">
            <span className="min-w-[40%] flex-1 [overflow-wrap:anywhere]">{name}</span>
            {asking ? (
                <>
                    <button type="button" className="rm-btn" onClick={onRemove}>Yes, remove</button>
                    <button type="button" className="rm-btn" autoFocus onClick={() => setAsking(false)}>Keep</button>
                    <p className="w-full text-[13px] text-muted">{name} loses the board at once. The link changes too, so send the new one to people who have not joined yet.</p>
                </>
            ) : (
                <>
                    <select aria-label={`What ${name} can do`} className="rm-field" value={role} onChange={(e) => onRole(e.target.value as SharedRole)}>
                        <option value="EDITOR">{ROLE_LABELS.EDITOR}</option>
                        <option value="VIEWER">{ROLE_LABELS.VIEWER}</option>
                    </select>
                    <button type="button" className="rm-btn" aria-label={`Remove ${name}`} onClick={() => setAsking(true)}>Remove</button>
                </>
            )}
        </li>
    );
}
