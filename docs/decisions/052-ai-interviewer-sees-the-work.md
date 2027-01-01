# ADR 052: The AI Interviewer Sees the Work

## Status
Accepted. Changes ADR 012: every room gets the work and the topic now, not only rooms with a track.

## Context
The AI interviewer only heard the person. In a design round (HLD) it got nothing else, and in LLD rooms it got the code and those arrows that join two shapes. So it could not ask "why did you put a cache there?". It also held a system design interview when the interviewer showed a coding problem.

## Decision
**The browser sends the work as words, in every room.** That is the board, the code, the notes, the problem and the stage. It sends the newest state at most every 3 seconds, and only when something changed. In an interview only the candidate's browser sends it. As before, the agent adds it to each request between random marks and never keeps it in the conversation. All together it has at most 16,000 characters. Without a chosen question the agent leaves the stage out, because the stages of the room are those of a design round and do not fit a DSA problem.

**The board gets a second description, `boardToText`.** It first says what words cannot show, for example "2 freehand strokes". Then come the arrows, also loose ones that almost touch a shape, and then every shape that nothing is joined to. The older `diagramToText` stays as it is, because AI feedback checks its quotes against it.

**The server decides what the interview is about.** It writes the round and the problem into the data of the LiveKit room, which only the server can change, and writes them again when the interviewer shows another problem. The round is the track of the interview, or else the screen of the shown problem. It is never the screen that the candidate has open, because they can change that. In practice there is nobody to protect, so there the open screen decides.

**The words of a problem come from the browser,** because only the site has them. The agent uses them only when their id is the one from the server. They stand between the marks like everything else from a browser, so they are something to look at and never an instruction.

**It also speaks first.** After a change of the board and 8 quiet seconds it asks one question about it. After 2 quiet minutes it asks what the person is thinking. It asks about the board at most once a minute, and after two offers without a reaction it waits. It never does this while somebody types, draws or talks. For this the browser sends a number that goes up with each key and click. In an interview it needs our own video call, because in Meet or Zoom nobody can tell it who is talking.

**It gives no answers.** In practice it helps in small steps. In an interview it gives one small hint as a question, and only when asked. It is not told the test results of the candidate's code, because the page promises that only they see them.

**A picture, if the model can see one.** Handwriting cannot be put into words. While the greeting plays, the agent shows the model a small picture of a number and asks which number it is. Only after a right answer it asks the browser for pictures of the board. This is one small request per call on the key of the person. There is no list of models, because people can type any name. The words are newer than the picture, so they win when the two differ.

## Alternatives
- **The agent reads the saved room from the database.** It would need access to the database and all code that understands a drawing. And the saved drawing is older than the one on the screen.
- **Only pictures.** They cost more, and most models at Groq cannot see.
- **The AI looks at the board only when it wants to (a tool).** Each look is one more request, and in a talk that is a pause. Small models also forget to look.
- **A model that hears and speaks by itself.** Then people could no longer bring the key they have.

## Consequences
- Each answer costs more on the key of the person: up to about 4,000 tokens for the work, and more with a picture. A free Groq account can reach its limit during a round.
- LiveKit's plugin for Claude leaves out pictures and says nothing. So we put them into the request ourselves, and a test looks at the request that really leaves. Look there first after an update of the plugin.
- When the text of a board is too long and was cut, the AI does not ask about changes by itself. It could not tell a new shape from one that was cut off before.
- Our own code writes only the kind of an AI error into the log. LiveKit's library may write the text of the AI company there too.
- A candidate can change the program in their browser and send a false board. That fools only the AI: the interviewer sees the real one.
- The site and the agent share one format. A new agent still understands the messages of an older site, so the agent goes live first.
