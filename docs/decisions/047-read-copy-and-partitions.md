# ADR 047: A Read-Only Copy of the Database, and Drawings in Parts

## Status
Accepted, and both are off. Builds on ADR 038 and 045. Both were tried on one laptop with real PostgreSQL 17, and neither on AWS.

## Context
For about 10,000 people online, one PostgreSQL may not be enough. Two things usually help then. A copy of the database answers questions that only read. And a table that has become too large is split into parts. Each of them can also break something:

- **A copy is always a little behind.** Whoever was removed from a board a moment ago is still in it there. Whoever draws and then reloads would not see what they drew.
- **`Chat` has one row for each shape** and grows the fastest. It cannot be split where it is, only copied, and people draw all the time.

## Decision
### The copy
**A question goes to the copy only when the code says so.** `fromCopy` in `packages/db/src/read-copy.ts` hands out a client that knows only the table of drawings. So `getRoomAccess` and the other checks do not compile with it. A test fails when another file starts to use it.

**The copy must have everything first.** The API asks the main database how far its log is, and then the copy whether it has got that far. This compares places in the log and not times, because the copy of a quiet database looks up to five minutes behind at RDS and misses nothing. So also with the copy nobody gets old data. It costs one very small question to each.

**When the copy is away, slow or behind, the main database answers.** The API waits 1.5 seconds at most, and then leaves the copy alone for 30 seconds. The same happens when the copy ends a question halfway, which PostgreSQL does when the question is in the way of new changes. If it stops in the middle of an answer without a word, one download waits 20 seconds.

**Tried with a real copy** (streaming replication on one laptop) and the real API. We drew a shape and downloaded at once, 150 times: nothing was missing. Without the comparison, 4 of these shapes were not in the copy yet. With a copy that was behind, the first download took 1.5 seconds, and the next ones were as fast as without a copy. A copy that was stopped cost nothing, and it was used again when it was back. Somebody who had just been removed from a board was still in it in the copy, and the API kept them out.

**One setting, `DATABASE_READ_URL`, only for the API.** In the cluster it goes through PgBouncer under a second name. The network rules and the certificate of the database fit already.

**Only one read moved: the drawings in the download of someone's own data.** It is by far the heaviest, up to 8 MB for each part. Whose boards they are is asked in the main database before. We looked at every read:

| Where | What is read | Copy? |
|---|---|---|
| `account-data.ts`, `drawings` | Sizes and texts of someone's own drawings | **Yes** |
| `account-data.ts`, the rest | Whose rooms, which names they may see, shared scores | No: decides what they may see. The rest is one row each |
| `packages/db`: `access`, `interview-access`, `team-access`, `user-sync` | Who may enter, what is locked, who was deleted | Never |
| API `index.ts`, `GET /chats` | A page of a board | No: people draw and reload, and it is loaded again after a lost connection |
| API `index.ts`, the rest | Notes, public boards by name | No: read after writing, or decides access |
| `rooms`, `questions`, `teams`, `candidates`, `interviews` | Lists and pages | No: people make or delete something and look at the list at once. Most also filter by who is a member |
| `dsa` | Progress, answers, their old ones | No: shown right after Submit. What is too old is deleted by it |
| `calls`, `ai-interviewer`, `review-routes`, `run-code` | Calls, recordings, whether the AI may help, who is in an interview | No: decides access |
| `account` | What goes with an account, and each step of deleting it | No: a missed row would stay for ever |
| `pictures`, daily run | Which rooms still exist | Never: a room that is missing in the copy would lose its pictures |
| `reminders`, `email-tasks`, `email` | What has to be sent, to whom not | No: an old plan would send a wrong email |
| Drawing server, `index` | Access again each minute, deleted rooms and accounts, stages, the row of a shape | Never: decides access, or was saved a moment ago |
| Drawing server, `code-rooms` | Shared code | No: another server saved it seconds ago |
| Worker | Nothing itself, it uses `reminders` and `email-tasks` | No |
| `packages/db/scripts` | Whole databases, by hand | No: they ask which one |

### Drawings in parts
**By hand, with a script and a guide.** `packages/db/scripts/partition-chat.ts` and `docs/runbooks/larger-database.md`. Nothing of it is in the migrations, because our servers run those by themselves. A test looks after that.

**By room, in 16 parts (`HASH ("roomId")`).** Opening a board, looking for a shape and deleting a board all name the room, so PostgreSQL looks in one part. By date or by number, one board would be in many parts. By person too, because many people draw on one board. Only a download of drawings on boards of others looks in all parts, and that is rare.

**The key becomes `("id", "roomId")`.** PostgreSQL wants the room in it. The counter still gives each number once, but the table does not check that any more. Not everything names the room: a shape that changes is found with its room, but saved by its number alone, and the same goes for long drawings from another server. With the number first, each part finds that quickly.

**Copied while people draw.** A trigger makes each change in both tables, in the same transaction. The rest is copied in small steps that hold on to their rows, so that nothing that is erased meanwhile comes back. Then every row is compared, and the tables change places. The trigger then works in the other direction, so going back loses nothing.

**`schema.prisma` stays as it is.** Prisma cannot describe a table in parts. We tried version 6.3: `migrate deploy` and `migrate status` see nothing unusual, and a later migration that adds a column and an index reaches all parts. But `migrate diff` wants to change the key back to `("id")`. `migrate dev` and `db push` start with the same comparison, so nobody may run them against this database. We did not try those two. `CREATE INDEX CONCURRENTLY` does not work for a table in parts.

### What it brings
**In parts, `Chat` is not faster at the size we tried, except for opening a board.** One laptop, PostgreSQL 17 with 128 MB of memory for itself, 780,000 small drawings on 6,000 boards. We asked one normal table and the 16 parts in turns, with four connections, so that whatever else the computer did slowed down both:

| | One table | 16 parts |
|---|---|---|
| Open a board | 2.4 ms | **1.7 ms** |
| Save a new shape | 1.6 ms | 1.6 ms |
| Change a shape, saved by its number alone as today | **3.2 ms** | 5.5 ms |
| Change a shape, if the code also named the room | **3.0 ms** | 3.6 ms |
| Download someone's drawings on boards of others | **4.4 ms** | 10.3 ms |

These are medians. The single table had just been written in one go, which is a small advantage for it. Deleting the shapes of a board gave no clear answer: the parts read fewer pages (258 instead of 304), but took longer in most tries.

Boards open faster because the drawings of one board lie closer together: PostgreSQL reads 75 pages instead of 103. To change a shape by its number alone it reads 37 instead of 8.

**So it is not worth it now.** PostgreSQL itself advises to split a table when it is larger than the memory of the server. We did not measure that point. Our small drawings need about 350 MB for a million with their indexes, so each GB of memory holds about 3 million. The other sign is that the automatic cleaning of the table takes hours and does not keep up: it cleans each part on its own.

**Moving works while people draw.** With 200 questions a second, copying 700,000 drawings took under 3 minutes in two starts: we stopped it near the end, because our disk was getting full, and started it again. On a busy disk and with 400 questions a second it was far slower, and had 270,000 after 10 minutes. There, back and there again took 4 to 5 seconds each, and nobody waited longer than 0.1 seconds. Deleting the old table made some people wait half a second. Every shape that was reported as saved was in the table afterwards (5,894 of 5,894 while it went there, back and there again).

## Alternatives
- **`@prisma/extension-read-replicas`.** We read its code. It sends every `find`, `count` and `aggregate` outside of a transaction to a copy, so also `getRoomAccess`, and one has to remember `$primary()` everywhere. Questions in SQL stay on the main database, and one of our two heavy ones is in SQL. It does not know how far behind the copy is, and does not go back to the main database when the copy is away. Its version 0.5 needs Prisma 7, 0.4.1 needs 6.5, and we have 6.3.
- **Open boards from the copy.** Because the copy must have everything first, this would be right. But each opening would wait for the copy, and the rule for now is that nothing moves that people read right after they saved it. If the load tests show that opening boards fills the database, this is the next thing to try, and the only one that takes much off it.
- **Several copies.** Terraform can make three, and we use one. One download would have to stay on one copy.
- **Take the old table as the first part**, by number of the room, and put only new rooms into new parts. Hardly anything is copied. But the large part stays large, and somebody has to make a new part in time for ever, or nobody can make a board.
- **Close QuickDraw and copy.** Simpler, but the time grows with the table, and it is only worth it when the table is large.
- **Sharding**, several databases with some of the rooms each. We did not build it, and it would break a lot. A person's boards, teams and interviews would be in different databases, so lists, downloads and "delete my account" would have to ask all of them, and could stop halfway. Relations between tables would no longer be checked by the database, and leaving a team or handing over a round is one transaction today. The numbers of rooms and shapes come from one counter. A larger machine is far cheaper for a long time.

## Consequences
- **The copy takes little off the database today.** It costs as much as the database, so it is not worth it for downloads alone. What is there now is a safe way to use one.
- When the copy answers, it has everything. So whoever adds a read there does not have to think about old data, but about access, and has to change the test on purpose.
- When a read fails on the copy, it runs once more on the main database. It must not change anything.
- **What was not tried:** RDS, and PgBouncer with two names. The tests in the repository use made-up answers of a copy, the try with a real one was done once by hand.
- While there are two tables, each change is saved twice, and no migration may change `Chat`.
- Sums and counts over all drawings look in all parts. We have none in the product.
