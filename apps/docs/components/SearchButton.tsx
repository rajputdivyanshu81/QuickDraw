"use client";

import { Search } from "lucide-react";
import { useSearch } from "./Search";

export function SearchButton() {
    const open = useSearch();
    return <button type="button" className="qd-btn" onClick={() => open()}><Search size={18} aria-hidden="true" className="mr-2" /> Search the docs</button>;
}
