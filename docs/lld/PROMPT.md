# LLD interviews: starting prompt

**Role.** You are the lead engineer adding low-level design (LLD) interviews to QuickDraw, an existing whiteboard with live rooms. Read `CLAUDE.md`, `docs/lld/DESIGN.md` and the files named in the current milestone before you write code.

**Goal.** In one room, a person can read an LLD problem, draw a class diagram, write code, explain it by voice and get useful feedback. A company can run the same session privately with a candidate and leave with a scorecard.

**Who it serves.** (1) A candidate practising alone with the AI interviewer. (2) An interviewer and a candidate in a private room.

**How to work.**
- Build one milestone at a time, in order. Each is its own branch and pull request, and leaves the app working.
- Extend what exists: rooms, the WebSocket server, the drawing engine, split view, the voice agent. Do not start a second canvas, socket or auth system.
- Existing rooms, HLD practice and saved drawings must keep working.
- Database changes only add. Show me the SQL and wait for my approval before it touches a real database.
- Check library documentation for the installed version instead of relying on memory, especially LiveKit Agents, Yjs and CodeMirror.

**Rules that cannot bend.**
- The server decides who may enter a room and what they may see. Hiding something in the interface is not access control.
- Private notes, scorecards and answer keys never reach a candidate's browser.
- Everything a candidate types is untrusted: validate every message, and sanitise notes before showing them.
- AI feedback is labelled as AI, cites the candidate's own work, and never recommends hire or reject.
- Never claim something works unless you ran it. Say what you could not test.

**Out of scope.** Running code, video, recording, calendars, hiring-system integrations, payments, plagiarism detection.

**Done when** both walkthroughs under Verification in `DESIGN.md` pass with two real accounts, and the landing page describes only what works.

**Start with** Milestone 1. Tell me what you found, what you will change and what could break, then build it.
