"use client";

import { useEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";
import { SidePanel } from "./SidePanel";

interface Message {
    message: string;
    userId: string;
    roomId: string;
    name?: string;
}

/** Text messages between the people in the room. They are not saved. */
export function ChatSidebar({ roomId, socket, isOpen, onClose, userId, onUnread }: {
    roomId: string;
    socket: WebSocket;
    isOpen: boolean;
    onClose: () => void;
    /** Tells this person's own messages apart. */
    userId?: string;
    /** How many messages from others arrived while the chat was closed. */
    onUnread: (count: number) => void;
}) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [draft, setDraft] = useState("");
    const [seen, setSeen] = useState(0);
    const list = useRef<HTMLDivElement>(null);
    const field = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const receive = (event: MessageEvent) => {
            const data = JSON.parse(event.data);
            if (data.type === "group_message" && String(data.roomId) === String(roomId)) setMessages((all) => [...all, data]);
        };
        socket.addEventListener("message", receive);
        return () => socket.removeEventListener("message", receive);
    }, [socket, roomId]);

    useEffect(() => {
        if (!isOpen) return;
        setSeen(messages.length);
        list.current?.scrollTo({ top: list.current.scrollHeight });
    }, [messages, isOpen]);
    useEffect(() => { if (isOpen) field.current?.focus(); }, [isOpen]);

    const unread = messages.slice(seen).filter((m) => m.userId !== userId).length;
    useEffect(() => onUnread(unread), [unread, onUnread]);

    const send = (e: React.FormEvent) => {
        e.preventDefault();
        const message = draft.trim();
        if (!message) return;
        socket.send(JSON.stringify({ type: "group_message", message, roomId }));
        setDraft("");
    };

    return (
        <SidePanel title="Chat" open={isOpen} onClose={onClose}>
            <div ref={list} role="log" aria-label="Messages" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                {messages.length === 0 && <p className="text-[15px] text-muted">Write to everyone in this room. Messages are gone once you leave.</p>}
                {messages.map((msg, i) => {
                    const mine = msg.userId === userId;
                    const follows = messages[i - 1]?.userId === msg.userId;
                    return (
                        <div key={i} className={follows ? "-mt-1.5" : ""}>
                            {!mine && !follows && <p className="mb-1 text-[13px] font-semibold text-muted">{msg.name || "Someone"}</p>}
                            <p className={`rm-said w-fit ${mine ? "rm-said-mine" : ""}`}>{msg.message}</p>
                        </div>
                    );
                })}
            </div>
            <form onSubmit={send} className="flex shrink-0 gap-2 border-t border-line p-3">
                <input ref={field} type="text" aria-label="Message" maxLength={10000} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a message..." className="rm-field flex-1" />
                <button type="submit" title="Send" aria-label="Send" disabled={!draft.trim()} className="rm-btn rm-btn-main !px-2.5"><SendHorizontal /></button>
            </form>
        </SidePanel>
    );
}
