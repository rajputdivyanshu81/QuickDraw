# ADR 025: My Boards

## Status
Accepted.

## Context
A board could be opened only from its link. Someone who lost the link lost the board, and nobody could name or delete one.

## Decision
**A page `/boards` with the boards you made**, last used first, with search, rename and delete. `Room` gets a `title` and `lastOpenedAt`. Older boards have neither, so they show the name they were made with, if they have one, and stand at the end.

**Only the owner sees, renames or deletes a board.** To everyone else it answers "not found", so that the answer does not tell whether a board exists. Interviews are not in this list and cannot be deleted here. They have their own page.

**Only the owner opening a board changes its place in the list.** The room does not wait for this, and it still opens if saving the time fails.

**Deleting removes everything**: drawing, notes, code, chat and call recordings. The recordings go first, because without the rows nobody could find the files any more. While a recording is still being saved, the board cannot be deleted.

**People inside are told.** After the delete, the owner's browser sends `room_deleted`. The drawing server believes only its database: if the room still exists, nothing happens. If the message never arrives, the room closes the next time someone draws.

## Alternatives
- **Hide deleted boards and keep the data.** People expect that deleted means deleted.
- **Also list boards that others shared.** Visits to a shared link are not saved, and saving them would be a list of who was where.

## Consequences
- The list shows at most 500 boards. Older ones still open from their link.
- The migration only adds columns and an index. It must run before both backends are released, and they before the site.
