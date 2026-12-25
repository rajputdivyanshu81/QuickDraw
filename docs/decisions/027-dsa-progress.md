# ADR 027: DSA Problems Page and Progress

## Status
Accepted. ADR 030 changes which code a problem opens with.

## Context
The 150 DSA problems were only a menu inside a room. Nothing showed which ones you had solved, and choosing a problem again meant a new empty board.

## Decision
**A page `/problems`** with search, and filters for topic, difficulty and progress. `DsaProgress` has one row for each person and problem: the last Submit, the first Submit that passed, the language and the board.

**Submit saves, Run does not.** A Submit that passes every test marks the problem as solved. Any other result marks it as tried. Nothing takes "solved" away again. A Submit that never gave a result, because it was stopped or a service was down, is not saved. The save starts when the result is already on screen. If it fails, the result stays and a line below says that it was not saved.

**One rule for rooms: progress is saved in any room that has no interview, and always for the person who pressed Submit.** The site does not ask to save in an interview room, and the server refuses it as well. ~~The board is remembered only if it is their own, because the owner of another board can delete it or close it to them.~~ No board is remembered on Submit any more (ADR 030).

**A problem belongs to the board you used last for it.** (Replaced by the practice page in ADR 030.) Start makes a board with the name of the problem and remembers it at once, before any Submit. Continue opens it. Deleting a board empties the reference (`ON DELETE SET NULL`) and keeps the marks. The next Start makes a new board.

**Topics are kept apart from the problems** (`config/dsa/topics.ts`). A topic often names the technique, and the problems hold only what a candidate may read. So topics are on this page and never in a room.

**The server knows the ids of the problems** (`packages/common/src/dsa.ts`) and refuses all others, so nobody can fill the table. A test compares the ids with the texts on the site.

## Alternatives
- **Keep the marks in the browser.** They would be lost on another computer.
- **Run every test on the server, so that a mark is proof.** Python and TypeScript run in the browser because that is free and fast. A mark is for yourself.
- **Save every Submit.** This would allow a history, but nobody asked for one and the table would grow without a limit.

## Consequences
- A mark can be faked by calling the server. It must not be shown to interviewers as a result.
- A new problem needs its id in `packages/common/src/dsa.ts` and a topic. The tests fail without them.
- The migration only adds a table. It must run before the backend is released, and the backend before the site.
