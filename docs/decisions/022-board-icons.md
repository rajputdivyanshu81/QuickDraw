# ADR 022: Icons on the Board

## Status
Accepted.

## Context
System design drawings are easier to read with icons for clients, servers, databases and services such as AWS or Kubernetes. The board only had boxes, text and uploaded pictures.

## Decision
**A panel with a search and categories.** `components/IconPanel.tsx` opens beside the board with the **Icons** button or the I key. A click adds an icon near the middle of the view, and a drag adds it anywhere. It stays available in call view, because candidates need it in a design round. It is closed for people who can only look.

**An icon is a new shape type that carries its own drawing.** `draw/icon.ts` holds the path, the label, the position and the size. It uses the same events as every other shape, so the servers and the database did not change. A board keeps its icons when the list changes later, and nobody has to load the list to see a board. `parseShape` checks the length and the characters of a path that comes from someone else.

**Icons have one colour, that of the pen.** So they can be read on light and dark boards, like everything else that is drawn.

**The list is a file made by a script.** `scripts/make-icons.mjs` takes logos from Simple Icons (CC0) and other symbols from Lucide (ISC), and writes `config/board-icons.json`. The file is large, so it loads when the panel first opens. To add an icon, add a line to the script and run it again.

## Alternatives
- **Save only the name of the icon.** Shapes would be smaller, but every board would need the list, and a renamed icon would disappear from old boards.
- **Insert icons as pictures.** They would keep one fixed colour and would be hard to see on the other theme.
- **The official AWS, Azure and Google Cloud sets.** They have many colours and their own terms of use.

## Consequences
- Services that Simple Icons does not have, such as Amazon SNS or Azure Cosmos DB, use a general symbol with the name of the service. It is not the official logo.
- An older copy of the site ignores icons, as it does with any shape type that it does not know.
- Arrows do not stick to icons. Moving an icon does not move an arrow that was drawn to it.
- In PowerPoint the icon is a picture and its label is text.
