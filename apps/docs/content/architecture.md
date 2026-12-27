---
title: Architecture
description: The parts of QuickDraw, how a drawing reaches the others, and where data is saved.
---

QuickDraw is a monorepo with [pnpm](https://pnpm.io) and [Turborepo](https://turborepo.com). There is one site, two small servers and one PostgreSQL database.

```drawing system
```

## The parts

| Folder | What it is |
| --- | --- |
| `apps/excelidraw-frontend` | The site. Next.js 15 and React 19. The board is drawn on an HTML canvas. |
| `apps/http-backend` | The HTTP server, with Express. Rooms, notes, interviews, emails, DSA progress, calls, recordings, AI and running Java and C++. |
| `apps/ws-backend` | The WebSocket server. Drawing, chat, shared code, interview stages and who is in a call. |
| `apps/worker` | Sends emails and reminders in the background. Optional, see [Emails](#emails). |
| `apps/ai-interviewer-agent` | The AI interviewer with voice, on LiveKit. Optional. |
| `apps/docs` | These docs. |
| `packages/common` | Types and Zod schemas that the site and the servers share. |
| `packages/db` | The Prisma schema, the migrations, and the rules for who may open a room. |

`apps/web`, `packages/ui` and `packages/backend-common` are left from the start of the project. The product does not use them.

## How a shape reaches the others

1. You finish a shape. Your page shows it at once and sends a `chat` event over the WebSocket.
2. The server checks the form of the event, and that you were let into the room.
3. It saves the shape as one row in the database.
4. It sends the event to everyone in the room, also back to you.
5. Someone who opens the room later loads all shapes over HTTP, 1,000 at a time.

Changes and removals work in the same way, with `update_shape` and `delete_shape`. The database holds the final state. If two people change the same shape, the last change wins.

> [!NOTE]
> The names are historic. The event `chat` and the table `Chat` hold **drawn shapes**. Text messages use the event `group_message` and the table `RoomMessage`.

### Joined arrows and pointers

An arrow holds the ids of the shapes at its ends. Every browser works out where these ends are each time it draws the board. When a shape moves, only that shape is sent.

The pointers of other people are events that are never saved. They are drawn in a layer above the board, so the board is not drawn again for them. A browser that is alone in the room sends none.

## Notes

Notes are one HTML text for each room. The page saves the whole text over HTTP one second after typing stops, and asks for the newest text every 2.5 seconds. The last save wins. The text is cleaned before it is shown.

## Shared code

The code editor uses [Yjs](https://yjs.dev), so two people can type in one file without losing text. The WebSocket server keeps the document of a room in memory while someone has it open. It saves the document two seconds after the last change, at least every ten seconds, when the last person leaves, and when the server shuts down. If the server crashes, up to ten seconds of typing can be lost.

## Interviews

- The server keeps the stage and the end time of the countdown. It sends them to everyone as `interview_state`, together with its own clock, because the clock of a browser may be wrong.
- Before the start, the server does not send the problem, the notes or the code to a candidate.
- After the finish, the server ignores changes from the candidate. 15 minutes later, the candidate cannot open the room any more.

## DSA practice

The page of a DSA problem uses a private room behind it, one for each person and problem. So the code is saved and synced in the same way as in every other room. The browser reports the result of a Submit over HTTP. The server saves the mark, the answer and the day together.

## Emails

The HTTP server sends emails through [Brevo](https://www.brevo.com), if it has a key. It may be asleep when a reminder is due, so it hands reminders to Brevo up to 72 hours ahead, and Brevo sends them on time. When the plan changes, the server takes them back. A daily job on GitHub hands over the reminders of interviews that were booked earlier.

With [other settings](/docs/environment#emails-through-aws-and-a-worker), emails go through Amazon SES, reminders wait at AWS, and `apps/worker` sends both.

## Sleeping servers

On a free plan, the servers can sleep when nobody uses them. Every page of the site calls `/health` on both servers once, which wakes them. Pages wait for a server that is starting and say so.

## Who may open a room

One function decides this for both servers: `getRoomAccess` in `packages/db/src/access.ts`. A room is either `LINK` or `PRIVATE`. In both, the owner and the members get in. A `LINK` room has a secret key in its link, and whoever opens the link becomes a member who can edit or only look. A board from before that has no key, and every signed-in person gets in. See [Security](/docs/security).

## Calls

The HTTP server asks [Stream](https://getstream.io) for a call and gives each person a token for one hour. Video and sound then go between the browsers and Stream, not through the QuickDraw servers.

## Running code

Python and TypeScript run in the browser of the person who presses Run, in a worker without access to the page. For Java and C++, the HTTP server sends the program to [Compiler Explorer](https://godbolt.org), and to [Wandbox](https://wandbox.org) if there is no answer.

## Tables

| Table | What it holds |
| --- | --- |
| `User` | Copied from Clerk: id, name and email address |
| `Room` | Name, owner, visibility, secret key of the link and what it allows, problem, notes, and when its owner last opened it |
| `Chat` | One row for each shape |
| `RoomMessage` | Chat messages |
| `CodeDocument` | The shared code of a room |
| `RoomMember`, `RoomInvite` | People in an interview or on a shared board with their role, and invite links to interviews as hashes |
| `Interview`, `InterviewNote`, `InterviewReview`, `InterviewQuestion` | Plan and stage, private notes, scorecards with AI feedback, and own questions |
| `Team`, `TeamMember`, `TeamInvite`, `Candidate` | Who interviews together, and the page of each candidate |
| `DsaProgress`, `DsaSubmission`, `DsaDay` | Marks for DSA problems, the last answers with their code, and the days with a Submit |
| `EmailUse` | How many emails someone sent on a day |
| `EmailTask`, `BlockedEmail` | Emails that wait for the worker, encrypted, and hashes of addresses that we do not write to any more |
| `RoomCall`, `CallRecording` | Calls and the list of their recordings. The files are at Stream. |

## Limits of this design

- Connections and open code documents are in the memory of the WebSocket server. To run more than one copy of `ws-backend` or `http-backend`, set the same `REDIS_URL` for all of them. Without it, run exactly **one** copy of each.
- `docker-compose.yml` has a Redis service for this. You do not need it to run one copy of each server.

The reasons behind these choices are in the [decision records](https://github.com/rajputdivyanshu81/QuickDraw/tree/main/docs/decisions).
