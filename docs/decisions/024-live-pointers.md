# ADR 024: Live Pointers

## Status
Accepted.

## Context
Two people on one board could not see where the other was looking. The laser shows a place, but only after you choose that tool.

## Decision
**A `pointer` event next to `laser_pointer`.** It carries a place on the board. The server adds the name and sends it to the other people in the room. It goes to nobody outside the room, it is not saved, and it is not kept while offline.

**Positions are sent only when someone can see them.** The server tells each browser how many other people are in the room (`room_people`), and a browser that is alone sends nothing. It is a number and not a list, so nobody learns more names than before. One person with two windows counts once and does not see their own pointer. A browser sends at most 20 positions a second, and always the last one.

**Pointers are elements above the board** (`draw/pointers.ts`), not drawn on it. A moving pointer does not draw the board again, and it cannot get into exported pictures or slides. The browser moves it smoothly between two positions.

**A pointer fades after 5 seconds of rest.** While someone uses the laser, their pointer is not shown. A button above the board hides the pointers of others. The browser remembers that choice. The button is there only while someone else is in the room.

## Alternatives
- **Draw them on the board like the laser.** The whole board would be drawn again up to 20 times a second for each person.
- **Use the shared state of the code editor (Yjs).** It is loaded only with the code editor, and most rooms never open it.

## Consequences
- Each person who moves the mouse costs one message for every other person, up to 20 times a second. This is fine for the small rooms we have. A room with very many people would need fewer positions.
- Hiding pointers does not stop your own from being sent.
- An older copy of the site ignores both events. The backend must be released before the site; until then no pointers are sent.
