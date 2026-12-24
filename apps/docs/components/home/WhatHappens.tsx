"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { PageLink } from "@/lib/content";
import type { Action, Sim } from "./stage/sim";

export interface Happening {
    action: Action;
    name: string;
    /** The rest of the name, where there is room for it. */
    more?: string;
    text: string;
    link: PageLink;
}

/** What each thing in a room sets off. The model behind it plays the same thing. */
export function WhatHappens({ sim, list }: { sim: Sim; list: Happening[] }) {
    const [shown, setShown] = useState(list[0]!);
    return (
        <div className="qd-toy">
            <p className="qd-toy-head" id="what-happens">What happens when you…</p>
            <div className="qd-toy-buttons" role="group" aria-labelledby="what-happens">
                {list.map((each) => (
                    <button key={each.action} type="button" aria-pressed={each === shown} onClick={() => { setShown(each); sim.act(each.action); }}>
                        {each.name}{each.more && <span> {each.more}</span>}
                    </button>
                ))}
            </div>
            <div className="qd-toy-said">
                <p role="status">{shown.text}</p>
                <Link href={shown.link.href}>{shown.link.title} <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
        </div>
    );
}
