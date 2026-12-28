"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Lightbulb, X } from "lucide-react";
import { HINT_LIMITS } from "@repo/common/ai";
import type { HintsState } from "@/hooks/useHints";
import { AskForm, Messages } from "../Conversation";
import { Notice } from "../Notice";

/** The written hints. When one comes by itself and is not in view, a notice says so, and nothing else moves. */
export function Hints({ hints, isInView, onShow }: { hints: HintsState; isInView: boolean; onShow: () => void }) {
    const { ai, messages, isBusy, canAsk, ask, writeBack, hasSound, turnSound, news, clearNews } = hints;
    const part = useRef<HTMLDivElement>(null);
    const field = useRef<HTMLInputElement>(null);
    /** Not when they read an older hint further up. */
    const [isAtEnd, setIsAtEnd] = useState(true);
    const seesNewest = isInView && isAtEnd;
    useEffect(() => { if (news && seesNewest) clearNews(); }, [news, seesNewest, clearNews]);

    // The field cannot be used while the answer comes. It gets the focus back, unless they went somewhere else.
    const wrote = useRef(false);
    useEffect(() => {
        if (isBusy || !wrote.current) return;
        wrote.current = false;
        if (!document.activeElement || document.activeElement === document.body) field.current?.focus();
    }, [isBusy]);

    const showIt = () => {
        flushSync(() => {
            onShow();
            clearNews();
        });
        const newest = [...part.current!.querySelectorAll<HTMLElement>(".rm-said")].at(-1);
        if (!newest) return;
        newest.tabIndex = -1;
        newest.focus();
    };

    return (
        <div ref={part} className={isInView ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <Messages label="Hints" messages={messages} loading={isBusy} isOpen={isInView} onEnd={setIsAtEnd}>
                <div className="space-y-3 text-[15px] text-muted">
                    <p>When you seem to be stuck, a hint comes here by itself: after 3 minutes in which you do nothing, or after 3 failed runs in a row.</p>
                    <p>You can also ask for one now, or write what you tried and what you do not understand. You get small steps, and never the finished code.</p>
                </div>
            </Messages>
            <AskForm
                ai={ai}
                needsKey="The hints use your own AI key."
                note="The problem, your code and your last result go to this AI, also when a hint comes by itself."
                field={field}
                label="Write back"
                placeholder="Say what you tried, or ask..."
                maxLength={HINT_LIMITS.message}
                loading={isBusy || (!!ai && !canAsk)}
                onAsk={(text) => {
                    wrote.current = true;
                    writeBack(text);
                }}
            >
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                    {/* Not disabled while a hint comes, or it would lose the focus */}
                    <button type="button" disabled={!canAsk} aria-disabled={isBusy || undefined} onClick={ask} className="rm-btn aria-disabled:cursor-not-allowed aria-disabled:opacity-45">
                        <Lightbulb aria-hidden="true" />Give me a hint
                    </button>
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                        <input type="checkbox" checked={hasSound} onChange={(e) => turnSound(e.target.checked)} className="h-[18px] w-[18px] shrink-0 accent-[var(--vermilion)]" />
                        Say aloud when a hint comes by itself
                    </label>
                </div>
            </AskForm>
            {news && !seesNewest && (
                <Notice>
                    <Lightbulb aria-hidden="true" className="h-5 w-5 shrink-0 text-marigold" />
                    <strong>{news.text}</strong>
                    <span className="flex items-center gap-1">
                        <button type="button" onClick={showIt} className="rm-btn">{news.failed ? "Show why" : "Show it"}</button>
                        {/* A click here leaves the cursor in the code */}
                        <button type="button" aria-label="Dismiss" title="Dismiss" onMouseDown={(e) => e.preventDefault()} onClick={clearNews} className="rm-icon"><X aria-hidden="true" /></button>
                    </span>
                </Notice>
            )}
        </div>
    );
}
