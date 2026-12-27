# ADR 046: Load Tests

## Status
Accepted.

## Context
The settings in the chart say how many people one server carries and when a new one starts. So far these numbers are guesses. We also promise that nothing gets lost while servers come and go, and nobody had tried that with many people at once.

## Decision
**k6 plays people who use the site.** They draw, move and delete shapes, write code, leave and come back. The messages and how often they are sent come from the code of the site. How often people do something is a guess, and all guesses are in one file.

**One virtual user is a whole room.** Virtual users of k6 cannot talk to each other. Like this, one clock measures sending and receiving, and one list knows what everybody should have got. At the end of each visit it is compared with what is saved.

**One lost drawing makes a run fail.** Speed has limits with some room, and lost work has none.

**The scripts only run against addresses that somebody names.** This computer is always allowed, and the hosts of the live app never are.

**The test system gets another public key instead of a login that is switched off.** The scripts sign their own logins, and the servers check them as always. The file that brings the key stops a server whose database has a name that does not start with `load`.

**GitHub does not run them.** Its machines are small and never the same, so the times would say nothing. It only runs the small checks of the scripts themselves.

## Alternatives
- **Artillery or Locust.** Both can do it too. k6 is one program without packages, and stops by itself when a limit is crossed.
- **Load the real Yjs in k6.** It cannot load packages without a build step, and each person would hold a whole document. The few bytes that are needed are written by hand, and a check compares them with Yjs.
- **Real accounts at Clerk.** Thousands of accounts that somebody has to delete, and Clerk limits how fast they can log in.

## Consequences
- **What was tried.** All on one laptop, with two copies of each server and up to 200 people. This shows that the scripts work and what gets lost, but not how many people a server on AWS carries. The `steady` and `long` runs were never started.
- They found that a server that stopped lost the drawings of its last moment. That is fixed (ADR 038).
- The numbers in the chart stay guesses until the runs in `apps/load-tests/README.md` are done on AWS. With today's numbers there is room for 4,000 people on boards, so for 10,000 the chart needs more (ADR 049).
- Since ADR 049 the chart can give the test key to the servers of staging. Production refuses it.
- When the site sends something new or more often, `lib/habits.js` has to follow. Nothing checks that.
- When the live app moves to its own domain, this domain has to be added in `lib/address.js`.
