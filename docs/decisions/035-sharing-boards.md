# ADR 035: Sharing Boards

## Status
Accepted. Teams will build on it.

## Context
Every signed-in person could open an ordinary board by its number, and numbers count up. Nobody could show a board without letting others change it, and nobody could take somebody off a board.

## Decision
**A board has a secret link.** `Room.shareKey` is 32 random bytes. The site puts it after the `#`, takes it out of the address, and sends it in the body of `POST /rooms/:roomId/join`. So it is in no address path, query or request log. It is kept as it is and not as a hash, because the owner must be able to copy the link again.

**The link makes you a member.** `Room.linkAccess` says as what: `EDIT`, `VIEW`, or `NONE` for nobody new. From then on your role counts, `EDITOR` or `VIEWER`, and not the link. Opening a link never changes the role of a member. So the owner can give one person less or more, and a new link does not throw anybody out.

**Removing someone makes a new link**, in the same transaction. Otherwise they could walk back in.

**Old boards stay open.** Without a key, a board opens by its number as before. The Share window says so, and any change there gives the board a key. We did not close them for everybody, because links in old messages would stop working without warning.

**The servers decide.** `getRoomAccess` returns `canEdit`. The WebSocket server drops the work events of a viewer, and the HTTP server refuses their notes. The site only hides what would not work.

**A change counts at once.** The browser of the owner sends `sharing_changed`, and the server looks up everybody in the room with one query. If that message gets lost, the server finds out by itself: once a minute it checks the rooms where something happened. Quiet rooms are not checked, so that a forgotten tab does not keep the database awake.

**Company interviews and DSA practice are untouched.** They are `PRIVATE` and have their own rules. New HLD and LLD practice starts with `NONE`. People it is shared with see what a guest saw before: no hints, no model answer, no reviews.

## Alternatives
- **Check the key at every visit, without members.** Then nobody could be removed or changed alone, and My boards could not list shared boards.
- **Random numbers for rooms.** They would close all old links, and still give no way to only look or to remove someone.
- **Check every open room every minute.** Free databases sleep when nobody asks. One open tab would keep it running for days.

## Consequences
- Everyone needs an account, also to only look.
- If `sharing_changed` gets lost, someone who was removed still sees the board until the next check, which is within a minute after something happens there. If the database does not answer then, it takes until a check works.
- A person who knows the new link can come back after being removed. We do not keep a list of banned people.
- The link to a shared recording has its own key and still works without the board.
- The migration must run before the new servers start. A server with the old code ignores the key, and fails for people with the new roles.
