# ADR 023: Arrows That Stay Joined

## Status
Accepted.

## Context
Only the lines between class boxes stayed joined to what they connect. In a system design drawing, moving an icon left its arrows behind. The AI could not see what an arrow connects, because it was only two points.

## Decision
**An arrow can name the shapes at its ends.** `ArrowShape` has optional `fromId`, `toId` and `label` (`draw/arrow.ts`). Icons, rectangles, circles, class boxes, texts and pictures can be joined. Arrows from before have none of these fields and work as they did. The servers and the database did not change.

**The place of a joined end is worked out, not sent.** `aimArrows` moves joined ends to the edge of their shapes each time the board is drawn. Moving a shape sends that shape only, and every browser gets the same arrow. The points in the database are only where the arrow was when it was last changed.

**The end of the drag decides what is joined.** It is the smallest shape under that end. A text counts only when there is nothing else, because text in a box is its name. A shape around both ends is a frame, so it is left out. The shapes are marked while you drag. Holding Alt keeps an end loose.

**Deleting a shape does not delete its arrows.** The end stays where it was and becomes loose, in the same undo step, so undo joins it again. Lines between class boxes are still deleted with their box, because they mean nothing without it.

**The AI gets the arrows as text**, such as `Client -> Load Balancer (HTTPS)`. Only arrows that are joined at both ends are in it. A box takes its name from the text inside it. The assistant now gets this text, together with the class and sequence diagrams, with each question. The panel says so. Other people can write on the board too, so the server puts the text in the question, between marks with a random code, and never in the rules for the AI.

**A candidate in a company interview has no assistant.** Before, they had it when the interviewer turned the AI interviewer on. Now that it can read the design, it would do their work, and the switch only speaks of an AI that asks questions.

## Alternatives
- **Use the connectors of class diagrams for everything.** They have UML ends and disappear without their boxes, which is wrong for a simple arrow.
- **Send new points for each arrow when a shape moves.** This is many more messages, and two people who move both shapes at once would overwrite each other.
- **Join to fixed points on a shape.** It gives more control, but arrows then cross their own shape after a move.

## Consequences
- An older copy of the site draws a joined arrow at its last saved points until it is reloaded.
- Arrows are straight. Several arrows between the same two shapes lie side by side.
- Lines do not join. Someone who wants a loose line has one.
- If someone deletes a shape while another person joins an arrow to it, that end stays where it was.
