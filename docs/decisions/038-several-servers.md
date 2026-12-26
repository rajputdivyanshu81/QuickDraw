# ADR 038: Several Copies of Each Server

## Status
Accepted. Carries out ADR 003 and replaces its plan. Builds on ADR 011, 033 and 035.

## Context
All live state was in the memory of one drawing server: who is in a room and in its call, cursors, open code and when a candidate's work locks. The limits of the API were counted in memory too. A second copy of either server would have split rooms in two and doubled every limit. Each message also looked at everybody who was connected, and not only at its room.

`Chat` had no index. Opening a board, and moving or erasing one shape, read the drawings of all boards.

## Decision
**Redis connects the copies, and only when `REDIS_URL` is set.** Without it there is one copy, as before, and nothing here runs. Redis never holds the only copy of anything: PostgreSQL does. So we use publish and subscribe, and store nothing there except the counts of limits and a mark for account deletion.

**A server listens only to the rooms its people have open.** It starts to listen before it reads from the database who may do what. Otherwise a change between the two would be missed. It stops three minutes after the last person left.

**Every server looks after its own people.** It hears from the others who is there, and works out for its own people what is new. A server repeats its list every 25 seconds in rooms that are open on another server too. One that says nothing for 70 seconds is forgotten, so a crash leaves nobody behind in a list.

**Every server checks access itself.** "Someone was removed", "the interview is finished" and "this account was deleted" are sent to all, and each asks the database. In busy rooms everyone is checked again each minute in any case (ADR 035), now with the lock of the interview. So a lost message cannot leave a candidate working, or a removed person inside, for longer than that.

**After Redis was away, rooms on two servers connect again.** People go on drawing meanwhile, and it is saved, but the two halves of a room do not see each other. Browsers already reload the whole board when they reconnect, so the servers close these connections with code 1012, spread over three seconds. Rooms on one server notice nothing.

**Shared code is merged by Yjs, as it was during a deploy.** The server that got an edit from a browser saves it. The others only take it over. When a server opens the code of a room, it asks the others for what is not saved yet. An edit whose predecessor is missing is never applied: the server asks for all of it.

**Long drawings do not go through Redis.** From 256 KB on, the message only says which row to read.

**Limits are counted in Redis, or in memory while it does not answer.** Then somebody may get a little more than the limit. The other choice was to turn everybody away.

**`Chat.shapeId` holds the id of the shape**, with an index on room and shape. The migration fills it. Rows without it are still found by their text, because the old servers write some between the migration and the deploy.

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
- The migration must run before the new servers start.
- During a release, old copies do not know Redis. People on an old and a new copy do not see each other until the old one stops and they reconnect.
- A room is as fast as the slowest way through Redis. With one server nothing changes.
- When two servers count in memory because Redis is away, account deletion can run on both. Each step can be done twice (ADR 036).
- Redis carries drawings, names and code. It must not be reachable from outside, and the connection must be encrypted.
