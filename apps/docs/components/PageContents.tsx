"use client";

import { useEffect, useState } from "react";

export interface ContentsItem { id: string; text: string; level: 2 | 3 }

/** The headings of the page. The one that is being read is marked. */
export function PageContents({ items }: { items: ContentsItem[] }) {
    const [current, setCurrent] = useState<string | null>(null);

    useEffect(() => {
        const headings = items.flatMap(({ id }) => document.getElementById(id) ?? []);
        const read = () => {
            // The last one above the upper third of the screen. At the end of the page, the last of all.
            const isEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
            const above = headings.filter((heading) => heading.getBoundingClientRect().top < window.innerHeight / 3);
            setCurrent((isEnd && window.scrollY > 0 ? headings : above).at(-1)?.id ?? null);
        };
        read();
        window.addEventListener("scroll", read, { passive: true });
        window.addEventListener("resize", read);
        return () => {
            window.removeEventListener("scroll", read);
            window.removeEventListener("resize", read);
        };
    }, [items]);

    return (
        <ul>
            {items.map(({ id, text, level }) => (
                <li key={id} data-level={level}>
                    <a href={`#${id}`} aria-current={id === current ? "true" : undefined}>{text}</a>
                </li>
            ))}
        </ul>
    );
}
