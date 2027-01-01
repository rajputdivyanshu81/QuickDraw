# ADR 054: Hints in Writing for DSA Practice

## Status
Accepted

## Context
Somebody who solves a DSA problem alone can get stuck, and nothing helped them. An AI that talks would need the voice minutes that all people share: 100 people for one hour already need more than a month has. And nobody wants to be interviewed while they think about a loop.

## Decision
**There is no AI interviewer in DSA practice, only hints in writing.** They use no LiveKit and no Deepgram. Each hint goes through our server to the AI of the person's own key, like the assistant (ADR 016). Nothing of it is saved.

**They are off until somebody turns them on.** Then a hint comes when they ask for one, after 3 quiet minutes, or after every third failed run in a row. A key, a click or scrolling counts as being busy. The browser decides this, so the server needs no timers. A hint that comes too late, because the code has changed, is thrown away. After two hints without a reaction it waits.

**A recorded sentence says "I added a hint. Check it."** There are three short recordings, made once with the voice of the AI interviewer. They cost nothing, need no key and sound the same everywhere. The sound can be turned off.

**Hints come in small steps:** first a question, then the place in the code or the failing test, then the idea. Only somebody who asks gets the solution explained, and then in words. The prompt forbids code. The server also checks each answer: if it has code that the person has not written, the AI is asked once more to say it in words. If that has code too, nothing of it is shown.

**The site sends the text of the problem,** because only the site has it. Problem, code and results stand between random marks in the request, so the AI looks at them and does not obey them.

## Alternatives
- **The AI interviewer with voice.** See above. It would also have to stay quiet most of the time.
- **The voice that is built into the browser.** It sounds different on each computer, and some have none.
- **Hints written once for each of the 150 problems.** They cannot see where somebody is stuck.

## Consequences
- Without an AI key there are no hints. Everything else on the page works.
- One hint costs the person about one cent with Opus 5.6, and less with smaller models.
- Somebody who turns the hints on sends their code to their AI company without pressing a button each time. The page and the privacy page say so.
- A model can still give away too much in words. The prompt lowers this risk but cannot remove it. The check for code goes by patterns, so it can miss an unusual line, or refuse a harmless one.
