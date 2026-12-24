# ADR 030: A Practice Page for DSA Problems

## Status
Accepted. Changes two rules of ADR 027.

## Context
A DSA problem opened in an interview-style room, with a drawing board, a call, a chat and a timer. The problem and the code shared one narrow panel. People who practise alone need the problem, an editor and the tests.

## Decision
**Every problem has a page, `/problems/<id>`.** The problem is on the left. The code is on the right, with the tests and the result below it. On a small screen one part shows at a time. The page has previous and next, in the order of the list, and the mark of the problem. It does not show the topic, which often names the technique.

**A room is still behind the page, and the page never mentions it.** The code is saved, synced and restored by the same parts as before. The first visit asks `POST /dsa/practice/:problemId`, which makes the room or finds it. A lock on the progress row makes two windows that open together get the same room.

**A practice room is `PRIVATE` and its slug begins with `practice-`.** Both together mark it, so no migration is needed. Only the server can make such a room: every other way to make an ordinary room gives `LINK`. My boards leaves these rooms out.

**A board from before stays a board.** If the problem belonged to an ordinary board, the first visit copies its code into the practice room. The board stays in My boards with its drawing, and old links open it. A board can hold several problems or other work, so it is not turned into a practice room.

**Submit never moves the code.** ADR 027 remembered the board of the last Submit. Now a Submit in any other room saves the mark and the answer (ADR 031), and Continue always opens the practice page.

**One file for each language.** Changing the language opens the code in that language, or its starter code. The page remembers the last language. Code copied from a board can belong to several problems, so the page opens only this problem's files. **Start again** asks first, then deletes the code in every language. The drawing and the mark stay.

**Code typed without a connection is kept in the browser**, and joined with the saved code the next time the problem is opened. Yjs joins the two, so newer code is not replaced. This also works for the back button and a closed tab, where a question before leaving would not be sure. Only practice does this, because its room belongs to one person.

**The scratchpad is the same drawing code with fewer tools.** It loads only when someone opens it, and its drawing is saved in the same room.

**The menu has two groups.** Practice holds the DSA problems and the HLD and LLD practice. Interviews holds the interviews, the schedule, the questions and the recordings. The pages of the open group are in a second line of plain links, so nothing has to pop up.

## Alternatives
- **Hide parts of the room.** The room already has many modes, and each one would need to know about practice.
- **A table for practice code.** It would need its own saving, syncing and limits, which rooms have.
- **A column that marks practice rooms.** Clearer to read, but it needs a migration and says nothing new.

## Consequences
- Opening a problem makes one small room, also when nothing is written.
- Practice rooms cannot be deleted one by one. Start again clears the code.
- A new way to make rooms must not give `PRIVATE` together with a `practice-` slug.
- The backend must be released before the site.
