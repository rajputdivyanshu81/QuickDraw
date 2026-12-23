# ADR 018: 3D Landing Page, With Dark and Light Themes

## Status
Accepted

## Context
The landing page was a flat board in purple and orange. We wanted a page that shows a running system in 3D, and a look shared with the interview pages. CodeSync (https://github.com/Akarshkushwaha/interview-platform) has such a page, and its README licenses it under MIT.

## Decision
**Adapt CodeSync's scene.** `components/landing/stage/` holds the simulation (`sim.ts`), the model (`world.ts`), the camera (`StageScene.tsx`) and the wrapper (`Stage.tsx`). The words, board, code sample, steps and tools around it are QuickDraw's. `THIRD_PARTY_NOTICES.md` keeps the licence notice, which has to stay in the repository.

**One scene for the whole page.** It stays pinned while the page scrolls over it. Every `[data-stop]` section is a camera stop, so these must have the same length and order: `STORY` in `Landing.tsx` (plus the headline and the ending), and `WIDE`, `TALL`, `GRADES` and `WORDS` in `StageScene.tsx`.

**Colours are tokens on `.qd`** in `landing.css`. A `data-grade` attribute swaps them for one section. The interview and settings pages use the same tokens.

**Themes.** `next-themes` sets `data-theme` on `<html>`. Dark is the default. Rooms and the interviewer's private window ignore it and stay dark, because their colours are fixed. Call view still has its own light mode.

## Consequences
- New dependencies: `three`, `@react-three/fiber`, `next-themes`. Three.js loads after the text, in its own file, and only on the landing page.
- Without WebGL the page shows a line drawing. With reduced motion it shows a still picture. Both use an ordinary layout.
- Rendering stops when the scene is off screen, and draws fewer pixels on slow machines.
- The drawable board moved from the headline to the first chapter, because it would block clicks on the scene.
