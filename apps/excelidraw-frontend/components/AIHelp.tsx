"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import { AI_PROVIDERS } from "@repo/common/ai";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, X, Send, Copy, Check } from "lucide-react";
import { useAiSettings } from "@/hooks/useAiSettings";
import { useInterviewsApi } from "@/hooks/useInterviews";
import { errorMessage } from "@/lib/interviews-api";

interface Message {
    role: "user" | "assistant";
    content: string;
    /** Shown to the person, but not part of the conversation. */
    failed?: boolean;
}

export function AIHelp() {
    const pathname = usePathname();
    const api = useInterviewsApi();
    const { active: ai } = useAiSettings();
    const [isOpen, setIsOpen] = useState(false);
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);

    const toggleChat = () => setIsOpen(!isOpen);

    useEffect(() => {
        const handleOpenAI = () => setIsOpen(true);
        window.addEventListener("open-ai-chat", handleOpenAI);
        return () => window.removeEventListener("open-ai-chat", handleOpenAI);
    }, []);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, loading]);

    // Hide on the landing page (after all hooks), and on interview pages, where the
    // button covers controls and looks like the AI interviewer.
    if (pathname === "/" || pathname === "/invite" || pathname === "/settings" || pathname?.startsWith("/interviews")) return null;

    const isCanvasPage = pathname?.includes("/canvas");

    const handleSend = async () => {
        if (!input.trim() || loading || !ai) return;

        const userMsg: Message = { role: "user", content: input };
        setMessages(prev => [...prev, userMsg]);
        setInput("");
        setLoading(true);

        try {
            // Include history (last 10 messages) for context
            const history = [...messages.filter(m => !m.failed).slice(-10), userMsg]
                .map(({ role, content }) => ({ role, content }));
            const { content } = await api.askAssistant(history, ai);
            setMessages(prev => [...prev, { role: "assistant", content }]);
        } catch (error) {
            setMessages(prev => [...prev, { role: "assistant", content: errorMessage(error), failed: true }]);
        } finally {
            setLoading(false);
        }
    };

    const handleCopy = (text: string, index: number) => {
        navigator.clipboard.writeText(text);
        setCopiedIndex(index);
        setTimeout(() => setCopiedIndex(null), 2000);
    };

    return (
        <>
            {/* Toggle Button */}
            {!isOpen && !isCanvasPage && (
                <motion.button
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={toggleChat}
                    className="fixed bottom-24 md:bottom-8 left-20 z-[9999] flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 text-white px-4 py-2.5 rounded-full shadow-lg hover:shadow-xl transition-all font-medium"
                >
                    <Bot className="w-5 h-5" />
                    <span>AI Help</span>
                </motion.button>
            )}

            {/* Chat Window */}
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.9, y: 20 }}
                        drag
                        dragMomentum={false}
                        className={`fixed top-20 ${isCanvasPage ? 'right-4' : 'left-4'} z-[9999] w-[350px] md:w-[400px] h-[500px] bg-white rounded-2xl shadow-2xl border border-gray-100 flex flex-col overflow-hidden`}
                    >
                        {/* Header */}
                        <div className="bg-gradient-to-r from-indigo-600 to-violet-600 p-4 flex items-center justify-between cursor-move handle">
                            <div className="flex items-center gap-2 text-white">
                                <Bot className="w-5 h-5" />
                                <h3 className="font-semibold">AI Assistant</h3>
                            </div>
                            <button onClick={toggleChat} className="p-1 hover:bg-white/20 rounded-full transition-colors text-white">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Messages */}
                        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50/50">
                            {messages.length === 0 && (
                                <div className="text-center text-gray-400 mt-10">
                                    <Bot className="w-12 h-12 mx-auto mb-2 opacity-50" />
                                    <p>How can I help you today?</p>
                                </div>
                            )}
                            {messages.map((msg, idx) => (
                                <div key={idx} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                                    <div 
                                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm relative group ${
                                            msg.role === "user" 
                                                ? "bg-indigo-600 text-white rounded-tr-none" 
                                                : "bg-white border border-gray-200 text-gray-800 rounded-tl-none shadow-sm"
                                        }`}
                                    >
                                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                                        
                                        {msg.role === "assistant" && (
                                            <button 
                                                onClick={() => handleCopy(msg.content, idx)}
                                                className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 hover:bg-gray-100 rounded-md bg-white border border-gray-100 shadow-sm"
                                                title="Copy response"
                                            >
                                                {copiedIndex === idx ? (
                                                    <Check className="w-3.5 h-3.5 text-green-500" />
                                                ) : (
                                                    <Copy className="w-3.5 h-3.5 text-gray-500" />
                                                )}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                            {loading && (
                                <div className="flex justify-start">
                                    <div className="bg-white border border-gray-200 rounded-2xl rounded-tl-none px-4 py-3 shadow-sm">
                                        <div className="flex gap-1.5">
                                            <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
                                            <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-75" />
                                            <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-150" />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Input */}
                        <div className="p-4 bg-white border-t border-gray-100">
                            <p className="mb-2 px-2 text-xs text-gray-600">
                                {ai ? `Using your ${AI_PROVIDERS[ai.provider].label} key. ` : "The assistant uses your own AI key. "}
                                <a href="/settings" target="_blank" className="font-medium text-indigo-700 underline">{ai ? "Change" : "Add your AI key"}</a>
                            </p>
                            <div className="flex gap-2 bg-gray-50 p-1.5 rounded-full border border-gray-200 focus-within:ring-2 focus-within:ring-indigo-100 focus-within:border-indigo-400 transition-all">
                                <input 
                                    value={input}
                                    onChange={(e) => setInput(e.target.value)}
                                    onKeyDown={(e) => e.key === "Enter" && handleSend()}
                                    placeholder="Ask anything..." 
                                    className="flex-1 bg-transparent border-none outline-none px-4 text-sm text-gray-700 placeholder:text-gray-400"
                                    disabled={loading || !ai}
                                />
                                <button 
                                    onClick={handleSend}
                                    disabled={!input.trim() || loading || !ai}
                                    className="p-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full disabled:opacity-50 disabled:grayscale transition-all shadow-sm active:scale-95"
                                >
                                    <Send className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}
