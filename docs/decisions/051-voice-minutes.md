# ADR 051: Limits for Voice Minutes

## Status
Accepted. Adds to ADR 012 and 016.

## Context
The AI interviewer talks over LiveKit. A free LiveKit project has 5,000 minutes a month for all people together, and 100 people who talk for one hour need 6,000. LiveKit cannot limit one person, and all free projects of an account share the same minutes. On our side nothing had a limit: a call had no longest time, and its token was valid for six hours. In an interview, the AI could also be started before the start and after the finish.

## Decision
**We count the minutes ourselves, in the table `VoiceCall`.** It says who talked in which room and when, and nothing about what was said. A call keeps its whole time free when it starts, and gives back what it did not use. All starts wait for each other on one lock in the database, so many at once cannot get past a limit. After the end of the month the rows are deleted.

**Practice gets 45 minutes a day for each person, and three quarters of the month for everybody.** Every day of the month gets an equal share of that. What nobody used goes to the days that are left. So one busy day cannot use up the month.

**Interviews can use everything that is left of 4,000 minutes.** The remaining 1,000 are for tests on the live site. The AI stays for the round and 30 minutes, or for 2 hours without a round. All people in one interview share one end. The first start takes at most half of what is left, because two people are in the call. So the candidate is not refused a minute after the interviewer came in.

**The end is signed into the token, as a moment.** Every room gets it now, also those that got nothing extra in ADR 012. With a number of minutes, a second agent in the same call would start counting again. The agent says when two minutes are left, says goodbye, and closes the call. The browser gets the time that is left instead, because the clock of a computer can be wrong. It leaves by itself at the end. The token is valid for 5 minutes, which only matters for joining.

**The browser says every minute that it is still there, and once more when it leaves.** After 3 minutes without a sign, the server asks LiveKit if this person is still in the call. Only if they are not, the call counts as over. The first plan was to throw them out. But then a restart of our own server would have ended every interview that was running. Leaving out the signs is no way to get free minutes either, because being seen at LiveKit counts as a sign.

**In an interview the AI can only be there between start and finish.** This is also true for interviewers. After the finish, the first browser that sends a sign makes the server close the call for everybody.

**An interview waits two minutes for somebody who reloads.** LiveKit closes a call 20 seconds after the last person left, and then the AI forgets everything and needs its key again.

**In practice the app asks "Are you still there?" after 5 quiet minutes,** and leaves one minute later. In interviews it does not, because people think.

**`VOICE_UNLIMITED_USERS` has people without these limits,** such as the owner of the site. Their calls also end after 2 hours. The value is set only on the server.

**Tests need no minutes.** LiveKit's own server runs on a computer: on Windows its program from GitHub, elsewhere `docker compose up -d livekit`.

## Alternatives
- **People bring their own Deepgram or LiveKit account,** as they bring their AI key. This would remove the cost, but few people want to make three accounts to practise. It stays possible.
- **LiveKit's messages about who came and left (webhooks).** They are more exact than signs from the browser. But they need a public address, so they do not work on a computer at home, and one that gets lost would keep minutes occupied.
- **Our own LiveKit server for everybody.** It has no limit on minutes. But it needs its own machine and open network ports.
- **One limit for the month and nothing else.** Then a single busy day would leave nothing for everybody else.

## Consequences
- LiveKit does not say whether our agent counts as a person too. We count only people. If a test call shows twice as many minutes at LiveKit, set `VOICE_MINUTES_PER_MONTH` to 2000.
- Days and months are those of UTC. In India a new day starts at 5:30 in the morning.
- When LiveKit does not answer, the minutes of a silent call stay occupied until its planned end.
- After an interview, a call with only one person left in it closes two minutes after they leave.
- Somebody who changes the program in their browser can still stay in a call without the AI for a while. It counts as theirs as long as it was started here.
- Put this live in this order: the migration, every running agent, the API, the site. An old agent does not know when a call ends. The site then leaves at the end, but without a goodbye.
- Deepgram costs more than LiveKit when many people talk. These limits hold that down too, but its price is not counted here.
