import type { Question } from "@repo/common/interview";
import { CODE_LANGUAGE_INFO, isCodeLanguage } from "@repo/common/code";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { parseShape, type Shape } from "@/draw/shapes";
import { readSavedCode } from "./code-files";
import { formatDate, problemTitle } from "./interview-labels";
import { RUBRIC, levelName } from "./rubric";
import { sanitizeNotes } from "./sanitize-notes";

/** Draws shapes as a picture, or none when there is nothing to see. `missing` counts pasted pictures that could not be read. */
export type Paint = (shapes: Shape[]) => Promise<{ picture: string | null; missing: number }>;

type Json = Record<string, any>;
interface OpenRoom { view: Json; shapes: unknown[] }

const esc = (text: unknown) => String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const words = (text: unknown) => `<p class="words">${esc(text)}</p>`;
const code = (text: unknown) => `<pre>${esc(text)}</pre>`;
const list = (items: unknown[]) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
const part = (title: string, html: string) => (html ? `<h4>${esc(title)}</h4>${html}` : "");
const when = (iso: unknown) => (typeof iso === "string" && !Number.isNaN(Date.parse(iso)) ? formatDate(iso) : "");
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const facts = (all: [string, unknown][]) => {
    const known = all.filter(([, value]) => value !== null && value !== undefined && value !== "");
    return known.length ? `<dl>${known.map(([name, value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>` : "";
};
const entry = (title: unknown, about: unknown, html: string, id = "") =>
    `<article${id && ` id="${id}"`}><h3>${esc(title)}</h3>${about ? `<p class="about">${esc(about)}</p>` : ""}${html}</article>\n`;

const pushTo = <T,>(map: Map<number, T[]>, key: number, item: T) => {
    const known = map.get(key);
    if (known) known.push(item);
    else map.set(key, [item]);
};
/** A pasted picture is a very long text that nobody can read. */
const withoutLong = (_: string, value: unknown) =>
    typeof value === "string" && value.startsWith("data:") && value.length > 200 ? `${value.slice(0, 60)}… (${value.length} letters)` : value;

const dsaTitle = (id: string) => DSA_PROBLEMS.find((p) => p.id === id)?.title ?? id;
const language = (name: string) => (isCodeLanguage(name) ? CODE_LANGUAGE_INFO[name].label : name);

function review({ author, scores, summary, createdAt }: Json, title = author === "AI" ? "Feedback from the AI" : "Scorecard"): string {
    const rows = RUBRIC.flatMap(({ key, label }) => {
        const given = scores?.[key];
        const score = typeof given === "number" ? given : given?.score;
        if (!score) return [];
        const why = typeof given === "object" ? [given.citation && `“${given.citation}”`, given.comment].filter(Boolean).join(" ") : "";
        return [`<li><strong>${esc(label)}:</strong> ${esc(score)} of 4, ${esc(levelName(score))}${why && `<br>${esc(why)}`}</li>`];
    });
    return part(`${title}, ${when(createdAt)}`, `${rows.length ? `<ul>${rows.join("")}</ul>` : ""}${summary ? words(summary) : ""}` || "<p>Empty</p>");
}

const interviewFacts = ({ startsAt, startedAt, endedAt, cancelledAt }: Json) => facts([
    ["Planned for", when(startsAt)], ["Started", when(startedAt)], ["Ended", when(endedAt)], ["Cancelled", when(cancelledAt)],
]);

function question({ content, createdAt, updatedAt }: Json): string {
    const q = content as Partial<Question>;
    return entry(q.title || "Question without a title", [q.difficulty, `written ${when(createdAt)}`, `changed ${when(updatedAt)}`].filter(Boolean).join(", "), [
        q.description ? words(q.description) : "",
        part("Requirements", q.requirements?.length ? list(q.requirements) : ""),
        part("Constraints", q.constraints?.length ? list(q.constraints) : ""),
        part("Follow-up questions", q.followUps?.length ? list(q.followUps.map((f) => f.prompt + (f.lookFor ? ` (Look for: ${f.lookFor})` : ""))) : ""),
        part("Notes for interviewers", q.notes ? words(q.notes) : ""),
    ].join(""));
}

const submission = (s: Json) => entry(
    dsaTitle(s.problemId),
    `${language(s.language)}, ${when(s.createdAt)}, ${s.accepted ? "accepted" : "not accepted"}, ${s.passed} of ${s.total} tests passed`,
    code(s.code)
);

/** In this order in the file. Each gets its rows one by one, or all at once. */
const SIMPLE: Record<string, { title: string; row?: (row: any) => string; all?: (rows: any[]) => string }> = {
    teams: { title: "Teams", all: (rows) => list(rows.map((t) => `${t.name}, ${t.role === "ADMIN" ? "admin" : "member"} since ${when(t.joinedAt)}`)) },
    questions: { title: "Your own questions", row: question },
    interviewsAsCandidate: {
        title: "Interviews where you were the candidate",
        row: (i) => entry(i.title || "Interview", "", interviewFacts(i) + part("From your interviewer", i.candidateNotes ? words(i.candidateNotes) : "")
            + (i.reviews ?? []).map((r: Json) => review(r, "Feedback that was shared with you")).join("")),
    },
    scorecardsForOthers: { title: "Scorecards you wrote in interviews of others", row: (r) => entry(r.interview?.title || "Interview", "", review({ ...r, author: "HUMAN" })) },
    notesForOthers: { title: "Notes you wrote in interviews of others", row: (n) => entry(n.interview?.title || "Interview", when(n.updatedAt), words(n.body)) },
    practice: {
        title: "Practice problems you opened",
        all: (rows) => list(rows.map((p) => `${dsaTitle(p.problemId)}: ${p.solvedAt ? `solved ${when(p.solvedAt)}` : p.triedAt ? `tried ${when(p.triedAt)}` : "opened"}${p.language ? `, ${language(p.language)}` : ""}`)),
    },
    submissions: { title: "Answers you submitted", row: submission },
    practiceDays: { title: "Days you practised", all: (rows) => `<p>${rows.map((d) => esc(day(d))).join(" · ")}</p>` },
    voiceCalls: { title: "Calls with the AI interviewer this month", all: (rows) => list(rows.map((c) => `${when(c.startedAt)}: ${c.minutes} minutes`)) },
    payments: { title: "Old payments", all: (rows) => list(rows.map((p) => `${when(p.createdAt)}: ${p.amount}, ${p.status}, number ${p.txnId}`)) },
};
const ROOMS: Record<string, string> = {
    board: "Boards", interview: "Interviews you held", "practice round": "Practice rounds", "practice problem": "Code of practice problems",
};
/** Nobody has to name a board or an interview. */
const nameOfRoom = ({ kind, name, interview }: Json) => interview?.title || name || (kind === "interview" ? "Interview" : kind === "practice problem" ? "Practice" : "Untitled board");
const ORDER = [
    ...Object.values(ROOMS), "Empty boards", "Drawings on boards of others", "Chat messages you wrote",
    ...Object.values(SIMPLE).map(({ title }) => title), "Other data",
];

const STYLE = `
:root{color-scheme:light}*{box-sizing:border-box}
body{margin:0 auto;padding:2.5rem 1.25rem 5rem;max-width:58rem;background:#f7f9f3;color:#0e2a2f;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}
h1{font-size:2.2rem;line-height:1.15;margin:0 0 .5rem}h2{font-size:1.3rem;margin:1rem 0 .25rem}section>h2{font-size:1.6rem;margin:3.5rem 0 1rem;padding-top:1rem;border-top:3px solid #f0492e}
h3{font-size:1.15rem;margin:0}h4{font-size:1rem;margin:1.25rem 0 .25rem}
article{background:#fff;border:1px solid #c9d3cb;padding:1.25rem;margin:0 0 1.25rem}
.about,.note{color:#46605f;margin:.1rem 0 .75rem}.words{white-space:pre-wrap;margin:.5rem 0}
pre{white-space:pre-wrap;background:#eef2ea;padding:1rem;margin:.5rem 0;font:14px/1.5 ui-monospace,Consolas,monospace}
img,svg{max-width:100%;height:auto}.board{display:block;margin:.75rem 0;border:1px solid #c9d3cb}
dl{margin:.5rem 0}dl div{display:flex;gap:.75rem}dt{font-weight:600;min-width:7rem}dd{margin:0}ul{margin:.5rem 0;padding-left:1.25rem}
a{color:#a92c14}.saved{border-left:3px solid #c9d3cb;padding-left:1rem}
@media print{body{background:#fff;padding:0;max-width:none}article{border:0;border-bottom:1px solid #c9d3cb;padding:0 0 1rem}h2,h3,h4{break-after:avoid}.board{break-inside:avoid;max-height:22cm}}
`;
/** Nothing in the file may run or load anything, whatever somebody wrote on a board. */
const POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

/** Makes one web page that can be read, searched and printed without QuickDraw. Rows come in the order of the server. */
export function createDataFile(paint: Paint) {
    const chapters = new Map<string, { count: number; html: string[] }>();
    const add = (title: string, html: string, count = 1) => {
        const chapter = chapters.get(title) ?? { count: 0, html: [] };
        chapter.count += count;
        chapter.html.push(html);
        chapters.set(title, chapter);
    };
    const names = new Map<number, string>();
    /** Rooms of others have a name only while this person is in them. */
    const nameOf = (room: number) => names.get(room) ?? `A board of someone else (number ${room})`;
    const messages = new Map<number, Json[]>();
    const elsewhere = new Map<number, unknown[]>();
    const empty: string[] = [];
    const toc: string[] = [];
    let profile: Json | undefined;
    let open: OpenRoom | null = null;

    const boardOf = async (raw: unknown[]) => {
        const shapes: Shape[] = [], unread: unknown[] = [];
        for (const [i, saved] of raw.entries()) {
            // The oldest shapes have no id
            const shape = parseShape(saved, `row-${i}`);
            if (shape) shapes.push(shape);
            else if (saved) unread.push(saved);
        }
        let html = "";
        if (shapes.length) {
            const { picture, missing } = await paint(shapes).catch(() => ({ picture: null, missing: 0 }));
            if (picture) html += `<img class="board" alt="The board" src="${esc(picture)}">`;
            else {
                const texts = shapes.flatMap((s) => [("text" in s && s.text) || ("name" in s && s.name) || ("label" in s && s.label) || ""]).filter(Boolean);
                html += `<p class="note">This board could not be made into a picture.${texts.length ? " Its words:" : ""}</p>${texts.length ? list(texts) : ""}`;
            }
            if (missing) html += `<p class="note">${missing === 1 ? "One pasted picture" : `${missing} pasted pictures`} could not be read, so the drawing is not complete.</p>`;
            const linked = [...new Set(shapes.flatMap((s) => (s.type === "image" && s.data && !s.data.startsWith("data:image/") ? [s.data] : [])))];
            if (linked.length) {
                const links = linked.map((at) => `<li>${/^https?:\/\//i.test(at) ? `<a href="${esc(at)}" rel="noreferrer">${esc(at)}</a>` : esc(at)}</li>`);
                html += `<p class="note">These pictures are on other websites, so they are not in this file:</p><ul>${links.join("")}</ul>`;
            }
        }
        if (unread.length) html += `<p class="note">These parts of the drawing could not be shown:</p>${code(unread.map((part) => JSON.stringify(part, withoutLong)).join("\n"))}`;
        return html;
    };

    /** The rest of a large board comes later, so a room is written when the next thing starts. */
    const closeRoom = async () => {
        if (!open) return;
        const { view, shapes } = open;
        open = null;
        const { room, kind, name, createdAt, track, problem, interview, documentHtml, code: saved } = view;
        let files = "";
        if (saved) {
            try {
                files = readSavedCode(saved).map((file) => `<h4>${esc(file.name)}</h4>${code(file.text)}`).join("");
            } catch {
                files = `<p class="note">The code could not be read.</p>`;
            }
        }
        const notes = documentHtml ? sanitizeNotes(documentHtml, true) : "";
        const hasNotes = !!notes.replace(/<(?!img|svg)[^>]*>|&nbsp;/g, "").trim();
        const html = [
            interview ? interviewFacts(interview) : "",
            await boardOf(shapes),
            part("Notes", hasNotes ? `<div class="saved">${notes}</div>` : ""),
            files,
            part("For the candidate", interview?.candidateNotes ? words(interview.candidateNotes) : ""),
            part("Your private notes", (interview?.notes ?? []).filter(Boolean).map(words).join("")),
            ...(interview?.reviews ?? []).map((r: Json) => review(r)),
        ].join("");
        const problemName = track && problemTitle({ track, problemId: problem, question: null });
        // A practice round has no name of its own
        const title = interview?.title || (kind === "practice round" && problemName) || nameOfRoom(view);
        if (!html) return void empty.push(`${title}, made ${when(createdAt)}`);
        const chapter = ROOMS[kind] ?? ROOMS.board!;
        add(chapter, entry(title, [problemName !== title && problemName, `made ${when(createdAt)}`].filter(Boolean).join(", "), html, `room-${Number(room)}`));
        if (chapter === ROOMS.board) toc.push(`<li><a href="#room-${Number(room)}">${esc(title)}</a>, ${esc(when(createdAt))}</li>`);
    };

    return {
        async add(name: string, rows: any[]) {
            if (name === "moreShapes") {
                for (const { room, shapes } of rows) if (open?.view.room === room) open!.shapes.push(...shapes);
                return;
            }
            await closeRoom();
            if (name === "rooms") {
                for (const { shapes, ...view } of rows) {
                    await closeRoom();
                    names.set(view.room, nameOfRoom(view));
                    open = { view, shapes: [...shapes ?? []] };
                }
            } else if (name === "messages") {
                for (const row of rows) {
                    if (row.roomName) names.set(row.room, row.roomName);
                    pushTo(messages, row.room, row);
                }
            } else if (name === "drawingsOnOtherBoards") {
                for (const { room, roomName, shape } of rows) {
                    if (roomName) names.set(room, roomName);
                    pushTo(elsewhere, room, shape);
                }
            } else if (name === "profile") {
                profile = rows[0];
            } else if (rows.length) {
                const { title, row, all } = SIMPLE[name] ?? { title: "Other data", row: (r: unknown) => entry(name, "", code(JSON.stringify(r, null, 2))) };
                if (all) add(title, all(rows), rows.length);
                else for (const r of rows) add(title, row!(r));
            }
        },
        async finish(): Promise<Blob> {
            await closeRoom();
            if (empty.length) add("Empty boards", list(empty), empty.length);
            for (const [room, shapes] of elsewhere) add("Drawings on boards of others", entry(nameOf(room), "Only what you drew", await boardOf(shapes)));
            for (const [room, rows] of messages) {
                const said = rows.map((m) => `<li><small>${esc(when(m.createdAt))}</small><br><span class="words">${esc(m.message)}</span></li>`).join("");
                add("Chat messages you wrote", entry(nameOf(room), "", `<ul>${said}</ul>`), rows.length);
            }
            const found = ORDER.flatMap((title) => chapters.has(title) ? [{ title, id: `part-${ORDER.indexOf(title)}`, ...chapters.get(title)! }] : []);
            const pieces = [
                `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
                `<meta name="viewport" content="width=device-width,initial-scale=1"><title>My QuickDraw data</title><style>${STYLE}</style></head><body>\n`,
                `<header><h1>My QuickDraw data</h1><p class="about">Made ${esc(formatDate(new Date().toISOString()))}. This file works without the internet. To keep it as a PDF, print it and choose “Save as PDF”.</p>`,
                facts([["Name", profile?.name], ["Email", profile?.email], ["Other emails", profile?.otherEmails?.join(", ")]]),
                found.length ? `<nav><h4>In this file</h4><ul>${found.map(({ title, id, count }) => `<li><a href="#${id}">${esc(title)}</a> (${count})</li>`).join("")}</ul></nav>` : "<p>There is nothing else in your account.</p>",
                "</header>\n",
            ];
            for (const { title, id, html } of found) {
                pieces.push(`<section id="${id}"><h2>${esc(title)}</h2>\n`);
                if (title === ROOMS.board && toc.length > 3) pieces.push(`<ul>${toc.join("")}</ul>`);
                pieces.push(...html, "</section>\n");
            }
            pieces.push("</body></html>\n");
            // In pieces, because all of it can be too long for one text
            return new Blob(pieces, { type: "text/html" });
        },
    };
}
