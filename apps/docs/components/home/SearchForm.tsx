"use client";

import { useRef } from "react";
import { useSearch } from "../Search";

/** The field in the first card. It opens the search window with the words. */
export function SearchForm() {
    const open = useSearch();
    const field = useRef<HTMLInputElement>(null);
    return (
        <form role="search" className="qd-join" onSubmit={(e) => { e.preventDefault(); open(field.current!.value); }}>
            <input ref={field} type="text" aria-label="Words to search for" placeholder="Search the docs" autoComplete="off" enterKeyHint="search" />
            <button type="submit" className="qd-btn">Search</button>
        </form>
    );
}
