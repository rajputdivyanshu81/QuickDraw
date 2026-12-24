# QuickDraw docs

The website with the guides and the pages for developers: https://quick-draw-docs.vercel.app

```bash
pnpm --filter docs dev     # http://localhost:3006
pnpm --filter docs test    # the Markdown reader and the search
pnpm --filter docs build
```

It needs no settings, no database and no other app.

## Change a page

The text is in `content/`. The address of `content/board/icons.md` is `/docs/board/icons`. Each file starts with a title and a description:

```md
---
title: Icons
description: Find an icon and put it on the board.
---
```

To add a page, make the file and add its name to `lib/nav.ts`. This list is also the order of the menu and of the links to the next page.

Take every statement from the code. If a button, a limit or a route changes, change its page in the same pull request.

## What a page can hold

`lib/markdown.ts` reads these parts of Markdown and nothing else. Anything it does not know stops the build, and so does a link to a page or a heading that does not exist.

- `##` and `###` headings, paragraphs, tables
- Lists. A numbered list starts with `1.`. Indent what belongs to an item.
- `**bold**`, `` `code` ``, `[links](/docs/board#move-around)`, `<kbd>Ctrl</kbd>`
- Code between lines of ` ``` `. Words after the language become the title.
- Pictures from `public/` on a line of their own: `![What it shows](/images/room-call.png "A caption")`
- Notes that start with `> [!NOTE]`, `> [!TIP]` or `> [!WARNING]`

## Style

The colours, the fonts and the 3D scene are copied from the main site in `apps/excelidraw-frontend`, so change both together. `app/globals.css` has the colours, `app/site.css` what all pages share, `app/docs/docs.css` the articles and `app/home.css` the home page. Only the home page loads three.js.

The reasons are in [ADR 026](../../docs/decisions/026-docs-site.md).
