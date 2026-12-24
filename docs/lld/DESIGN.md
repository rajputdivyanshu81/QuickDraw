# LLD interviews: design

## Context
The landing page already promises LLD: class diagrams, problems, an AI interviewer and code beside the diagram. None of it exists. Today an LLD problem opens a normal room with no brief, and the AI interviewer asks HLD questions. This plan designs the real feature.

**Decisions**
- Running code came later, on the DSA screen: [ADR 021](../decisions/021-running-code.md).
- Java, Python, C++ and TypeScript.
- Solo practice and live company interviews ship in the same release.
- Class box and connector tools, not text-to-diagram.

The working prompt is in `PROMPT.md`.

## What an LLD interview needs

| Stage (60 min) | What the candidate does | What QuickDraw provides |
|---|---|---|
| Clarify, 5 | Asks about scope | Brief with deliberate gaps |
| Entities, 10 | Lists classes and duties | Notes |
| Class diagram, 15 | Draws classes and relationships | Class boxes, connectors |
| Code, 20 | Writes the core classes | Shared editor, 4 languages |
| Extend, 10 | Handles a new requirement | Follow-up revealed by the interviewer or AI |
| Feedback | Learns what to improve | Rubric scores tied to their work |

**Rubric (1 to 4 each):** requirements, class design, relationships, SOLID and patterns, code quality, extensibility, communication. AI cannot score communication from text, so only a human fills that in.

## Design

**1. Rooms and access**
- `Room` gains `track`, `problemId` and `visibility` (`LINK` by default, so old rooms behave as now; `PRIVATE` for company interviews).
- `RoomMember`: owner, interviewer or candidate. `RoomInvite`: hashed, expiring token that grants a role.
- One `getRoomAccess(userId, room)` in `packages/db`, used by every room route in `http-backend`, the voice token route, and `ws-backend` on join **and** on every event.

**2. Class diagrams** (`draw/uml.ts`, used by `draw/index.ts`)
- `class` shape: kind (class, interface, abstract, enum), name, fields and methods as plain strings, position, width.
- `connector` shape: `fromId`, `toId`, relation (association, aggregation, composition, inheritance, implementation, dependency), end labels. Its position is worked out from the boxes, so it stays attached.
- Deleting a box also deletes its connectors, as a single undo step.
- They reuse the current shape events (`chat`, `update_shape`, `delete_shape`) and storage, so no new table.
- `lib/diagram-to-text.ts` turns a board into short text for the AI.

**3. Shared code** (CodeMirror 6 with Yjs)
- Two people can type at once without losing work, which the notes editor cannot do today: it polls every 2.5 seconds and the last save wins.
- New events `code_sync`, `code_update`, `code_awareness` on the existing socket, batched at the source. The server saves state to a `CodeDocument` row.
- Several files per room, a language picker and a starter file per language.

**4. Problems**
- Public briefs in `config/lld-problems.ts`. Entities, follow-ups and answer notes stay in `http-backend`.
- First eight: Parking Lot, Elevator, Splitwise, Vending Machine, Tic-Tac-Toe, Library, Movie Booking, Logger.
- `practice-tracks.ts` reads from this, as it already does for HLD.

**5. LLD workspace**
- `Canvas.tsx` split view gets left tabs: Brief, Notes, Code. The board stays on the right.
- A stage bar with a shared timer set by the server (`interview_stage`). The current `Timer.tsx` only runs in one browser.

**6. AI interviewer and review**
- The backend puts track and problem into the voice token, and `agent.ts` picks its HLD or LLD prompt from that.
- The browser sends the agent the latest diagram text and code, so it can ask about real classes.
- `POST /interviews/:roomId/review` scores the work against the rubric. Output is validated, rate limited and stored.

**7. Company interviews**
- Create a private interview, pick a problem, invite by link.
- Interviewer panel: private notes, follow-ups to reveal, stage control, scorecard.
- AI is off by default. If the interviewer turns it on, the candidate is told.
- Report page for interviewers: diagram, code, notes, scorecard. Candidates see only what is shared with them.

## Problems in today's code to fix on the way

| Problem | Why it matters here | Milestone |
|---|---|---|
| Any signed-in user can read or edit any room; IDs are sequential | Candidates could open each other's interviews | 1 |
| The voice token accepts any room name | Someone could listen in | 1 |
| Notes are saved and shown as raw HTML | A candidate could run code in an interviewer's browser | 1 |
| Pasted shapes are never sent to the room, and pasted lines get broken positions | Copying a class would show for one person only | 2 |
| Only the first 1,000 shapes load | Long interviews would lose their newest work | 2 |
| Migrations stop at Feb 2025 but the schema has moved on | A normal migration could try to reset the database | 1 |

## Milestones (one pull request each)
1. **Foundation:** access checks, new tables, notes sanitising, migration baseline, ADR 009.
2. **Class diagrams:** tools, connectors, editing, undo, PNG/PDF/PowerPoint export, paste fix.
3. **Shared code editor.**
4. **LLD workspace:** 33 problems, tabs, stages, shared timer.
5. **AI interviewer and review.** Solo practice is complete here.
6. **Company interviews:** invites, interviewer panel, scorecard, report.
7. **Release:** full walkthroughs, landing page and docs match reality.

Milestones 1 to 6 stay behind the LLD `status` setting. The page currently says LLD is live; `"soon"` is recommended until Milestone 7.

**Main files:** `packages/db/prisma/schema.prisma`, `packages/common/src/types.ts` (Zod message types), `apps/ws-backend/src/index.ts`, `apps/http-backend/src/index.ts`, `apps/ai-interviewer-agent/src/agent.ts`, and in the frontend `draw/index.ts`, `components/Canvas.tsx`, `Toolbar.tsx`, `DocumentEditor.tsx`, `VoiceInterviewer.tsx`, `hooks/useCreateRoom.ts`.

**New dependencies:** CodeMirror 6, Yjs, DOMPurify, and Vitest because the repo has no tests.

## Verification
- **Each milestone:** type-check, lint, build, and unit tests for access rules, connector geometry, diagram-to-text and message validation.
- **Solo walkthrough:** start Parking Lot, draw five connected classes, move one and see the lines follow, undo a delete, write Java, talk to the AI and hear it name a real class, get a review that cites the work, reload and find everything saved.
- **Company walkthrough (two accounts):** create a private interview, invite a candidate, type code at the same time, reveal a follow-up, score it, open the report.
- **Attack checks:** a third account is refused by HTTP, WebSocket and voice; the candidate's network traffic contains no notes, scores or answer keys; a script pasted into notes does not run.
- **Nothing broken:** an old room and an HLD problem still open and save.
- Signed-in walkthroughs and the voice test need real Clerk, LiveKit, Deepgram and Groq accounts.

## Interviews over a call, and practice

This part came later and changes some of the above. [ADR 017](../decisions/017-interviews-over-a-call.md) has the reasons.

| | Practice (`solo`) | Interviewer (`company`) |
|---|---|---|
| Problem | Visible at once | Hidden from the candidate until Start |
| Length | 45, 60, 90 minutes or no timer | 45, 60 or 90 minutes |
| When stuck | "I'm stuck" gives one hint at a time | The interviewer gives hints and records them |
| Private notes, guide | None. Model answer after Finish | Interviewers only, also in their own window |
| After Finish | Score yourself, read the answer, try again. Still editable | Candidate's work is read-only. Report and scorecards |

- **Questions:** built in (`packages/common`) or written by the user at `/interviews/questions`.
- **Release order:** the migration `20261224000000_add_interview_setup`, then `http-backend` and `ws-backend`, then the site.
