"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, SendHorizontal } from "lucide-react";
import { AI_PROVIDERS } from "@repo/common/ai";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { errorMessage } from "@/lib/interviews-api";
import { SidePanel } from "./SidePanel";

/** Earlier messages sent along with a question. */
const CONTEXT_MESSAGES = 10;

interface Message {
    role: "user" | "assistant";
    content: string;
    /** Shown to the person, but not part of the conversation. */
    failed?: boolean;
}

/** Answers questions with the person's own AI key. `board` is what is on the board as text, and goes along with each question. */
export function AssistantPanel({ isOpen, board, onClose }: { isOpen: boolean; board: string; onClose: () => void }) {
    const api = useInterviewsApi();
    const { active: ai } = useAiSettings();
    const [messages, setMessages] = useState<Message[]>([]);
    const [draft, setDraft] = useState("");
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState<number | null>(null);
    const list = useRef<HTMLDivElement>(null);
    const field = useRef<HTMLInputElement>(null);

    useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [messages, loading, isOpen]);
    // Also after an answer, because the field cannot be used while waiting for one
    useEffect(() => { if (isOpen && !loading) field.current?.focus(); }, [isOpen, loading]);

    const ask = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!draft.trim() || loading || !ai) return;
        const question: Message = { role: "user", content: draft };
        const conversation = [...messages.filter((m) => !m.failed).slice(-CONTEXT_MESSAGES), question].map(({ role, content }) => ({ role, content }));
        setMessages((all) => [...all, question]);
        setDraft("");
        setLoading(true);
        try {
            const { content } = await api.askAssistant(conversation, ai, board);
            setMessages((all) => [...all, { role: "assistant", content }]);
        } catch (error) {
            setMessages((all) => [...all, { role: "assistant", content: errorMessage(error), failed: true }]);
        } finally {
            setLoading(false);
        }
    };

    const copy = async (text: string, index: number) => {
        await navigator.clipboard.writeText(text);
        setCopied(index);
        setTimeout(() => setCopied(null), 2000);
    };

    return (
        <SidePanel title="Assistant" open={isOpen} onClose={onClose}>
            <div ref={list} role="log" aria-label="Conversation" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
                {messages.length === 0 && <p className="text-[15px] text-muted">Ask about a design, a tradeoff or how to use the board. It can read class diagrams, sequence diagrams and arrows that join two shapes. It cannot see other drawings.</p>}
                {messages.map((msg, i) => msg.role === "user" ? (
                    <p key={i} className="rm-said rm-said-mine w-fit">{msg.content}</p>
                ) : (
                    <div key={i} role={msg.failed ? "alert" : undefined}>
                        <p className={`rm-said !max-w-full ${msg.failed ? "text-warn" : ""}`}>{msg.content}</p>
                        {!msg.failed && (
                            <button type="button" title="Copy response" onClick={() => copy(msg.content, i)} className="rm-icon !h-8 text-[13px] text-muted">
                                {copied === i ? <Check /> : <Copy />}{copied === i ? "Copied" : "Copy"}
                            </button>
                        )}
                    </div>
                ))}
                {loading && <p role="status" className="text-[15px] text-muted motion-safe:animate-pulse">Thinking</p>}
            </div>
            <form onSubmit={ask} className="grid shrink-0 gap-2.5 border-t border-line p-3">
                <p className="text-[13px] text-muted">
                    {ai ? `Uses your ${AI_PROVIDERS[ai.provider].label} key. ` : "The assistant uses your own AI key. "}
                    <a href="/settings" target="_blank" className="rm-link">{ai ? "Change" : "Add your AI key"}</a>
                    {ai && board && <span className="block">Your question is sent with the diagrams and joined arrows on this board.</span>}
                </p>
                <div className="flex gap-2">
                    <input ref={field} aria-label="Question" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask anything..." disabled={loading || !ai} className="rm-field flex-1" />
                    <button type="submit" title="Ask" aria-label="Ask" disabled={!draft.trim() || loading || !ai} className="rm-btn rm-btn-main !px-2.5"><SendHorizontal /></button>
                </div>
            </form>
        </SidePanel>
    );
}
