"use client";

import { useEffect, useRef, useState } from "react";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { errorMessage } from "@/lib/interviews-api";
import { AskForm, Messages, type Message } from "./Conversation";
import { SidePanel } from "./SidePanel";

/** Earlier messages sent along with a question. */
const CONTEXT_MESSAGES = 10;

/** Answers questions with the person's own AI key. `board` is what is on the board as text, and goes along with each question. */
export function AssistantPanel({ isOpen, board, onClose }: { isOpen: boolean; board: string; onClose: () => void }) {
    const api = useInterviewsApi();
    const { active: ai } = useAiSettings();
    const [messages, setMessages] = useState<Message[]>([]);
    const [loading, setLoading] = useState(false);
    const field = useRef<HTMLInputElement>(null);

    // Also after an answer, because the field cannot be used while waiting for one
    useEffect(() => { if (isOpen && !loading) field.current?.focus(); }, [isOpen, loading]);

    const ask = async (content: string) => {
        if (!ai) return;
        const question: Message = { role: "user", content };
        const conversation = [...messages.filter((m) => !m.failed).slice(-CONTEXT_MESSAGES), question].map(({ role, content }) => ({ role, content }));
        setMessages((all) => [...all, question]);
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

    return (
        <SidePanel title="Assistant" open={isOpen} onClose={onClose}>
            <Messages label="Conversation" messages={messages} loading={loading} isOpen={isOpen} canCopy>
                <p className="text-[15px] text-muted">Ask about a design, a tradeoff or how to use the board. It can read class diagrams, sequence diagrams and arrows that join two shapes. It cannot see other drawings.</p>
            </Messages>
            <AskForm
                ai={ai}
                needsKey="The assistant uses your own AI key."
                note={board && "Your question is sent with the diagrams and joined arrows on this board."}
                field={field}
                label="Question"
                placeholder="Ask anything..."
                loading={loading}
                onAsk={ask}
            />
        </SidePanel>
    );
}
