# ADR 043: Moving the Logins and the Database

## Status
Accepted. The scripts are tested with pretend data on a local PostgreSQL. Nothing has been moved yet, and no real Clerk, Neon or RDS was used.

## Context
Two moves are ahead, and both touch everybody's data.

- **Logins.** We use the development instance of Clerk. Its production instance is empty, and everybody gets a new user id there. Our database knows people by that id.
- **Database.** It may go from Neon to RDS on AWS, and it must be able to come back.

## Decision
**We change the ids in our database once, with `packages/db/scripts/move-user-ids.ts`.** All relations to `User` follow a changed id by themselves (`ON UPDATE CASCADE`), so one update moves nearly everything. The script changes everything or nothing, counts all rows before and after, and can go back.

**It stops at whatever it does not know.** `user-id-places.ts` says of every text column whether our code writes user ids into it. A test fails when somebody adds a column and does not say it.

**The database moves with `pg_dump` and `pg_restore`, while QuickDraw is closed for about half an hour.** The old one is made read-only first. Afterwards every row, counter and index is compared. The way back is the same script with the addresses swapped.

**People run these scripts by hand, with a guide in `docs/runbooks`.** The scripts never read `DATABASE_URL` or an `.env` file, show the host, ask for the name of the database, and take no password on the command line. Without `--run`, changing ids only counts.

**Clerk first, then a quiet week, then the servers.** The other way round, the frozen copy would have the old ids and would be no way back.

**`LOGIN_SITES` names the sites whose logins count.** It is empty today, so nothing changes. With production keys it should name our own domain.

## Alternatives
- **Keep the old ids**, with the old id as `external_id` in Clerk and in the login token. No change in the database, but every login would depend on a setting in Clerk's dashboard, and new people would have another kind of id for ever.
- **A second column for the new id.** Every query would have to know both.
- **Logical replication** instead of a copy, for a move without closing. Our database is small, so a copy takes minutes. Replication does not copy counters, keeps the free Neon database awake, and RDS would have to be open to the internet for the way back.

## Consequences
- QuickDraw is closed twice, for about 45 and 30 to 60 minutes.
- Whoever adds a column with text has to say in `user-id-places.ts` what it holds, until the logins have moved.
- Both databases need the same major version of PostgreSQL, or the way back can fail.
- The old copies still have the data of people who delete their account meanwhile. The guides say when to delete them.
- The tests with a database do not run in CI. `packages/db/scripts/testing.ts` says how to run them.
