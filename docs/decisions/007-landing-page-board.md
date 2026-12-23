# ADR 007: Landing Page as a Drawable Board

## Status
Accepted

## Context
The landing page had 11 generic sections, omitted interview features (practice problems, AI voice interviewer, split view, timer) and made claims the code did not support. Low-level design (LLD) is also planned and should not require a redesign.

## Decision
- The landing page is a board visitors can draw on, followed by the whiteboard tools, one interview timeline, an HLD/LLD switch and a closing strip.
- The hero sketch is local only. It opens no socket and does not reuse `draw/index.ts`, which needs a room and token.
- `config/practice-tracks.ts` is the single source for HLD and LLD content. `status: "live" | "soon"` controls both the landing page and the practice modal.
- All room creation from the landing page goes through `hooks/useCreateRoom.ts`.

## Consequences
- **Pros**: Shorter page, copy that matches the product, and LLD changes happen in one config file.
- **Cons**: The hero has its own small drawing code, separate from the main engine.
- LLD is listed as live before its brief, interviewer prompt and code pane exist. Set its status to `soon` if the page ships first.
