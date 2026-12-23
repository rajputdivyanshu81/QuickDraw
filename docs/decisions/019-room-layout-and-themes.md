# ADR 019: Room Layout and Themes

## Status
Accepted

## Context
Room controls floated over the board. They covered the drawing, and on small screens each other. After ADR 018 the room was also the only place that still had the old colours and ignored the chosen theme.

## Decision
**Controls sit beside the board, not on it.** A rail at the left holds what concerns the room: views, chat, voice, timer, sharing and theme. A bar above the board holds undo, zoom, board colour, export and the side panels. The tools have a column of their own. Only menus, editors and notices open over the board.

**One side panel at a time.** Chat, slides, the assistant and the interviewer tools share the right edge. A closed panel is hidden, not removed, so nothing typed in it is lost. Below 1280 px it lies over the board.

**Notices share one place.** `Notice` puts its message in `NoticeArea`, one below another, so none covers another.

**Colours are tokens in `globals.css`**, for every page. Rooms use the `rm-` classes there. Call view sets `data-theme="light"` on `#room`, whatever the person chose, because a shared screen is easier to read in light.

**Ink follows the board.** A shape keeps the colour it was saved with. `inkOn()` in `draw/ink.ts` picks a readable version for the board it is drawn on, so black ink is light on a dark board. Exports and slides are on white unless the person picked a board colour.

**Saved notes are styled by element.** Older notes contain classes of the old theme. `.notes` in `globals.css` overrides their colours, and what is saved does not change.

## Consequences
- The rail, tools and bar always take 152 px at the left and 49 px above the board.
- Two people in one room can see different colours for the same drawing.
- A new ink needs an entry in `INKS` with a colour for light and for dark boards. `ink.test.ts` checks that both are readable.
- A new control belongs in the rail, the bar or a side panel, not over the board.
