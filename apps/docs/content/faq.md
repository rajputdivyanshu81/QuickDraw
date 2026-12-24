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

QuickDraw has no list of ordinary rooms. Look in the history of your browser for an address with `/canvas/` in it. Interviews and practice rounds are under **My interviews**.

### My drawing is gone

It is probably outside your view. Press <kbd>Shift</kbd> + <kbd>1</kbd> to show everything. If someone removed it, they can undo that in their own tab with <kbd>Ctrl</kbd> + <kbd>Z</kbd>.

### Can I make a room private?

Not an ordinary room. Everyone who is signed in and has its link can open it. An [interview](/docs/interviews) is private.

### Can I delete a room or clear the board at once?

No. There is no button for it. Use the eraser to remove shapes.

### The exported picture is cut off

An export has only what you see. Press <kbd>Shift</kbd> + <kbd>1</kbd> first, then [export again](/docs/board/export).

### The colors look different for my friend

This is on purpose. Each person has their own theme and board color, and the colors adapt so that a drawing stays readable.

## Connection

### "Can't reach the drawing server. Still trying..."

The server may be starting, or your network blocks the connection. Wait a minute and keep the tab open. If it goes on, reload the page or try another network. Some company networks block WebSocket connections.

### "QuickDraw is starting up. Try again in a moment."

The database is not ready yet. Wait a few seconds and try again.

### "This room does not exist. Check the link and try again."

Part of the link is missing, or the number is wrong. Ask for the link again.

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

Code runs only on the **DSA** screen of an ordinary room. It does not run on the LLD screen or in interviews. See [Write and run code](/docs/code).

### Python takes long to start

The first run downloads Python, about 5 MB. Later runs in the same tab start faster.

### My solution is right but was not accepted

Open the test that failed and compare **Expected** with **Your answer**. Check the type of the result, the order of the items, and special cases such as an empty list.

## Help and ideas

- Report a mistake or a bug in the [issues on GitHub](https://github.com/rajputdivyanshu81/QuickDraw/issues).
- Each page of these docs has a link to edit it on GitHub.
