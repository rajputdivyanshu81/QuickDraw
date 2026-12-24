# ADR 009: Room Access and LLD Interview Data

## Status
Accepted

## Context
Any signed-in user could read or edit any room by guessing its number, get a voice token for any call, and save notes that ran as HTML in other people's browsers. Private interviews cannot be built on that. The migration files had also fallen behind the live database.

## Decision
- `getRoomAccess` in `packages/db/src/access.ts` is the only place that decides who may enter a room. The HTTP room routes, the voice token route and the WebSocket server all use it.
- Rooms are `LINK` by default: any signed-in user with the link can enter and edit, as before. `PRIVATE` rooms admit only the owner and rows in `RoomMember`.
- The WebSocket server checks access on join and ignores every event for a room the connection was not let into. Messages are validated with `ClientMessageSchema` in `packages/common`.
- The server chooses the voice room name from the checked room id.
- Notes are sanitised with DOMPurify when shown. Anything removed disappears from the saved copy the next time that note is edited.
- New tables: `RoomMember`, `RoomInvite`, `Interview`, `InterviewNote`, `InterviewReview`, `CodeDocument`.

## Behaviour changes
- Opening an unknown room *number* shows an error instead of creating that room. Unknown *names* still create one.
- `GET /room/:slug` returns only `id` and `slug`, and only for link rooms.
- Old notes containing form fields, embedded pages (`<iframe>`) or `<style>` no longer show them.
- A `chat` WebSocket message must contain a shape with a valid id. Plain text is refused.

## Deploy order
The new code needs the new `Room` columns, so the database must be migrated first. From `packages/db`, against production:

1. `prisma migrate resolve --applied 20260710000000_baseline_existing_schema` (production already has these tables; running this migration there would fail)
2. `prisma migrate deploy`
3. Deploy both backends, then the frontend.

## Consequences
- **Pros**: One access rule to test, and private rooms are enforced on the server.
- **Cons**: Access is remembered for the life of a WebSocket connection. Removing a member or making a room private must also drop their open connections; Milestone 6 has to add this. Voice tokens already issued stay valid until they expire.
- Link rooms are still open to anyone signed in who guesses the number. Interviews must use `PRIVATE`.
