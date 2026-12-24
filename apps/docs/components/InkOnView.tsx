"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Starts a drawing when it comes on screen, by setting data-play on it. One observer does this for the whole page. */
export function InkOnView() {
    const path = usePathname();
    useEffect(() => {
        const observer = new IntersectionObserver((entries) => {
            for (const { isIntersecting, target } of entries) {
                if (!isIntersecting) continue;
                target.setAttribute("data-play", "");
                observer.unobserve(target);
            }
        }, { rootMargin: "0px 0px -12% 0px" });
        for (const drawing of document.querySelectorAll("[data-ink]:not([data-play])")) observer.observe(drawing);
        return () => observer.disconnect();
    }, [path]);
    return null;
}
