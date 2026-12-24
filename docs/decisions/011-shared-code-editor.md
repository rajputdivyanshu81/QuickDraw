# ADR 011: Shared Code Editor

## Status
Accepted

## Context
Low-level design interviews need several people to write code in the same files at once. The notes editor polls and the last save wins, so it loses work. Running code was added later, on the DSA screen (ADR 021).

## Decision
- One Yjs document per room holds all its files. The layout is described in `packages/common/src/code.ts`. The browser uses CodeMirror 6 (`components/CodeEditor.tsx`).
- `lib/code-sync.ts` sends it over the room's existing WebSocket as `code_sync`, `code_update` and `code_awareness`. They pass the same access check as every other event. Edits are batched for 80 ms and cursors for 120 ms.
- The WebSocket server (`apps/ws-backend/src/code-rooms.ts`) keeps open rooms in memory. It saves to `CodeDocument` 2 seconds after typing stops, at least every 10 seconds while it continues, when the last person leaves, and on SIGTERM or SIGINT.
- Each update is tried on a second copy first. Updates that are broken, leave gaps, change the layout or take the room over 1 MB are refused with `code_error`, and the live copy is untouched.
- The server adds the starter file, only when a room has no saved row. Its bytes are always the same, so adding it twice merges into one file.
- A save only replaces the version last read. If another server saved in between, as can happen during a deploy, the two are merged.
- Code that cannot be read is never overwritten. The editor keeps retrying instead.

## Consequences
- **Pros**: Simultaneous and offline edits merge, and a bad message cannot damage saved code.
- **Cons**: Each open room is held twice in memory. A server crash can lose up to 10 seconds of edits, unless someone still has the room open and reconnects.
- People connected to different server processes do not see each other's edits live. Running more than one needs Redis (ADR 003).
- If two people change the language of an untouched starter file at the same moment, both new starters are inserted.
- `yjs` must not be imported in `packages/`. Node would load it a second time as an ES module.
- `ws-backend` uses TypeScript 5.8.3, because 5.7 rejects importing the yjs types from CommonJS.
