# ADR 013: Class Diagrams on the Board

## Status
Accepted

## Context
LLD interviews need class boxes and relationships that stay connected when boxes move. The board also lost work: only the oldest 1,000 rows loaded, one bad row blanked everything, and pasted shapes were never sent to the room.

## Decision
- Two new shapes, `class` and `connector`, use the existing `chat`, `update_shape` and `delete_shape` events and storage. There are no new tables or events.
- A connector stores only its two box ids. Its line, heads and labels are worked out in `draw/uml.ts`, which has no canvas code. Connectors whose box is missing are skipped everywhere.
- Connectors run from the child, implementer, user or whole to the parent, interface, used class or part. Drawing, toolbar hints and `lib/diagram-to-text.ts` all follow this.
- An undo step is a list of before/after changes (`draw/edits.ts`), so deleting a box with its connectors, a paste, or moving a group is one step.
- Shapes from storage or other people go through `parseShape`. Anything that could not be drawn is skipped.
- `GET /chats/:roomId` returns pages of 1,000 with `nextCursor`; the browser asks until there is none. A failure is now a 500, not an empty board.
- PowerPoint slides get lines, heads and text already placed by the browser, because a connector's box can be outside the captured area.

## Consequences
- **Pros**: Lines cannot come loose, geometry and undo are tested without a browser, and long sessions load in full.
- **Cons**: If someone adds a connector while another person deletes its box, an invisible connector row stays in the database. It comes back if the delete is undone.
- Connectors are straight lines and are not drawn while their boxes overlap.
- Saving a box sends only the parts that were changed, so two people can edit its fields and its methods at once. If both change the same part, the last save wins.
