# ADR 020: Video Calls, Recordings and Scheduling

## Status
Accepted. It replaces the peer-to-peer voice chat, and adds a second way to hold interviews beside Meet and Zoom (ADR 017).

## Context
Rooms had a voice button that connected browsers directly. It had no video, no screen sharing and no recording, and it failed on networks that block direct connections. Interviews could not be planned: an interviewer made a room, then agreed a time somewhere else.

## Decision
**Stream (getstream.io) carries and records the call.** LiveKit already runs our AI voice interviewer and could carry calls too, but its free plan records only 60 minutes a month and needs a storage bucket of our own. Stream's free credit covers about 250 recorded one-hour calls a month and keeps the files for two weeks. LiveKit stays for the AI interviewer only.

**The server decides everything about a call**
- The keys are only on `http-backend`. The browser gets a token for one hour after `getRoomAccess` agrees.
- Our call type at Stream lets in only people the server added to that call. Room numbers are easy to guess, so a call's id is random.
- Browsers may not record, list recordings or end a call at Stream. They ask our server, which checks the role.
- A candidate can join from 15 minutes before the planned time. Joining never starts the interview, so it never reveals the problem.
- Stream lets nobody back into an ended call. `RoomCall` therefore has one row for each call, and `openRoomId` is unique so a room has one open call.

**Finish and End are different.** Finish locks the candidate's work and people keep talking. End closes the call for everyone.

**Recordings belong to the interviewers of the room.** `CallRecording.shared` lets the candidate watch one too. Links are fetched when someone presses Watch or Download, after checking access again, and are never saved.

**The call sits above the board in the page**, so changing views, opening panels or locking the work cannot drop it. Its code loads only when someone opens the call.

**Scheduling.** `Interview` has a title, a start time, notes for the candidate and an email address for the invitation. The address gives nobody access: the invite link does. An instant interview has no problem yet, and the interviewer chooses one in the room.

**Screens in simple rooms.** Everyone can switch their own view between Board, HLD, LLD and DSA. It is kept in the address and changes nothing for the others, because the board, notes and code were already shared.

## Consequences
- Recordings disappear after two weeks unless someone downloads them. Stream can write to our own bucket instead, which is the next step if they must be kept.
- A recording shows faces and shared screens, not the board. Sharing your screen includes it.
- A link that was already opened keeps working until it expires, even after sharing is turned off.
- Without `STREAM_API_KEY` and `STREAM_API_SECRET` there are no calls, and rooms work as before.
- The migration must be applied before the new backends start, and the backends before the site.
- We send no email. The interviewer sends the invitation from their own mail app.
