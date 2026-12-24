"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MenuGroup } from "@/lib/nav";
import { Ink } from "./Ink";

/** All pages in their groups. An arrow is drawn beside the current one. */
export function Pages({ menu, onOpen }: { menu: MenuGroup[]; onOpen?: () => void }) {
    const path = usePathname();
    const list = useRef<HTMLElement>(null);

    // The list can be longer than the screen
    useEffect(() => {
        const current = list.current?.querySelector<HTMLElement>("[aria-current]");
        const box = list.current?.parentElement;
        if (!current || !box) return;
        const { top, bottom } = current.getBoundingClientRect(), frame = box.getBoundingClientRect();
        if (top < frame.top || bottom > frame.bottom) box.scrollTop += top - frame.top - box.clientHeight / 2;
    }, [path]);

    return (
        <nav ref={list} className="pages" aria-label="All pages">
            {menu.map((group) => (
                <div key={group.title}>
                    <p>{group.title}</p>
                    <ul>
                        {group.pages.map(({ href, title }) => (
                            <li key={href}>
                                <Link href={href} aria-current={path === href ? "page" : undefined} onClick={onOpen}>
                                    {path === href && (
                                        <svg viewBox="0 0 20 14" aria-hidden="true">
                                            <Ink d="M1,8 Q8,5 17,7 M12,2 Q15,5 18,7 Q14,9 11,13" tone="red" width={2.4} />
                                        </svg>
                                    )}
                                    {title}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </nav>
    );
}
