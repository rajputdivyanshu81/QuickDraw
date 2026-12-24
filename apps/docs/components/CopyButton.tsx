"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ text }: { text: string }) {
    const [state, setState] = useState<"copied" | "blocked" | null>(null);
    useEffect(() => {
        if (!state) return;
        const timer = setTimeout(() => setState(null), 2000);
        return () => clearTimeout(timer);
    }, [state]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setState("copied");
        } catch {
            setState("blocked");
        }
    };
    return (
        <button type="button" onClick={copy} aria-label={state ? undefined : "Copy the code"}>
            {state === "copied" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            <span role="status">{state === "copied" ? "Copied" : state === "blocked" ? "Not allowed" : "Copy"}</span>
        </button>
    );
}
