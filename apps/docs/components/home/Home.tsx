// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import { useEffect, useRef, useState } from "react";
import type { MenuGroup } from "@/lib/nav";
import { Navbar } from "../Navbar";
import { SearchForm } from "./SearchForm";
import { Sim } from "./stage/sim";
import { Stage, type StageMode } from "./stage/Stage";
import type { Grade } from "./stage/StageScene";
import { WhatHappens, type Happening } from "./WhatHappens";

export interface Chapter {
    id: string;
    title: string;
    body: React.ReactNode;
    exhibit: React.ReactNode;
    grade: Grade;
    /** Where the words are. Has to agree with WORDS and GRADES in StageScene. */
    side: "left" | "right" | "below";
}

/** Follows the page: 0 at the top, then 1, 2, 3… as each section reaches the middle of the screen. */
function usePlace(main: React.RefObject<HTMLElement | null>) {
    const place = useRef(0);
    useEffect(() => {
        const root = main.current;
        if (!root) return;
        let anchors: number[] = [0];
        const read = () => {
            const y = window.scrollY;
            let i = 0;
            while (i < anchors.length - 2 && y > anchors[i + 1]!) i++;
            const t = Math.min(1, Math.max(0, (y - anchors[i]!) / Math.max(1, anchors[i + 1]! - anchors[i]!)));
            // Rest at each stop, and arrive before the next words do, so nothing passes behind them.
            place.current = i + Math.min(1, Math.max(0, (t - 0.16) / 0.48));
        };
        const measure = () => {
            const limit = document.documentElement.scrollHeight - window.innerHeight;
            anchors = [...root.querySelectorAll<HTMLElement>("[data-stop]")].map((el, i) => {
                if (i === 0) return 0;
                const panel = el.querySelector("[data-panel]");
                const box = (panel ?? el).getBoundingClientRect();
                // Narrow screens hold the text low, with the model above it.
                const offset = panel && window.innerWidth < 1024 ? window.innerHeight * 0.42 : (window.innerHeight - box.height) / 2;
                return Math.min(limit, box.top + window.scrollY - offset);
            });
            read();
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(root);
        window.addEventListener("scroll", read, { passive: true });
        window.addEventListener("resize", measure);
        return () => {
            observer.disconnect();
            window.removeEventListener("scroll", read);
            window.removeEventListener("resize", measure);
        };
    }, [main]);
    return place;
}

export function Home({ menu, happenings, chapters, ending }: { menu: MenuGroup[]; happenings: Happening[]; chapters: Chapter[]; ending: React.ReactNode }) {
    const story = useRef<HTMLDivElement>(null);
    const place = usePlace(story);
    const [sim] = useState(() => new Sim());
    const [mode, setMode] = useState<StageMode>("pending");
    const [grade, setGrade] = useState<Grade>("theme");

    // Without the moving scene there is nothing to leave room for.
    const plain = mode === "still" || mode === "drawing";

    return (
        <>
            <Navbar grade={plain ? "theme" : grade} menu={menu} />
            <main id="content" tabIndex={-1}>
                <div ref={story} className={`qd-story ${plain ? "is-plain" : ""}`}>
                    {/* Pinned while the page moves over it. A still picture stays with the headline instead. */}
                    <div className="qd-stage-holder">
                        <Stage sim={sim} place={place} mode={mode} setMode={setMode} grade={grade} onGrade={setGrade} />
                    </div>

                    <div className="qd-story-text">
                        <section data-stop data-grade="theme" className="qd-hero" aria-labelledby="hero-title">
                            <h1 id="hero-title"><span>QuickDraw,</span> <span>explained.</span></h1>
                            <div className="qd-hero-foot">
                                <div className="qd-hero-card">
                                    <p>How to draw, call, practise and interview on QuickDraw. And how to run it yourself.</p>
                                    <SearchForm />
                                </div>
                                <WhatHappens sim={sim} list={happenings} />
                            </div>
                        </section>

                        {chapters.map(({ id, title, body, exhibit, grade, side }) => (
                            <section key={id} data-stop data-grade={grade} className={`qd-chapter is-${side}`} aria-labelledby={`${id}-title`}>
                                <div data-panel id={id} className="qd-chapter-panel">
                                    {/* The same colour as the page, so the words stay clear of whatever is behind them. */}
                                    <div className="qd-chapter-words">
                                        <h2 id={`${id}-title`}>{title}</h2>
                                        <p>{body}</p>
                                    </div>
                                    <div className="qd-chapter-exhibit">{exhibit}</div>
                                </div>
                            </section>
                        ))}

                        <section data-stop className="qd-ending" aria-labelledby="ending-title">
                            <div data-grade="theme" className="qd-ending-panel">
                                <h2 id="ending-title">Every page</h2>
                                <div>{ending}</div>
                            </div>
                        </section>
                    </div>
                </div>
            </main>
        </>
    );
}
