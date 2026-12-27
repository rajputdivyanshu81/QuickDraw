# ADR 050: Drawings Survive a Database That Is Away

## Status
Accepted. Builds on ADR 033 and 038.

## Context
The drawing server saved each change once. If that failed, it wrote a line in its log, and that was all. The board of the person who drew it looked as if everything was fine, and after a reload the shape was gone. This happens in normal use: a hosted database that goes to sleep closes its connections, and every connection that the server still held lost one change.

## Decision
**The server tries again for up to a minute, but only when the database could not be reached.** The pauses grow from 0.2 to 3 seconds. A change with wrong data fails at once, as before. Coming into a room waits in the same way, because an error there closed the board.

**Changes of one shape are saved one after the other.** So an update never overtakes the new shape, and the last one wins. When the first gives up, those that wait behind it give up too. Of several waiting updates by one window only the newest is saved.

**A second try starts only after the first has ended.** A connection can hang for a minute and then go on. If we had stopped waiting, the old change could still be carried out then, over a newer one.

**A second try looks first if the shape is there.** The first may have worked although its answer got lost. Two servers can do this at the same moment, so it holds a lock in the database for this shape. The first try does none of that and is as fast as before.

**The browser keeps every change until the server says that it is saved.** It numbers its changes, and the server answers each number with `saved` or `save_failed`. What failed is sent again after 5 seconds. What was never answered goes to the next connection. All unsaved changes of one shape are kept as one. After 10 seconds the person reads: "Your last changes are not saved yet. Keep this tab open, we keep trying." Closing the tab then asks first.

**While the database is away, the text of all waiting changes together may be 32 MB.** Above that the server answers `save_failed` at once, because the browser still has them. The process needs more than that: when 100 windows sent 200 MB, it grew to about 500 MB, and to 1,100 MB before. This also starts when a change takes longer than 2 seconds, because a connection that hangs is no error for a long time. A tab from before is then not refused, because it would lose the change.

**A server that stops does not try again what a browser will bring to the next one.** Both would save it, and the older one could win. The time limits of ADR 038 stay.

**With several servers, each saved change says when it arrived.** A server that still holds an older change of that shape drops it.

**Old and new versions work together.** An old site sends no numbers and gets no answers, but the server tries again for it too. An old server does not say that it answers, and then the new site shows nothing and does not send again. Only a change that was never answered before the site came to an old server is sent once more. If it was saved after all, there are two rows, and erasing the shape erases both.

Measured on a laptop with a real PostgreSQL and five connections. Four windows drew, changed, erased and wrote in the chat:

| The database | Changes, about | Lost before | Lost now | Lost now, with a tab from before |
|---|---|---|---|---|
| closes its idle connections, then 40 shapes at once | 132 | 6 | 0 | 0 |
| closes all connections 10 times while people draw | 495 | 54 | 0 | 0 |
| saves, but its answer gets lost, 10 times | 253 | 40 | 0 | 0 |
| refuses connections for 5 seconds | 126 | 14 | 0 | 0 |
| refuses connections for 30 seconds | 394 | 195 | 0 | 0 |
| refuses connections for 90 seconds | 1043 | 843 | 0 | 353 |
| hangs for 5 seconds | 126 | 0 | 0 | 0 |
| hangs for 30 seconds | 396 | 163 | 0 | 0 |
| hangs for 90 seconds | 1045 | 665 | 0 | 273 |

Nothing was saved twice.

A drawing reaches the others as fast as before: half of them in 5 ms, on the same laptop.

## Alternatives
- **Only try again on the server.** Smaller, but a longer break, a full memory or a stop of the server would still lose work without a word.
- **Only the browser sends again.** Then every short break takes seconds, and old tabs lose as much as before.
- **A unique index on room and shape.** It would make double rows impossible, but old boards may have some already, and it needs a migration.
- **Keep unsaved changes in the browser's storage.** They would survive a closed tab, but could come back days later over newer work.

## Consequences
- Whoever closes the tab or leaves the board while the message is shown loses these changes.
- A change that waited replaces what somebody else did to the same shape meanwhile, as after a lost connection. Also a shape can come back when it was saved without an answer, and somebody else erased it before it was sent again.
- When a connection hangs without ever closing, its change waits until the system closes it. The person sees the message meanwhile. We only tried connections that went on after up to 90 seconds.
- A drawing whose first try hangs, and which its browser brings to another server, can still be saved twice. It is one shape on the board, and erasing it erases both rows.
- When two servers save changes of one shape within the same few milliseconds, the older one can still win (ADR 038).
- The notes beside the board try again after 5 seconds instead of at the next key. The steps and the pause of an interview are not tried again. The page asks the server after 8 seconds and then shows what is true, and the person presses the button once more.
