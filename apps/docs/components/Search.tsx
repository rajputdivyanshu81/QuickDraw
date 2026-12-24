"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { Search as SearchIcon, X } from "lucide-react";
import { matcher, search, type SearchEntry } from "@/lib/search";

const OpenSearch = createContext<(query?: string) => void>(() => {});

/** Opens the search from anywhere, with words already in the field if there are any. */
export const useSearch = () => useContext(OpenSearch);

const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Holds the one search window of the site. The index is a file of the site itself, and is loaded when someone first searches. */
export function SearchProvider({ children }: { children: ReactNode }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const field = useRef<HTMLInputElement>(null);
    const list = useRef<HTMLUListElement>(null);
    const [query, setQuery] = useState("");
    const [index, setIndex] = useState<SearchEntry[] | null>(null);
    const [failed, setFailed] = useState(false);
    const loading = useRef(false);

    const load = useCallback(async () => {
        if (loading.current) return;
        loading.current = true;
        setFailed(false);
        try {
            const answer = await fetch("/search-index.json");
            if (!answer.ok) throw new Error(String(answer.status));
            setIndex(await answer.json());
        } catch {
            loading.current = false;
            setFailed(true);
        }
    }, []);

    const open = useCallback((words?: string) => {
        if (words !== undefined) setQuery(words);
        if (!dialog.current?.open) dialog.current?.showModal();
        field.current?.select();
        void load();
    }, [load]);
    const close = () => dialog.current?.close();

    useEffect(() => {
        const listen = (e: globalThis.KeyboardEvent) => {
            const isShortcut = (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey)
                || (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target));
            if (!isShortcut) return;
            e.preventDefault();
            open();
        };
        window.addEventListener("keydown", listen);
        return () => window.removeEventListener("keydown", listen);
    }, [open]);

    const results = index ? search(index, query) : [];
    const words = query.trim();

    /** Arrow keys go through the field and the results. */
    const move = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
            // Chrome would only empty the field, and close the window at the second press
            e.preventDefault();
            close();
        }
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const links = [...(list.current?.querySelectorAll("a") ?? [])];
        if (!links.length) return;
        e.preventDefault();
        const next = links.indexOf(document.activeElement as HTMLAnchorElement) + (e.key === "ArrowDown" ? 1 : -1);
        if (next < 0) field.current?.focus();
        else links[Math.min(next, links.length - 1)]!.focus();
    };

    return (
        <OpenSearch.Provider value={open}>
            {children}
            <dialog ref={dialog} className="qd-modal" aria-label="Search the docs" onClick={(e) => { if (e.target === e.currentTarget) close(); }} onKeyDown={move}>
                <form role="search" onSubmit={(e) => { e.preventDefault(); list.current?.querySelector("a")?.click(); }}>
                    <SearchIcon size={20} aria-hidden="true" />
                    <input
                        ref={field}
                        type="search"
                        aria-label="Search the docs"
                        placeholder="Search the docs"
                        autoComplete="off"
                        spellCheck={false}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    <button type="button" className="qd-icon-btn" aria-label="Close search" onClick={close}><X size={20} /></button>
                </form>
                <p role="status">
                    {failed
                        ? <>The search could not be loaded. <button type="button" className="underline" onClick={load}>Try again</button></>
                        : !words
                            ? "Type a word, such as recording, shortcut or invite. Use the arrow keys and Enter to open a result."
                            : !index
                                ? "Loading the search"
                                : results.length
                                    ? `${results.length === 20 ? "The first 20" : results.length} ${results.length === 1 ? "result" : "results"}`
                                    : "Nothing was found. Try a shorter or a different word."}
                </p>
                {results.length > 0 && (
                    <ul ref={list}>
                        {results.map(({ href, page, heading, group, excerpt }) => (
                            <li key={href}>
                                <Link href={href} onClick={close}>
                                    <small>{heading ? `${group}, ${page}` : group}</small>
                                    <strong><Marked text={heading || page} query={words} /></strong>
                                    {excerpt && <span><Marked text={excerpt} query={words} /></span>}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </dialog>
        </OpenSearch.Provider>
    );
}

/** The text with the found words underlined. */
function Marked({ text, query }: { text: string; query: string }) {
    const found = matcher(query);
    if (!found) return text;
    const parts: ReactNode[] = [];
    let end = 0;
    for (const { 0: word, index } of text.matchAll(found)) {
        parts.push(text.slice(end, index), <mark key={index}>{word}</mark>);
        end = index + word.length;
    }
    return [...parts, text.slice(end)];
}
