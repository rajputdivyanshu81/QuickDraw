---
title: Questions and problems
description: Short answers to common questions, and what to try when something does not work.
---

## General

### Is QuickDraw free?

Yes. There is no paid plan. AI features use your own key, and the AI provider bills you for that. The code is open source with the [MIT license](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/LICENSE).

### Do I need an account?

Yes, to open or make a room. The home page and these docs work without one.

### Does it work on a phone?

You can open rooms, look at boards, draw with one finger and join calls. For long drawings and for code, a computer is better. Sharing your screen does not work on phones.

### Which browser should I use?

A current version of Chrome or Edge is the best choice, above all for interviews.

## Rooms and the board

### I lost the link to my room

If you made it, open [My boards](https://quick-draw-ai.vercel.app/boards). A board that someone shared with you is there too, under **Shared with you**. An older board that you opened only by its number is not in the list: look in the history of your browser, or ask its owner. Interviews are under **My interviews**.

### My drawing is gone

It is probably outside your view. Press <kbd>Shift</kbd> + <kbd>1</kbd> to show everything. If someone removed it, they can undo that in their own tab with <kbd>Ctrl</kbd> + <kbd>Z</kbd>.

### Can I make a room private?

Not an ordinary room. Everyone who is signed in and has its link can open it. An [interview](/docs/interviews) is private.

### Can I delete a room?

Yes, if you made it. Press **Delete** in [My boards](/docs/getting-started#find-a-room-again). It is gone for everyone, and this cannot be undone. One single interview cannot be deleted.

### Can I delete my account?

Yes. Open [Settings](https://quick-draw-ai.vercel.app/settings) and press **Delete my account**. See [what is deleted and what stays](/docs/privacy#what-happens-when-you-delete-your-account).

### "The recording of one of your calls is not ready yet"

A recording can be deleted only when its file is ready. Stop the recording, wait a few minutes and delete your account again. We check all recordings first, so usually nothing was deleted before that.

### Can I clear the board at once?

No. There is no button for it. Use the eraser to remove shapes.

### My arrow follows a shape and I do not want that

Hold <kbd>Alt</kbd> while you draw it. For an arrow that is there already, select it and drag its end with <kbd>Alt</kbd>. See [Arrows](/docs/board#arrows).

### Can I hide the pointers of the others?

Yes, with the button **Hide other people's pointers** above the board. See [Pointers](/docs/board#pointers-of-the-others).

### The exported picture is cut off

An export has only what you see. Press <kbd>Shift</kbd> + <kbd>1</kbd> first, then [export again](/docs/board/export).

### The colors look different for my friend

This is on purpose. Each person has their own theme and board color, and the colors adapt so that a drawing stays readable.

## Connection

### "Can't reach the drawing server. Still trying..."

Your network may block the connection, or the server has a problem. Wait a minute and keep the tab open. If it goes on, reload the page or try another network. Some company networks block WebSocket connections.

### "The server was asleep and is waking up. This can take a minute."

The servers sleep when nobody uses QuickDraw, and wake up when someone opens the site. Wait on the page. It goes on by itself.

### "QuickDraw is starting up. Try again in a moment."

The database is not ready yet. Wait a few seconds and try again.

### "This room is private. Ask its owner for the link or an invite."

You opened a board by its number, or the link lost its end. Ask the owner to press **Share** and send you the whole link.

### "This link does not work any more."

The owner made a new link, or removed someone, which also makes a new one. Ask for the new link. If you were on the board already and nobody removed you, it is in [My boards](https://quick-draw-ai.vercel.app/boards).

### "You can only look at this board."

The owner lets you see everything but change nothing. They can change that in their Share window.

### "This room does not exist. Check the link and try again."

Part of the link is missing, or the number is wrong. Ask for the link again.

### "This board was deleted by its owner."

Its owner deleted it, or deleted their account. It cannot be brought back.

### "This interview is finished, so you cannot open its room any more."

The room closes for the candidate 15 minutes after the finish. Press **See what was shared with you** for feedback and recordings. An interviewer can [open the room again](/docs/interviews/run#finish).

### "This room is private. Ask the owner for an invite."

The room belongs to an interview. You need an invite link, or you are signed in with another account than the one that was invited.

## Calls

### Others cannot see or hear me

Check the two buttons for the microphone and the camera in the call. Then check the sign beside the address of the page: the browser may block them. Close other programs that use the camera. More help is on the page [Video calls](/docs/calls#if-the-camera-or-microphone-does-not-work).

### Where is my recording?

It needs a few minutes after you stop it. Then it is under **My interviews**, [Recordings](https://quick-draw-ai.vercel.app/interviews/recordings). Only hosts see it until they share it. After 14 days it is gone.

### Why is the board not in the recording?

A recording has faces, voices and shared screens. Share your screen in the call if you want the board in it.

## Code

### There is no Run button

Code runs only on the **DSA** screen of a room and on the practice page of a DSA problem. In an interview you get that screen when the interviewer shows a DSA problem. Code does not run on the LLD screen. See [Write and run code](/docs/code).

### Python takes long to start

The first run downloads Python, about 5 MB. Later runs in the same tab start faster.

### My solution is right but was not accepted

Open the test that failed and compare **Expected** with **Your answer**. Check the type of the result, the order of the items, and special cases such as an empty list.

### My solved mark or streak is missing

Only **Submit** counts, not **Run**. Marks and days are saved for your account, and not in interview rooms. Days are counted since this feature exists, so older solutions have no days.

## Help and ideas

- Report a mistake or a bug in the [issues on GitHub](https://github.com/rajputdivyanshu81/QuickDraw/issues).
- Each page of these docs has a link to edit it on GitHub.
