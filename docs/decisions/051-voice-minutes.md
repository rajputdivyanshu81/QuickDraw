# ADR 051: Voice Minutes

## Status
Accepted. Adds to ADR 012 and 016.

## Context
The AI interviewer talks over LiveKit. A free LiveKit project has 5,000 minutes a month for all people together, and 100 people who talk for one hour need 6,000. When they are used up, LiveKit lets nobody in until the next month. It cannot limit one person, and all free projects of an account share the same minutes. On our side nothing had an end: a token was valid for six hours, and in an interview the AI could also be started before the start and after the finish.

The first version of this decision shared the minutes out. Whoever practised had 45 a day, and an interview had its round and 30 minutes more. It was never released. A round of practice can take 60 or 90 minutes, so the AI would have left in the middle of it, and an interview that takes longer than planned would have lost it too. An interviewer who leaves in the middle is worse than none.

## Decision
**Nobody has a limit.** There is none for a person, a day, a round or an interview. The AI stays until it is turned off, until **Finish**, or until everybody has left.

**Every call ends after 4 hours,** so that one that everybody forgot does not use up the month. Each start gets the whole time, also a reload, and the AI follows the newest one. Somebody who talks for that long without a reload hears a warning and a goodbye. They can start again at once, but the AI has forgotten the talk then.

**A long call works as well as a short one.** Two things got worse with every minute:
- LiveKit's loops kept each piece of sound until the call ended, about 800 MB an hour. The agent has its own `Promise.race` for that (`race.ts`).
- Each answer needs the whole talk. After a while one request alone was over the limit of a small AI key, and the AI never answered again. Now it leaves out the older half of the talk then, as often as the key needs it, and the refused question is asked again by itself. If no answer comes even then, the length was not the reason, and nothing is left out. With a Claude key, the part that the next request repeats is marked, so that it costs much less.

**In practice the app asks "Are you still there?" after 5 quiet minutes,** and leaves one minute later. Moving the mouse is an answer. In interviews it does not ask, because people think.

**We count the minutes, in the table `VoiceCall`.** It says who talked in which room and when, and nothing about what was said. `VOICE_MINUTES_PER_MONTH` says how many the LiveKit plan has. When they are used up, a start is refused with the day when new ones come, and an interviewer sees it already before the interview. Without the count, people would only see that a connection fails. Without the setting there is no limit. After the end of the month the rows are deleted.

**The count never ends a call.** People can come back into theirs after a reload, and into an interview that has begun, also when nothing is left. Then it is up to LiveKit.

**Practice cannot start any more when three quarters of the month are used up.** Somebody who practises can come back later. An interview has a date, and a candidate who waits.

**The browser says every minute that it is still there, and once more when it leaves.** The count grows with each sign. After 3 minutes without one, the server asks LiveKit if this person is still in the call. Only if they are not, the call counts as over. The first plan was to throw them out. But then a restart of our own server would have ended every interview that was running. Leaving out the signs is no way to get free minutes either, because being seen at LiveKit counts as a sign.

**The end is signed into the token, as a moment.** With a number of minutes, a second agent in the same call would start counting again. The agent says when two minutes are left, says goodbye, and closes the call. The browser gets the time that is left instead, because the clock of a computer can be wrong. The token is valid for 5 minutes, which only matters for joining.

**In an interview the AI can only be there between start and finish.** This is also true for interviewers. After the finish, the first browser that sends a sign makes the server close the call for everybody.

**An interview waits two minutes for somebody who reloads.** LiveKit closes a call 20 seconds after the last person left, and then the AI forgets everything and needs its key again.

**Tests need no minutes.** LiveKit's own server runs on a computer: on Windows its program from GitHub, elsewhere `docker compose up -d livekit`.

## Alternatives
- **A limit for each person and each day.** It shares the free minutes in a fair way. But it takes the AI away from people who are using it, to save minutes for people who may not come.
- **Our own LiveKit server.** Then there is no number of minutes at all. It needs a machine, a domain and open network ports, and somebody who looks after it. The code stays the same: only the three `LIVEKIT_*` settings change, and `VOICE_MINUTES_PER_MONTH` becomes empty. This is the next step when many people come.
- **People bring their own Deepgram or LiveKit account,** as they bring their AI key. This would remove the cost, but few people want to make three accounts to practise.
- **LiveKit's messages about who came and left (webhooks).** They are more exact than signs from the browser. But they need a public address, so they do not work on a computer at home, and one that gets lost would leave a call open.

## Consequences
- With the free plan one busy day can use up the month, and then nobody can talk to the AI until the next one. That is the price of having no limits. The way out is a larger plan or a server of our own.
- The free plan also has only 100 connections at the same time, and our agent is one of them in every call.
- LiveKit does not say whether our agent uses minutes too. We count only people. If a test call shows twice as many minutes at LiveKit, set `VOICE_MINUTES_PER_MONTH` to 2500.
- Deepgram costs more than LiveKit when many people talk. We do not count that, and nothing here holds it down.
- The longer a talk is, the more each answer costs on the key of the person. A free key with a small limit for each minute is not enough for a long interview, also when the AI gets less of the talk.
- Months are those of UTC. In India a new one starts at 5:30 in the morning.
- After an interview, a call with only one person left in it closes two minutes after they leave.
- Put this live in this order: the migration, every running agent, the API, the site. An old agent does not know when a call ends. The site then leaves at the end, but without a goodbye.
