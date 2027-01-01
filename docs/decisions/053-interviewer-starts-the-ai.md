# ADR 053: The Interviewer Starts the AI Interview

## Status
Accepted. Adds to ADR 012 and 016.

## Context
An interviewer could already turn the AI on. But then everybody had to find a button in the bar, and nothing said what was still missing, such as a key or a problem. The AI could not be paused when the interviewer wanted to talk. And it was not clear who hears whom when the video call runs beside it.

## Decision
**Only an interviewer turns the AI on, pauses it and turns it off.** The server checks this. A candidate can join, mute themselves and leave, and never sees a switch.

**One rule says when it runs:** it is on, the interview is between start and finish, and there is a problem, chosen or shown. The switch lists what is missing. Without a problem the server gives out no token, so nobody has to guess what the AI would talk about. When a shown problem is taken away later, the call goes on with the last one.

**The interviewer's browser joins by itself, the candidate joins with one click.** The interviewer's browser has to be in the call, because it brings the AI key (ADR 016). It only listens: its token gives it no microphone. We never turn on somebody's microphone without a click, so the candidate gets a card that says what the AI hears and gets. Only the window in which the interviewer started the AI joins by itself. Others get a button, because every listener uses up minutes.

**A pause is saved in the database** (`Interview.aiPaused`) and then written into the data of the LiveKit room. Every new token writes that data again, so a pause that was kept only there would end when the candidate reloads. While it is paused, no sound goes to speech recognition, but the voice minutes of the call run on. Turning the AI on or off ends a pause.

**Everybody is heard once.** People who are in our video call, or in Meet or Zoom, hear only the AI from the AI call. In our video call the AI uses the same microphone and is muted with it.

**A broken key is the interviewer's problem.** The candidate hears only that there is a technical problem and that they should go on with their interviewer. The interviewer's panel says what is wrong. The agent takes only the first key it gets, so the way out is to correct the key and turn the AI off and on.

## Alternatives
- **An AI interview without an interviewer.** It would need their key saved on our server, which ADR 016 rules out.
- **The candidate may turn it on.** Then they would choose who interviews them, with somebody else's key.
- **The AI hears the interviewer too.** It would have to know who is speaking and to whom, and speech recognition would cost twice as much. A pause is simpler, and everybody understands it.

## Consequences
- The interviewer's window has to stay in the call until the candidate is there. LiveKit closes an empty call after two minutes, and the key would be gone with it. After that the interviewer can stop listening, which saves about half of the minutes.
- The private window has no AI call of its own. A second one would throw out the first, because it is the same person. So it says where to look.
- The recording of the video call does not have the voice of the AI.
- With Meet or Zoom the AI only answers, because it cannot know who is talking there.
- Put this live in this order: the migration, the drawing server and every running agent, the API, the site.
