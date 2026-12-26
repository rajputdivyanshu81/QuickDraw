# ADR 036: Deleting an Account, and a Copy of Your Data

## Status
Accepted.

## Context
Nobody could delete their account, and the privacy page said to ask on GitHub. An account is tied to much more than its own rows: boards that others have open, interviews with candidates, recordings at Stream, reminders at Brevo and the login at Clerk. None of these can be changed together in one step.

## Decision
**What goes and what stays.** Everything the person made goes: boards, practice, submissions, questions, chat messages, and interviews with their recordings. Planned interviews are cancelled first, in the same way as by hand, so candidates with an emailed invitation are told. Where the person was the candidate, the interviewer keeps the work and the scores, but the name, the address and the recordings go. If somebody else was booked for the same interview, their address and invitation stay. Drawings on boards of others stay without a name. So do scorecards the person wrote about others. Their private notes in interviews of others are deleted, because those were never meant for sharing.

**The user row stays, empty.** Drawings and scores point to it. It gets the name "Deleted account", a random address and a mark in the password field, which is not used with Clerk. So the database needs no change. The mark also has a second use: a login token lives for about a minute longer than the login, and `syncUser` would make the user again. Now it refuses.

**Every step can be done again, and the login goes last.** The order is: recordings, own rooms, interviews as a candidate, the rest with the user row, the name at Stream, the login. Recordings are first because Stream cannot delete a file that is not ready. All of them are checked before the first one is deleted, so usually nothing is gone then. If a step fails, the person presses the button again. Someone whose data is gone but whose login is not can still sign in, and can do only one thing: finish. If they never do, the daily job behind `POST /reminders/run` finishes it. The made-up address of such an account starts with `pending-`, which is how the job finds it.

**Short requests instead of a job.** One request works for about 15 seconds and answers `working` or `done`. The browser asks again. There is no queue to run and nothing that can be forgotten in the background.

**The row of the user is locked while the last rows go.** Whoever saves something for this person at the same moment waits, and is refused after that. Then we look for new rooms and rows once more, so an open window cannot keep the deletion from ending. A request that was let in before the deletion could still save something after that second look. So whatever makes a room, a question or a practice result calls `holdAccount` first in its transaction: it locks the user row for sharing and reads the mark. Either the deletion waits and finds the new row, or the request is refused.

**The drawing server asks the database at every connection.** After the deletion the browser tries to connect once. The server sees the mark, closes the windows of that person, and closes the deleted boards for everyone else. If the browser does not do this, the server finds out within a minute.

**The copy is one web page, made in the browser from small parts.** It was a JSON file first, and nobody could read that. Boards are pictures in it, code and notes are text, and it works offline and can be printed. It holds no scripts, and a content policy stops everything else from loading, because other people can write on a board. `lib/account-file.ts` makes it. The email address in it is the confirmed one of the login service, because `User.email` is made up when the login token has no address. Boards of others are named only while the person is in them. A kind of data it does not know yet is written as it is, and so is a part of a drawing that it cannot read. Pictures that are missing are named, so nothing gets lost silently. A very large board comes in several parts, the rest in `moreShapes`. Every part names its owner, so that two accounts in one browser cannot end up in one file. It has only what the person made or can see in the app. Private notes and scores that an interviewer did not share are not in it. Neither is the question of an interview, or the name of anyone else.

## Alternatives
- **Delete the user row.** Drawings on boards of others would go with it, or two tables would need an optional user.
- **Wait 30 days before deleting.** It protects against mistakes, but needs a job and one more state everywhere. Typing a word and showing the numbers first protects well enough.
- **Delete the login first.** If something fails after that, nobody can ask again.

## Consequences
- A recording that is not ready yet blocks the deletion for some minutes.
- Reminders that Brevo does not take back block the deletion too, until it answers again.
- Candidates who got no email from us are shown at the end, so that the person can tell them. A server that restarts halfway forgets those it found before.
- What others typed is not searched for the name, apart from the title and the notes for the candidate in the interview.
- Rounds, scores and questions of a team with other people in it stay there (ADR 037). A team where the person was alone goes. So does a round that only its candidate could take over, because nothing may stop a deletion.
- On the page a team has about the person, single parts of the name go from the notes too. In a title we only look for the full name, because "Will" can be any word there.
- Old payments stay with their amount and number, without a name.
- Recordings in interviews of others where the person was not the candidate stay until Stream deletes them after 14 days.
- A chat message or a drawing that is saved in the same moment as the deletion can stay, without a name.
- Every new WebSocket connection writes the user row once.
- A new table with something personal must be added to `account.ts` and `account-data.ts`, and whatever fills it should call `holdAccount`.
