# ADR 010: Interview HTTP API

## Status
Proposed

## Context
Company interviews need private rooms, invites, notes and scorecards that never reach the candidate. The tables come from ADR 009.

## Decision
- All routes are in `apps/http-backend/src/interviews.ts`, under `/interviews`, keyed by room id. `getRoomAccess` gives the role and `canControlInterview` says whether it may run the interview.
- A `PRIVATE` room is a company interview and a `LINK` room is solo practice, because `Interview` has no column for it.
- Responses are built from explicit field lists. Candidate queries never load notes or unshared reviews.
- An invite link works once and only its SHA-256 hash is stored. Revoking deletes the row. Someone already in the interview keeps their role, and a candidate cannot become an interviewer.
- Editing a scorecard stops sharing it, so the candidate only sees a version someone chose to share.
- The AI interviewer is off until the owner or an interviewer turns it on. Everyone in the room can see whether it is on.

## Consequences
- **Pros**: One place decides what each role sees, and tests cover every role on every route.
- **Cons**: Changing a room's visibility would change its mode, so interview rooms must keep theirs.
- Solo rooms are as open as other link rooms (see ADR 009).
- The invite rate limit is held in memory, so each server process counts separately.
