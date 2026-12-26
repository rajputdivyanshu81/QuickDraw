# ADR 037: Teams and Candidates

## Status
Accepted. Builds on ADR 035 and 036.

## Context
An interview belonged to one person. A company with several interviewers had to send a link to each of them for every round, nobody saw all rounds of one candidate together, and good questions stayed with whoever wrote them.

## Decision
**A team is a list of people, with two roles.** An admin manages people, sees the results of every round and decides about candidates. A member interviews, adds candidates and uses the shared questions. Someone can be in several teams. Everything works without a team as before: `Interview.teamId`, `Interview.candidateId` and `InterviewQuestion.teamId` are optional, and the migration only adds things.

**People join with a link that works once**, for a week. As with interviews, the database keeps only a hash of it, and the site puts the token after the `#`. It is accepted in the body of a request, so it is in no log. Whoever is in the team already does not use it up.

**QuickDraw emails the link when an admin enters an address**, as ADR 029 does for candidates: in our own words, through Brevo, and within the same 20 emails a day for each person. The token is in the email only, and not in the answer to the admin. `TeamInvite.email` remembers whom we wrote to, so the page can show who has not joined and send it again. It is emptied when the link is used, and goes with the link after a week, by the daily job, or when that person deletes their account. Whether that person is in the team already is asked from the login service, because `User.email` is made up when the login token has no address. One team writes to the same address at most every 10 minutes. The older link stops once the new email went out. A link to copy is still there, and the only way on a server without email.

**A candidate is one page.** It has the name, the address, the position, notes, a status with who set it and when, and all rounds. A round that is planned for a candidate takes the address from the page. While a round is planned, the address changes in the plan of that round, because an invitation may have been sent to it.

**One rule for scores, in `resultsFor` in `packages/db/src/team-access.ts`.** Someone who was asked to interview in a round sees its scores after giving their own, also as an admin, and also when they took the round over from someone who left. Whoever planned a round sees its scores at any time, as the owner of an interview always could. Admins see all others. Other members see that the round exists and who interviewed, and nothing more. An answer that leaves out scores says why, so the page does not have to guess.

**Being in the team does not open a room.** Rooms still know only `RoomMember`. Planning a round puts the chosen interviewers into the room. So `getRoomAccess` did not change, and an admin who reads the scores of a round still cannot walk into it.

**The candidate learns nothing.** The team and the page are left out of everything that goes to a candidate. Someone in the team may apply for another job there. They do not see the page about themselves, which we know by their confirmed addresses and by the rooms where they are the candidate. They cannot be chosen as the interviewer either. If the login service does not answer, we refuse instead of guessing.

**Whoever leaves loses the rooms, and the team keeps the work.** `leaveTeam` gives their rounds and shared questions to an admin, never to the candidate of that round. That can be someone who is only booked by email, or was in another round of the same page, so it asks the login service whose addresses these are. This is outside the transaction, because it can be slow. If an address is new inside the transaction, nothing is written and we ask again. If only the candidate is left to take a round, nobody can leave before another person joins. Their scores stay with their name. A new owner who was an interviewer still has to score first. The reminders of a planned round are taken back from the email service and go to the new owner. The last admin cannot leave while others are there. If they delete their account, the member who is there longest becomes admin. When the last person leaves, the team and its candidates are deleted, and the rounds stay theirs. The request has to say that this is wanted, because the others may have left after the page was loaded.

**The row of the team is locked for changes that depend on who is in it**: joining, leaving, roles, links, planning a round, sharing a question. So nobody can be planned for a round while they are being removed. The role of an admin is read again after the lock. Changing the address in a plan does not wait for the team, because leaving a team waits for the interview, and both would wait forever. The limit of 20 teams locks the row of the person first, so two links at once cannot get past it.

## Alternatives
- **Let team members into every room of the team.** Simple, but then interviewers would see each other's rounds, and a wrong role would open live interviews.
- **A role between admin and member, for example for recruiters.** It can be added to the enum later if somebody needs it.
- **Keep questions with their writer and only show them to the team.** They would disappear when that person leaves, during a hiring round.
- **Email the chosen interviewers about each round.** The free email plan is small, and the candidates need it more.
- **Let only the invited address use the link.** Many people sign in with another address than the one others know. As with candidates, the link lets in one person, whoever opens it first.

## Consequences
- The migration must run before the new servers start.
- Interviewers get no email about a round. They see it under Interviews.
- A room that someone has open does not close at once after they were removed. The drawing server checks it within a minute after something happens there, and nothing leaks out of a quiet room (ADR 035).
- Deleting a candidate deletes the notes and the decision. The interviews stay with the people who were in them, and can no longer be found through a team page.
- When someone deletes their account, the pages about them as a candidate keep the rounds and the decision without the name and the address.
- **Use again** on a team round opens the plan page instead of making a room, because a candidate has to be chosen. A question somebody wrote has to be chosen again there.
- Rounds from before the team cannot be moved into it.
- Two people can write notes about one candidate at once. The site looks for changes before it saves and asks. Two saves in the same second can still replace each other.
