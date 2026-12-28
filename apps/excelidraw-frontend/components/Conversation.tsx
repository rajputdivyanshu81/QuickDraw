"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, Copy, SendHorizontal } from "lucide-react";
import { AI_PROVIDERS, type AiSettings } from "@repo/common/ai";

export interface Message {
    role: "user" | "assistant";
    content: string;
    /** Shown to the person, but not part of the conversation. */
    failed?: boolean;
}

/** What a person and the AI wrote to each other, with the newest at the bottom. */
export function Messages({ label, messages, loading, isOpen, canCopy = false, onEnd, children }: {
    label: string;
    messages: Message[];
    loading: boolean;
    isOpen: boolean;
    canCopy?: boolean;
    /** With this, something new does not move the list for somebody who reads further up. It hears whether the end is in view. */
    onEnd?: (isInView: boolean) => void;
    /** Stands here until there is a message. */
    children: ReactNode;
}) {
    const [copied, setCopied] = useState<number | null>(null);
    const list = useRef<HTMLDivElement>(null);
    const isAtEnd = useRef(true);
    const toEnd = () => { list.current?.scrollTo({ top: list.current.scrollHeight }); };
    useEffect(toEnd, [isOpen]);
    useEffect(() => { if (!onEnd || loading || isAtEnd.current) toEnd(); }, [messages, loading, onEnd]);

    const copy = async (text: string, index: number) => {
        await navigator.clipboard.writeText(text);
        setCopied(index);
        setTimeout(() => setCopied(null), 2000);
    };

    return (
        <div
            ref={list}
            role="log"
            aria-label={label}
            onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => {
                isAtEnd.current = scrollHeight - scrollTop - clientHeight < 40;
                onEnd?.(isAtEnd.current);
            }}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
        >
            {messages.length === 0 && children}
            {messages.map((msg, i) => msg.role === "user" ? (
                <p key={i} className="rm-said rm-said-mine w-fit">{msg.content}</p>
            ) : (
                <div key={i} role={msg.failed ? "alert" : undefined}>
                    <p className={`rm-said !max-w-full ${msg.failed ? "text-warn" : ""}`}>{msg.content}</p>
                    {canCopy && !msg.failed && (
                        <button type="button" title="Copy response" onClick={() => copy(msg.content, i)} className="rm-icon !h-8 text-[13px] text-muted">
                            {copied === i ? <Check /> : <Copy />}{copied === i ? "Copied" : "Copy"}
                        </button>
                    )}
                </div>
            ))}
            {loading && <p role="status" className="text-[15px] text-muted motion-safe:animate-pulse">Thinking</p>}
        </div>
    );
}

/** The field below the messages, and whose key pays for the answers. */
export function AskForm({ ai, needsKey, note, field, label, placeholder, maxLength, loading, onAsk, children }: {
    ai: AiSettings | null;
    /** Says what needs a key, while there is none. */
    needsKey: string;
    /** What goes along with a question. */
    note?: string;
    field: RefObject<HTMLInputElement | null>;
    label: string;
    placeholder: string;
    maxLength?: number;
    loading: boolean;
    onAsk: (text: string) => void;
    /** Other ways to ask, above the field. */
    children?: ReactNode;
}) {
    const [draft, setDraft] = useState("");
    const canAsk = !!draft.trim() && !loading && !!ai;
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!canAsk) return;
        onAsk(draft);
        setDraft("");
    };
    return (
        <form onSubmit={submit} className="grid shrink-0 gap-2.5 border-t border-line p-3">
            <p className="text-[13px] text-muted">
                {ai ? `Uses your ${AI_PROVIDERS[ai.provider].label} key. ` : `${needsKey} `}
                <a href="/settings" target="_blank" className="rm-link">{ai ? "Change" : "Add your AI key"}</a>
                {ai && note && <span className="block">{note}</span>}
            </p>
            {children}
            <div className="flex gap-2">
                <input ref={field} aria-label={label} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} maxLength={maxLength} disabled={loading || !ai} className="rm-field flex-1" />
                <button type="submit" title="Ask" aria-label="Ask" disabled={!canAsk} className="rm-btn rm-btn-main !px-2.5"><SendHorizontal /></button>
            </div>
        </form>
    );
}
