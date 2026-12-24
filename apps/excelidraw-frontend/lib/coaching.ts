import type { InterviewStage } from "@repo/common/types";

type Coaching = Record<Exclude<InterviewStage, "DONE">, readonly string[]>;

const LLD: Coaching = {
    CLARIFY: [
        "Ask who uses it, what is in scope and what is not. Then write that in the notes.",
        "You are alone, so answer your own questions with a sensible assumption and write it down.",
        "Do not draw yet. Designing before the scope is agreed is the most common mistake.",
    ],
    ENTITIES: [
        "Say in one sentence what each class is responsible for. If you need the word \"and\", split it.",
        "Leave out classes that would only hold data nobody uses.",
    ],
    DIAGRAM: [
        "Draw the classes, then connect them. Say out loud why each line is there.",
        "Walk one scenario through your design, step by step. A sequence diagram helps here.",
        "Add an interface only where something is likely to change.",
    ],
    CODE: [
        "Start with From diagram in the Code tab, then write the one or two methods that matter most.",
        "Say what happens when it fails, and when two people do it at the same moment.",
        "Read your code once with a real example before you move on.",
    ],
    EXTEND: [
        "Reveal a new requirement, then say what changes and what stays as it is.",
        "If a small request changes many classes, say why, and what you would do differently.",
    ],
};

const HLD: Coaching = {
    CLARIFY: LLD.CLARIFY,
    ENTITIES: [
        "List the main services, the data each one owns and the APIs between them.",
        "Estimate the traffic and storage first, because they decide the rest.",
    ],
    DIAGRAM: [
        "Follow one request from the user to the database and back.",
        "Say what each box does, and why it is separate.",
    ],
    CODE: [
        "Pick the hardest part and go deep: the data model, the busiest path or the most likely failure.",
        "Compare two options and say what you give up with each.",
    ],
    EXTEND: ["Imagine ten times the traffic, or a whole region going down. What breaks first?"],
};

/** What a good candidate does now. Shown while practising alone. */
export const coachingFor = (track: "HLD" | "LLD" | null, stage: InterviewStage): readonly string[] =>
    stage === "DONE" ? [] : (track === "HLD" ? HLD : LLD)[stage];
