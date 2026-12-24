"use client";

import { useCallback, useEffect, useState } from "react";

export const TEXT_SIZES = [14, 16, 18, 20, 24, 28] as const;
const DEFAULT_SIZE = 20;
const KEY = "qd-call-view";

interface Saved { on?: boolean; size?: number }

function read(): Saved {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
        return typeof saved === "object" && saved ? saved : {};
    } catch {
        return {};
    }
}

/** Large, light and uncluttered, for people watching a shared screen. Remembered in this browser. */
export function useCallView(available: boolean, onByDefault: boolean) {
    const [saved, setSaved] = useState<Saved>({});
    useEffect(() => setSaved(read()), []);
    const save = useCallback((change: Saved) => {
        setSaved((current) => {
            const next = { ...current, ...change };
            try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* only forgotten on reload */ }
            return next;
        });
    }, []);

    const at = TEXT_SIZES.indexOf(saved.size as (typeof TEXT_SIZES)[number]);
    const step = at === -1 ? TEXT_SIZES.indexOf(DEFAULT_SIZE) : at;
    return {
        on: available && (saved.on ?? onByDefault),
        size: TEXT_SIZES[step]!,
        toggle: (on: boolean) => save({ on }),
        /** undefined at the smallest and largest size */
        smaller: step > 0 ? () => save({ size: TEXT_SIZES[step - 1] }) : undefined,
        larger: step < TEXT_SIZES.length - 1 ? () => save({ size: TEXT_SIZES[step + 1] }) : undefined,
    };
}

export type CallView = ReturnType<typeof useCallView>;
