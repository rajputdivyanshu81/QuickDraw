"use client";

import { useEffect } from "react";
import { wakeBackends } from "@/lib/wake-backends";

/** Wakes the servers when someone opens any page, so they are often ready before a room opens. */
export function WakeBackends() {
    useEffect(() => { wakeBackends(); }, []);
    return null;
}
