// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import DrawBoard from "./DrawBoard";
import { BoardSketch, PairCode, RoundSteps } from "./Exhibits";
import JoinForm from "./JoinForm";
import Navbar from "./Navbar";
import PracticeTracks from "./PracticeTracks";
import RoomTools from "./RoomTools";
import { Sim } from "./stage/sim";
import { Stage, type StageMode } from "./stage/Stage";
import type { Grade } from "./stage/StageScene";
import { Toy } from "./stage/Toy";

interface Chapter {
  id: string;
  title: string;
  body?: string;
  exhibit: React.ReactNode;
  grade: Grade;
  /** Where the words are. Has to agree with WORDS and GRADES in StageScene. */
  side: "left" | "right" | "below";
}

// The camera has one stop for the headline, one for each chapter and one for the ending.
const STORY: Chapter[] = [
  {
    id: "whiteboard",
    title: "A whiteboard for whatever is in your head",
    body: "Flowcharts, wireframes, lesson notes, a plan for the weekend. Open a room, share the link and draw on the same board at the same time.",
    exhibit: <DrawBoard />,
    grade: "red",
    side: "right",
  },
  {
    id: "interviews",
    title: "Then run the interview on it",
    body: "Open a problem, start the timer and draw the system together. Talk in the room, or share your screen on Meet or Zoom.",
    exhibit: <BoardSketch />,
    grade: "amber",
    side: "left",
  },
  {
    id: "code",
    title: "Open the code behind the boxes",
    body: "Turn a class diagram into Java, Python, C++ or TypeScript outlines and finish them in the same room. Then reveal a new requirement and see what has to change.",
    exhibit: <PairCode />,
    grade: "teal",
    side: "right",
  },
  {
    id: "round",
    title: "Forty-five minutes, start to finish",
    exhibit: <RoundSteps />,
    grade: "theme",
    side: "below",
  },
  {
    id: "practice",
    title: "Practise both rounds",
    body: "Pick a problem and a room opens with the brief already in it. Free, and as often as you like.",
    exhibit: <PracticeTracks />,
    grade: "amber",
    side: "left",
  },
  {
    id: "tools",
    title: "In every room",
    body: "The same tools whether you are planning a weekend or running an interview.",
    exhibit: <RoomTools />,
    grade: "red",
    side: "right",
  },
];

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

export default function Landing() {
  const story = useRef<HTMLDivElement>(null);
  const place = usePlace(story);
  const [sim] = useState(() => new Sim());
  const [mode, setMode] = useState<StageMode>("pending");
  const [grade, setGrade] = useState<Grade>("theme");
  const knock = useCallback((service: number) => sim.knock(service), [sim]);
  const burst = useCallback(() => sim.burst(), [sim]);

  // Without the moving scene there is nothing to leave room for.
  const plain = mode === "still" || mode === "drawing";

  return (
    <>
      <Navbar grade={plain ? "theme" : grade} />

      <main>
        <div ref={story} className={`qd-story ${plain ? "is-plain" : ""}`}>
          {/* Pinned while the page moves over it. A still picture stays with the headline instead. */}
          <div className="qd-stage-holder">
            <Stage sim={sim} place={place} mode={mode} setMode={setMode} grade={grade} onGrade={setGrade} onKnock={knock} onBurst={burst} />
          </div>

          <div className="qd-story-text">
            <section data-stop data-grade="theme" className="qd-hero" aria-labelledby="hero-title">
              <h1 id="hero-title">
                <span>
                  <span>Draw</span> <span>anything.</span>
                </span>{" "}
                <span>
                  <span>Defend</span> <span>everything.</span>
                </span>
              </h1>
              <div className="qd-hero-foot">
                <div className="qd-hero-card">
                  <p>A shared whiteboard for sketches and ideas, with everything a system design interview needs built in. Free to use.</p>
                  <JoinForm />
                </div>
                {!plain && (
                  <div className={`qd-hero-toy ${mode === "pending" ? "is-pending" : ""}`}>
                    <Toy sim={sim} onKnock={knock} onBurst={burst} />
                  </div>
                )}
              </div>
            </section>

            {STORY.map(({ id, title, body, exhibit, grade, side }) => (
              <section key={id} data-stop data-grade={grade} className={`qd-chapter is-${side}`} aria-labelledby={`${id}-title`}>
                <div data-panel id={id} className="qd-chapter-panel">
                  {/* The same colour as the page, so the words stay clear of whatever is behind them. */}
                  <div className="qd-chapter-words">
                    <h2 id={`${id}-title`}>{title}</h2>
                    {body && <p>{body}</p>}
                  </div>
                  <div className="qd-chapter-exhibit">{exhibit}</div>
                </div>
              </section>
            ))}

            <section data-stop className="qd-ending" aria-labelledby="ending-title">
              <div data-grade="theme" className="qd-ending-panel">
                <h2 id="ending-title">Fair to them, private to you</h2>
                <div>
                  <p>The problem stays hidden from the candidate until you press Start.</p>
                  <p>Your notes, hints and scores never reach the candidate.</p>
                  <p>When you finish, their work locks and the report is ready to print.</p>
                  <Link href="/interviews" className="qd-btn">Set up an interview</Link>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
