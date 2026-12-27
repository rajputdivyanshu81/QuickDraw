# When the database becomes too small

Two things are ready for the day when one PostgreSQL is not enough: a second, read-only **copy**, and the table of drawings (`Chat`) **in parts**.
Both are off, and nothing turns them on by itself. Why they are built like this is in [ADR 047](../decisions/047-read-copy-and-partitions.md).

## First: is it the database, and what is wrong with it?

Do the load tests in [apps/load-tests](../../apps/load-tests/README.md), and look at the database meanwhile. Try the cheap things first, from top to bottom.

| What you see | What helps |
|---|---|
| People wait for a free connection (alert about PgBouncer), and the processor of the database has time left | A larger `pgbouncer.poolSize`. No new database |
| The processor of the database is above 70% for long | A larger machine (`instance_class`). One line, and some minutes without a database |
| The disk reads all the time, and `partition-chat.ts` says that less than 99% came from memory | More memory, so also a larger machine. If pictures are still inside the drawings, move them to R2 first (ADR 042) |
| Downloads of people's data slow the others down | The copy, part 1 |
| `Chat` with its indexes is larger than the memory of the largest machine that you want to pay for (each GB holds about 3 million small drawings), or its automatic cleaning (autovacuum) takes hours and does not keep up | `Chat` in parts, part 2 |

## Part 1. The read-only copy

**It takes only the drawings of data downloads** (Settings > Your data). It costs as much as the database itself, so do not buy it to make boards open faster: they do not use it.

**Turn it on**

1. `infra/terraform`: `read_replica_count = 1` under `database`, plan, apply. The first time, the admin password moves from RDS into `quickdraw/<env>/database-admin`. Try that in staging before production.
2. Take the address from `terraform output platform`, `database.replica_hosts`. Set it as the parameter `databaseCopyHost` of the application `root` in Argo CD, next to `databaseHost`. The chart gets it as `database.copyHost`. Change `secretsRevision` in the values at the same time: without that, the API keeps running with the settings from before.
3. *You should see* the name `quickdraw_copy` in the settings of PgBouncer (`kubectl get configmap pgbouncer -n quickdraw -o yaml`), and `DATABASE_READ_URL` in the secret of `http-backend`.
4. Download your own data once. The log of the API must **not** say "The copy of the database is left alone".

Without Kubernetes: set `DATABASE_READ_URL` for `http-backend` to the address of any PostgreSQL that follows ours by streaming replication.

**Turn it off:** first empty `databaseCopyHost` and change `secretsRevision`, wait until the servers have started again, and then `read_replica_count = 0`. Nothing gets lost, because nothing is written there.

**When it breaks**, nobody has to do anything. The API asks the copy whether it has everything until now. If it does not say yes within 1.5 seconds, the main database answers, and the copy is left alone for 30 seconds. Only a copy that stops in the middle of an answer costs more: one download then takes up to 20 seconds longer.

**After you went back to a backup**, empty `database.copyHost` (and change `secretsRevision`) until there is a new copy. The old copy follows the old database.

## Part 2. `Chat` in parts

**With 700,000 drawings it made most things slower and only opening a board a little faster** (numbers in [ADR 047](../decisions/047-read-copy-and-partitions.md)). So do not do it early, just to be ready.

One script does it, and people go on drawing. It makes a second table in 16 parts next to the first. A trigger makes every change in both, so you can go back at any time without losing a drawing.

**Before**

- **Finish the moves first** ([logins](clerk-production.md), [servers](move-servers.md)). `move-user-ids.ts` stops at tables that it does not know, and the parts are such tables.
- **Deploy nothing that changes the table `Chat`** from step 2 until step 6. A new column would be in one table only, and then nobody could draw.
- Room on the disk: `Chat` with its indexes once more. The log of the changes is about three times as much. PostgreSQL deletes it again after a while, but keeps all of it as long as a read-only copy is behind. The first step says how large `Chat` is. RDS makes its disk larger by itself, but never smaller.
- Make a backup by hand (a snapshot).
- Do it all in staging first, with a copy of the real data.
- Use the user that owns the tables (`quickdraw_owner`) and the database itself, not PgBouncer. How to open a door to RDS is in [move-servers.md](move-servers.md), part 2, step 2.

**The steps.** Each is this command with another word at the end. In PowerShell, on one line:

```powershell
node packages/db/scripts/partition-chat.ts --database "postgresql://quickdraw_owner@127.0.0.1:15432/quickdraw"
```

| | At the end | What happens | How long, with 700,000 small drawings on a laptop, while people drew |
|---|---|---|---|
| 1 | nothing | Only looks. Says how large the table is, and which step comes next | |
| 2 | `--copy` | Makes the second table, copies everything in small steps, compares every row. Stop it with Ctrl+C whenever you like, and start it again | 3 minutes. While the disk was busy with other things and people drew twice as much: only 270,000 in 10 minutes |
| 3 | | Wait a day. Saving a drawing takes a little longer now, because it is saved twice | |
| 4 | `--switch` | Compares before and after, and in between the two tables change places | 4 to 5 seconds. Whoever drew meanwhile waited 0.1 seconds at most |
| 5 | | Open a board, draw, reload, delete a board. Look at the alerts. Wait some weeks | |
| 6 | `--clean` | Deletes the old table and the trigger. **After this there is no quick way back** | 3 seconds. Some people waited half a second |

*You should see* `THE SAME` after steps 2 and 4. If not, the step did not count: the script says what to do.

**Nobody should notice it.** A step that needs a whole table for itself gives up when it has waited half a second for it, lets everybody else through, and tries again up to 60 times. While `--copy` runs, whoever changes a drawing that is just being copied waits until its small step is over. The script aims at 0.2 seconds for a step, and the longest wait was 0.3 seconds. On a slow disk single steps took up to 0.9 seconds.

### Going back

| When | How | What is lost |
|---|---|---|
| Before `--switch` | `--clean` | Nothing |
| After `--switch` | `--back` (as fast as `--switch`), and then `--clean` | Nothing, also not what was drawn since |
| After `--clean` | Only by copying again, into a normal table. There is no script for that | |

### Afterwards

- **Never run `prisma migrate dev`, `migrate reset` or `db push` against this database.** They compare it with `schema.prisma`, find another primary key, and want to change it back. `migrate deploy`, which our servers use, does not compare and is fine.
- A migration for `Chat` works as before, because the names are the same. But `CREATE INDEX CONCURRENTLY` does not work for a table in parts.
- New databases, like yours at home, are made from the migrations and have one normal table. The code works with both.
- Then change the code too: in `apps/ws-backend/src/index.ts`, `chat.update` and `chat.findUnique` look for a drawing by its number alone, so PostgreSQL has to look in all 16 parts. With the room in `where` it looks in one.
