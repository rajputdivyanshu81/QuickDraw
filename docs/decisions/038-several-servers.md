# ADR 038: Several Copies of Each Server

## Status
Accepted. Carries out ADR 003 and replaces its plan. Builds on ADR 011, 033 and 035.

## Context
All live state was in the memory of one drawing server: who is in a room and in its call, cursors, open code and when a candidate's work locks. The limits of the API were counted in memory too. A second copy of either server would have split rooms in two and doubled every limit. Each message also looked at everybody who was connected, and not only at its room.

`Chat` had no index. Opening a board, and moving or erasing one shape, read the drawings of all boards.

## Decision
**Redis connects the copies, and only when `REDIS_URL` is set.** Without it there is one copy, as before, and nothing here runs. Redis never holds the only copy of anything: PostgreSQL does. So we use publish and subscribe, and store nothing there except the counts of limits and a mark for account deletion.

**A server listens only to the rooms its people have open.** It starts to listen before it reads from the database who may do what. Otherwise a change between the two would be missed. It stops three minutes after the last person left.

**Every server looks after its own people.** It hears from the others who is there, and works out for its own people what is new. A server repeats its list every 25 seconds in rooms that are open on another server too. One that says nothing for 70 seconds is forgotten, so a crash leaves nobody behind in a list. One that stops normally sends an empty list.

**Every server checks access itself.** "Someone was removed", "the interview is finished" and "this account was deleted" are sent to all, and each asks the database. In busy rooms everyone is checked again each minute in any case (ADR 035), now with the lock of the interview. So a lost message cannot leave a candidate working, or a removed person inside, for longer than that.

**After Redis was away, rooms on two servers connect again.** People go on drawing meanwhile, and it is saved, but the two halves of a room do not see each other. Browsers already reload the whole board when they reconnect, so the servers close these connections with code 1012, spread over three seconds. Rooms on one server notice nothing.

A server that was cut off tells all others since when, and in which rooms it has people or did something in that time. The others answer with the rooms where something happened on their side. Everyone remembers for an hour where they said something, so a drawing is found too when the person who made it has already left.

**A connection can hang without closing.** Both connections to Redis are asked every 10 seconds, and one that does not answer within 3 is replaced.

**A server that stops waits for what is on its way.** It closes all connections at once. A browser answers only after everything it sent before, so the server waits up to 8 seconds for these answers, then for drawings that are still being saved, and then saves the code. Everything together takes at most 24 seconds, because Render and Docker end a server after 30. Mostly it takes less than one. Before, the server ended as soon as the code was saved. On a connection with 60 ms each way, 2 or 3 drawings were lost at every stop, and now none in 40 stops. Browsers come back after 1 to 2 seconds, so that not everyone logs in at the same moment.

**Shared code is merged by Yjs, as it was during a deploy.** The server that got an edit from a browser saves it, within 10 seconds. The others take it over, and look 15 seconds later if it is in the database. If not, that server has died, and they save it. The browser cannot help here: it sees that the others have the edit, and does not send it again. When a server opens the code of a room, it asks the others for what is not saved yet. An edit whose predecessor is missing is never applied: the server asks for all of it.

**Long drawings do not go through Redis.** From 256 KB on, the message only says which row to read. What comes after it in the same room waits until it is read, or a picture could appear after it was erased.

**Limits are counted in Redis, or in memory while it does not answer.** Then somebody may get a little more than the limit. The other choice was to turn everybody away.

**`Chat.shapeId` holds the id of the shape**, with an index on room and shape. Rows from before stay without it and are found by their text, but only within their own room, which takes 4 ms. Filling them in the migration took 46 seconds for 300,000 drawings, and nobody could have drawn meanwhile. Now it takes under 4 seconds.

With 300,000 drawings on 2,000 boards, on a laptop:

| | Before | After |
|---|---|---|
| Open a board | 230 ms | 11 ms |
| Find a shape to move or erase it | 888 ms | 1.6 ms |

## Alternatives
- **Send everyone in a room to the same server.** No Redis for messages, but one big room could overload a server, and every release would have to move whole rooms.
- **Redis Streams, so that nothing is lost.** The board can be read from the database at any time, so a second history would only be more to look after.
- **Save snapshots of boards.** Planned at first. Each shape is one row that is overwritten, so there is no long history to skip. The missing index was the real cause.

## Consequences
- A server that crashes, or is ended without a warning, still loses the drawings of its last moment.
- When two people on different servers change the same shape within the same few milliseconds, each may see their own change until they reload. The database has one of the two.
- The migration must run before the new servers start.
- During a release, old copies do not know Redis. People on an old and a new copy do not see each other until the old one stops and they reconnect.
- A room is as fast as the slowest way through Redis. With one server nothing changes.
- When two servers count in memory because Redis is away, account deletion can run on both. Each step can be done twice (ADR 036).
- Redis carries drawings, names and code. It must not be reachable from outside, and the connection must be encrypted.
