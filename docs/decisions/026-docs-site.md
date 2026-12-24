# ADR 026: The Docs Site

## Status
Accepted.

## Context
The docs site had a few pages that were written by hand as React components. Some of them described things the code does not do. There was no search, no page for people who only want to draw or to run an interview, and it looked like another product than the new main site.

## Decision
**Pages are Markdown files in `apps/docs/content`.** They are easy to change on GitHub, and each page has a link for that. All pages are made when the site is built.

**We read Markdown ourselves.** `lib/markdown.ts` is about 190 lines and knows only what our pages use. Anything else is an error. The build also stops at a link to a page or heading that does not exist, a missing picture, or a file that is not in the menu.

**Search needs no service.** The build writes `/search-index.json` with one entry for each heading. The browser loads it at the first search and looks through it there. Nobody else sees what people search for.

**It looks like the main site.** The colours, fonts, buttons, drawn lines and the pinned 3D scene are copied and adapted. On the docs home page the scene shows the real parts of QuickDraw, and each part opens its page. Articles are calm: the same style, but no moving background and no three.js.

## Alternatives
- **Mintlify**, which is set up in `docs/` on the main branch. It gives us a site quickly, but not this design, and its pages would be a second copy of the text.
- **MDX with a docs framework.** It would add many packages to learn and update. Our pages need text, tables and code.
- **A shared package for the style.** The two sites use different parts of it, and the main site changes often. We may still do this later.

## Consequences
- The copied style does not follow the main site by itself. A change of colours or fonts has to be made in both apps.
- The theme that someone chose on the main site does not come along, because the docs have another domain.
- Search finds words, their common endings and parts of words. It does not find other words for the same thing.
- The text can still be wrong. The build checks links, not facts.
