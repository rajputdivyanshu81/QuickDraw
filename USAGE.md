# How to use QuickDraw

Open [quick-draw-ai.vercel.app](https://quick-draw-ai.vercel.app) and sign in. Everything is free.

![The QuickDraw landing page](docs/images/landing.png)

## Draw with other people

1. Press **New room**. The board opens.
2. Press **Share**, copy the link and send it. Whoever opens it signs in and can draw with you.
3. Pick a tool on the left. **Notes** and **Chat** are in the bar beside it.
4. Double-click a rectangle or circle to write in it. The small bar on the board changes the look of the selected shape, or of the next one: fill, line and text size.
5. Press **Icons** above the board, or the I key, to search for icons such as client, server, AWS or Kubernetes. Click one to add it, or drag it to its place. Double-click an icon on the board to rename it.
6. To connect two shapes, choose the arrow and drag from one to the other. The arrow stays joined when you move them. Double-click it to write on it, for example HTTP. Hold Alt while you draw to keep an arrow loose. To join it to something else later, select it and drag its end.
7. While someone else is in the room, you see their pointer with their name. It fades when it rests for 5 seconds. To hide the pointers of others, use the pointer button above the board.
8. To save the board as an image or PDF, use the download button at the top. **Slides** turns parts of the board into a PowerPoint file.

Your work saves by itself. Press **?** for the keyboard shortcuts.

**My boards**, in the menu and in the bar beside the drawing tools, lists the boards you made. There you can search, rename and delete them. Deleting a board removes it for everyone and cannot be undone. Below them are the boards that others shared with you, with **Leave** to take yourself off one.

### Decide who can open it

**Share** opens a window for the owner of the board:

- **Can edit**, **Can only look** or **Nobody new** says what the link does for new people. Someone who can only look sees the board, notes and code live, and can chat and join the call.
- Below the link are the people on the board. Change what someone can do, or remove them. It counts at once. Removing someone also makes a new link, because they know the old one.
- **Make a new link** stops the old one. People who are on the board already stay.

Without the link, a new person cannot open a new board, even if they know its number. Boards from before this change still open by their number. In their Share window, press **Make a secret link** to close that.

## Change the screen

At the top of an ordinary room, choose **Board**, **HLD**, **LLD** or **DSA**. HLD, LLD and DSA add a problem and notes beside the board, and LLD and DSA add a code editor.

![A room with an HLD problem beside the board](docs/images/room-hld.png)

Only your own view changes. To show others the same problem, choose it and then copy the link in **Share**.

### Run your code

On the **DSA** screen, choose one of the 150 problems and open **Code**. The function or class to fill in is already there, in Java, Python, C++ or TypeScript. You do not write a `main` part or read any input. **Starter code** gives you a fresh copy.

- **Run** tries your code with the examples. To use your own test cases, change them in **Test cases and result**, one in each line.
- **Submit** checks your code with all tests of the problem and says whether it is accepted. The tests check that the answers are right, not how fast the code is.

To practise these problems alone, see [Practise alone](#practise-alone).

With **Our own problem** there are no tests. Then Run starts the open file as a normal program, and you can give it some input.

Only the open file runs, and only you see the result.

Python and TypeScript run in your own browser. Java and C++ code, with its input, is sent to an outside service: [Compiler Explorer](https://godbolt.org), or [Wandbox](https://wandbox.org) when the first does not answer. It can be slow, and nobody promises that it is always up. Do not send it anything secret.

## Make a video call

![Two people in a call beside the board](docs/images/room-call.png)

1. Press **Call** in the bar on the left. Check your camera and microphone, then press **Join the call**.
2. Others in the room see that a call has started and can join.
3. To share your screen or move the videos, use the buttons under them.
4. **Leave** takes only you out. **End** closes the call for everyone, and only the host has it.

### Record it

Only the host can record: the owner of the room, or an interviewer. Press the record button in the call. Everyone sees that the call is being recorded.

A few minutes after you stop, the video is under **My interviews**, then **Recordings**. There you can watch, download, share or delete it. It is kept for 14 days. The board is only in the video if you share your screen.

## Interview someone

![Interviews planned for the week](docs/images/interviews.png)

1. Open **My interviews**. Press **Start a room now**, or **Schedule** to book a time.
2. Invite the candidate.
   - If you entered their email when booking, press **Send invitation** after **Book interview**. They get the time, your notes and a link.
   - Or press **Copy link** and send it yourself.
   - For a room you started at once, open the interview in **My interviews** and press **Create link**.
   - **Share** in the room does not let a candidate in.
   - If you entered the candidate's email when booking, they also see the interview under **My interviews** after they sign in with that email. They must have confirmed it.
3. The candidate can join the call from 15 minutes before the start. They do not see the problem yet.
4. Choose a question, then press **Start interview**. Now the candidate sees it and the timer runs.
5. Use the interviewer panel for private notes, new requirements and the scorecard. You can open it in its own window.
6. Press **Finish**, which appears in the last stage, **Extend**. To stop early, click **Extend** first. After you press **Finish**, the candidate can no longer change their work, and the report is ready to print. After 15 more minutes they cannot open the room again. What you share with them stays on the interview's page. To let them back in, choose a stage again.

If you use Meet or Zoom instead, choose **Open the room without video**.

### Let an AI ask the questions

Turn on **AI interviewer** when you book the interview, or at the top of the interviewer tools in the room. Only interviewers can do this. It needs your own AI key and a problem, and the list under the switch says what is missing.

After **Start interview** the candidate presses **Join with microphone**. The AI hears them, sees their board, notes and code, and asks about them. It gives small hints but never the answer. It does not hear you, so press **Pause AI** when you want to talk with the candidate yourself. It stays until you press **Finish**, however long the interview takes.

### Interview as a team

1. Open **Team** under **Interviews** and make a team. Enter the email address of each person, and QuickDraw sends them an invite link. You can also copy a link and send it yourself. A link works once, for a week.
2. Open **Candidates** and add a candidate. Only your team sees the page, the notes and the status.
3. Press **Plan a round** and choose who interviews with you. They find it under **My interviews**.
4. Afterwards everyone fills in their scorecard. The people you chose see the scores of others only after giving their own. You planned the round, so you see them at any time.
5. An admin chooses **Offer**, **Rejected** or **On hold** on the page of the candidate. QuickDraw does not tell the candidate.

To share a question, choose your team in **Who can use it** on **My questions**. If someone leaves the team, the rounds, scores and shared questions stay.

### Emails to the candidate

After you press **Send invitation**, the candidate and the person who booked the interview get a reminder one day and one hour before the start. If you change the time or cancel, the candidate gets an email about it. Tell them about other changes yourself.

- QuickDraw cannot see whether an email arrived. If the candidate has nothing, ask them to look in spam, or send them a link yourself.
- If you change the candidate's email, the link we emailed stops working. Press **Send invitation** again.
- You can send 20 emails a day. Reminders do not count.
- If you do not see **Send invitation**, enter the candidate's email first. If it is still not there, email is not set up on this server.

## Practise alone

### DSA problems

Open **Practice** in the menu. It lists the 150 problems, with a search and filters for topic, difficulty and what you solved. Each problem has its own page, with the problem on the left and your code and the tests on the right.

- Your code saves by itself, separately for each language. What you type without a connection is kept in this browser and saved when you open the problem again. **Continue** in the list brings you back to it.
- **Run** tries the examples or your own test cases. **Submit** checks all tests.
- **Scratchpad** opens a small drawing board, for example to sketch a tree or a graph.
- **Submissions**, beside the problem, keeps the last 20 answers you handed in, and always your last accepted one. Open one to read it. **Use this code** puts it back into the editor. It asks first, and undo (Ctrl+Z) brings back what was there. Your code in other languages stays.
- **AI hints** helps when you are stuck, if you turn it on. It reads your code and your last result, and writes a small hint. Then you hear "I added a hint. Check it." It never writes the finished code, and it needs your own AI key.
- **Timer** gives you 20, 30 or 45 minutes. When the time is up you get a message, and you can still go on.
- **Start again** deletes your code for the problem, in every language, and gives you fresh code. It asks first. Your drawing and your mark stay.

A problem is solved when **Submit** passes all tests, here or in an ordinary room. Later mistakes do not take the mark away. Only you see your marks and your submissions. Nothing is marked or kept in an interview room.

**Practice days** on the list of problems has a square for each day of the last 12 months. The days on which you pressed **Submit** are filled. Point at a square to see its date.

**Your progress by topic** shows where you are strong or weak. Click a topic to see only its problems. Above it you see how many days in a row you practised. A day counts when you press **Submit**, right or wrong.

If you used a board for a problem before, its code is on the practice page too. The board itself stays in **My boards**.

### HLD and LLD

Open **Practice**, then **HLD and LLD**. Choose a problem and a length. Every stage shows tips for what to do. After you finish, score yourself.

Press **AI voice** if you want somebody to talk to. The AI interviewer sees your board, notes and code and asks about them.

Only you can open the room. To let someone in, press **Share** and choose what they can do. They never see your hints, the model answer or your reviews.

The built-in LLD problems have more help: **I'm stuck** gives one small hint at a time, and after you finish you can read a model answer.

## Use AI

Open **Settings** and add your own Claude, OpenAI, Grok or Groq key. It is saved in your browser. Then you can use the assistant in a room, written feedback, hints for DSA problems and the AI interviewer with voice, which sees your work. You can talk with it as long as you want.

The assistant can read class diagrams, sequence diagrams and arrows that join two shapes. They are sent to the AI company with each question. It cannot see pictures, handwriting or loose arrows. A candidate in an interview does not have the assistant.

## Your data

In **Settings** you can:

- **Download my data**: one page (HTML) that opens in any browser, with your boards as pictures and your code, practice, questions, interviews and messages. You can print it or save it as a PDF. Call recordings are not in it.
- **Delete my account**: you first see what will be deleted, and then type a word. Your boards, practice and the interviews you made go, with their recordings. Rounds, scores and questions of a team stay with it, unless you are alone in it. Planned interviews are cancelled first. What you drew on boards of others, and interviews where you were the candidate, stay without your name. You cannot undo it.

If something fails halfway, press the button again. It goes on where it stopped.

## If something does not work

- **"Can't reach the drawing server"**: check your connection and keep the tab open. It connects again by itself.
- **Camera or microphone is blocked**: allow them in the site settings of your browser, then try again. You can also join without them.
- **A recording is missing**: it can take a few minutes after you stop recording.
- Anything else: [open an issue](https://github.com/rajputdivyanshu81/QuickDraw/issues).
