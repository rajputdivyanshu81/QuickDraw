# ADR 014: Company Interview Screens

## Status
Proposed

## Context
ADR 010 added the interview API. Companies need pages to create, invite, score and share, and tools for the interviewer inside the room.

## Decision
- `lib/interviews-api.ts` is the only client for `/interviews`. It asks Clerk for a token on every request. The auth middleware answers 403 "Unauthorized" for an expired login, so that answer and 401 are retried once with a new token.
- **Invites**: links are `/invite#<token>`. `/invite` is public in `middleware.ts`, so the page can move the token into `sessionStorage` before sign-in and clear the address bar. Joining needs a click. Analytics drops everything after `#`.
- **Notes**: each edit is written to a draft in `localStorage` and removed once the server has that exact text. Before each save the client checks whether another tab or device changed the notes, and if so shows both versions.
- **Scorecards** are saved only with the button, because saving stops sharing. A draft is kept in the browser.
- **AI off**: if turning the AI off fails, the switch stays on with "Turn it off again", because the AI may still be in the call.
- `InterviewerPanel` shows nothing until the server confirms the role, and asks for notes and the guide only after that. It keeps key presses to itself, because the board's undo shortcut listens on the whole window.
- Rooms ask for the interview state every 15 seconds, since no socket event reports it.

## Consequences
- **Pros**: Typed notes survive failed saves, closed tabs and remounts.
- **Cons**: Unsaved notes and scorecards stay on that computer until they are saved. A reader with access to the browser profile could read them.
- The check for changed notes is made in the browser, so two saves in the same instant can still overwrite. A version check in the API would close that gap.
