# ADR 013: Opt-in AI Interviewer and AI Review

## Status
Accepted

## Context
LLD rooms need their own voice interviewer and written feedback. When a person runs the interview, the AI must not be there unless they turn it on, and must leave when they turn it off. Voice tokens already given out cannot be taken back.

## Decision
**Voice**
- The backend signs `track`, `problemId`, `private` and `role` from the database into the voice token. Browsers can read these but not change them, so answer notes never go there. Solo HLD rooms and rooms with no track get the same token as before.
- `PRIVATE` rooms get a token only while `Interview.aiEnabled` is true. The backend also writes that permission into the LiveKit room's metadata, which only the server can change.
- The agent speaks in a private room only if that permission is there. It listens to the candidate, not to whoever joins first.
- `stopAiInterviewer(roomId)` closes the LiveKit room, which holds only the AI call. An old token can reopen it, but without the permission, so the agent closes it again.
- The browser sends the newest diagram and code to the agent as a LiveKit text stream. The agent adds it to each request and never saves it to the conversation.

**Review**
- `POST /interviews/:roomId/review` runs only when asked, and does not depend on `aiEnabled`.
- Private rooms: owner or interviewer. Solo rooms: owner only.
- A review is stored only if its form is valid, every citation is found in the submitted diagram or code, and it gives no hiring advice. There is one retry.
- Room notes are sent as background only. They are shared and can hold the problem text or an interviewer's words, so they cannot be cited.
- `codeQuality` is null when no code was sent, since a score would have nothing to cite.

**Untrusted text**
- Diagram, code and notes go in a user message between markers with a random code, so they cannot close their own section. This lowers the risk of prompt injection but cannot remove it. The checks above run on the server whatever the model says.

## Consequences
- **Pros**: Turning the AI off works even if a browser or an old token does not cooperate.
- **Cons**: The code that turns the AI off must save `aiEnabled: false` first, then call `stopAiInterviewer`, and tell the user if it throws. Starting the AI in a private room now needs LiveKit's server API to be reachable.
- The review reads the diagram and code sent by the person asking, not the saved room. The review rate limit is counted per server process.
