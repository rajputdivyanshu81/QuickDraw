"use client";

import { useEffect, useState } from "react";
import { ASLEEP_AFTER_MS, WAKING_TEXT, wakeBackends } from "@/lib/wake-backends";

/** True while the API server is still starting, and that takes long enough to explain it. */
export function useWaking() {
    const [waking, setWaking] = useState(false);
    useEffect(() => {
        const slow = setTimeout(() => setWaking(navigator.onLine), ASLEEP_AFTER_MS);
        void wakeBackends().http.then(() => {
            clearTimeout(slow);
            setWaking(false);
        });
        return () => clearTimeout(slow);
    }, []);
    return waking;
}

/** Says why a page takes long, while the API server is still starting. */
export function WakingNote() {
    const waking = useWaking();
    return <div role="status">{waking && <p className="iv-confirm iv-waking">{WAKING_TEXT}</p>}</div>;
}
