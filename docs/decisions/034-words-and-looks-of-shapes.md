# ADR 034: Words Inside Shapes, and Their Looks

## Status
Accepted.

## Context
To name a box, people put a loose text on top of it. The text stayed behind when the box moved. All shapes also had the same line, no fill, and one text size.

## Decision
**The words belong to the shape.** Rectangles and circles have an optional `label`, like arrows. It is always in the middle and breaks to fit. A move, a copy, an undo and a delete need nothing extra.

**A missing field means the usual look.** The fields are `fill`, `stroke`, `dash` and `textSize`. The usual value is never saved. Old boards need no change and look exactly the same, and the database stays as it is.

**A few fixed choices, not numbers.** Three widths and three sizes keep boards tidy, and every value from another person is easy to check. `draw/style.ts` is the only place that knows them, except for the PowerPoint export on the server.

**The fill is a light, see-through tint of the shape's own color.** It is readable on light and dark boards, and nothing below the shape disappears.

**While you drag a shape, changes by others to its words and look are kept.** Only the fields that dragging changes are yours. Before, this was so only for some shapes, and others lost the change.

**The bar with the looks waits until someone picks a tool or selects a shape.** A board opens clear.

## Alternatives
- **A text shape that is tied to the box.** It needs rules for moving, copying and deleting two shapes together, and a second message for each move.
- **Free colors and sizes.** More to choose, more to check, and colors that cannot be read in the other theme.

## Consequences
- Words that do not fit stick out above and below the shape. The shape does not grow by itself.
- A tab that still runs the old version does not show the words and looks, but keeps them when it moves a shape.
- A click without dragging no longer leaves a rectangle or circle that nobody can see.
