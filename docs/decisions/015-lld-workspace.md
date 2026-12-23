# ADR 015: LLD Workspace

## Status
Proposed

## Context
The board, code editor, brief, stages and AI interviewer were built separately. An LLD interview needs them in one room, and ordinary rooms must not change.

## Decision
- A room is an interview if `GET /interviews/:roomId` returns one. Everything in the workspace depends on that, so ordinary rooms and HLD practice keep their old layout.
- The left panel has Brief, Notes and Code tabs. It is hidden in the canvas-only view, not unmounted, so code keeps syncing and the AI keeps an up-to-date copy.
- The stage bar uses the end time from the server, corrected for each computer's clock. It replaces the local timer in interviews. Only the owner and interviewers can change the stage.
- `interview_state` on the socket says that something changed. The text of a follow-up is then loaded over HTTP, where the server decides who may read it.
- Starting an LLD problem creates a solo interview. The AI interviewer joins only when someone starts it. In a company interview it must also be switched on by the interviewer.
- Starter files nobody has edited are not sent to the AI.

## Consequences
- **Pros**: One layout for solo practice and company interviews, with no second board or socket.
- **Cons**: The layout needs a wide screen. On a phone the panels are best used one at a time.
- An interview room makes two extra HTTP requests when it opens, and another every 15 seconds. The first asks only for what the stage bar needs.
- The tab keeps the last interview it saw in `sessionStorage`, so a reload can lay out the room before the server answers. It affects only the layout. The server still checks every request.
- `syncUser` in `packages/db` saves a signed-in user at most once every 10 minutes per server process, instead of on every request.
