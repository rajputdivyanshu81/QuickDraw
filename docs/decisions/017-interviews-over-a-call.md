# ADR 017: Interviews Held Over Meet or Zoom, and a Practice Version

## Status
Accepted

## Context
The LLD workspace assumed that both people were inside QuickDraw. In a real round the candidate shares their screen on Meet or Zoom, the call carries the voice, and the interviewer watches. That showed problems:
- A candidate who opened the invite early could read the problem days before the interview, and could keep editing after it.
- Text was small and light on dark, which video compression makes hard to read.
- Private notes and the guide were in the same window as the board, so an interviewer could share them by mistake.
- Interviewers could not use their own questions.
- Someone practising alone got the same tools as an interviewer, without any help.

## Decision
**One product, two versions.** `Interview.mode` already says `company` or `solo`. They share the board, code, diagrams and timer. The server decides what each person may see.

**Fair start and finish**
- The server leaves the problem, its title, notes and code out of everything it sends a candidate until Start. This includes the shared notes and the voice token.
- Finish makes the candidate's board, code and notes read-only on both backends. Without Finish, that happens 24 hours after Start. Choosing a stage opens them again.
- 15 minutes after Finish the candidate cannot open the room any more. The wait lets them back in if their connection dropped, the same as for the video call. Without Finish the room closes 24 hours after Start. Someone still inside may stay. If their connection to the board drops after that time, the board closes, but a video call they are in goes on. The interview's page, with shared feedback and recordings, stays open to them.
- In practice, the model answer is refused until Finish.

**Screen sharing**
- Call view is on by default for candidates: light code and text, larger type and timer, a ring around the pointer, extras hidden.
- Interviewer tools can open in their own window at `/interviews/[roomId]/console`, so one person can have several live windows. The WebSocket server tracks windows, not people.

**Own questions**
- `InterviewQuestion` holds questions as JSON, private to their author. A draft may be incomplete. Only a finished question can be used.
- `Interview.setup` keeps the interview's own copy, with the round length, so later edits do not change a past interview. "Use again" copies it.

**Timer:** `Interview.pausedSeconds` holds the time left while paused. Resuming sets a new end time.

**Scores:** an interviewer sees other scorecards and notes only after saving their own. The owner sees all.

**Practice:** hints come from the answer notes, one at a time, and `Interview.cluesUsed` counts them for each stage.

**Class diagrams to code, and sequence diagrams from text**, are made in the browser without AI, so they work without a key.

## Consequences
- **Pros**: No early look at the problem. Work is easy to read in a call. Every candidate can get the same question.
- **Cons**: The migration must be applied before the new backends start, and the backends before the site.
- An interviewer who only watches the call cannot press Start. The candidate then uses the practice version.
- Hiding our AI assistant does not stop someone using another AI tool, and we do not claim it does.
- At the time of this decision code could not be run, only copied or downloaded. ADR 021 changed that.
- The choices come from interview guides and help pages of other tools, not from studies. They need a trial in real calls.
