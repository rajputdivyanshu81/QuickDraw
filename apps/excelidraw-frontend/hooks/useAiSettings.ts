"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@clerk/nextjs";
import { onAiSettingsChange, parseStored, readStored } from "@/lib/ai-settings";

/** The signed-in person's own AI keys. `active` is null until they add one. */
export function useAiSettings() {
    const { userId } = useAuth();
    const text = useSyncExternalStore(onAiSettingsChange, useCallback(() => readStored(userId), [userId]), () => null);
    return useMemo(() => {
        const { active, saved } = parseStored(text);
        return { userId, saved, active: active ? saved[active]! : null };
    }, [text, userId]);
}
