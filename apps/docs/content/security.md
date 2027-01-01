---
title: Security
description: How QuickDraw checks who you are, who may open a room, and what is not protected.
---

## Report a problem

Please do not write about a security problem in a public issue. Use a private way to reach the project, which you find in [SUPPORT.md](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/SUPPORT.md), and give the steps to repeat it.

## Who you are

- [Clerk](https://clerk.com) handles accounts and passwords. QuickDraw never sees your password.
- The browser sends a token from Clerk with each request to the HTTP server, and once when it opens the WebSocket. Both servers check it with the secret key.
- Five requests to the HTTP server work without a login. One finds the number of an older board, without a secret link, by its name. `GET /health` only says that the server is awake, and `GET /health/database` only if the database answers. `POST /reminders/run` needs its own secret. `POST /email-events` believes only messages that Amazon signed for our own topic, and is off without one.

## Who may open a room

`getRoomAccess` in `packages/db/src/access.ts` is the only place that decides this. HTTP, WebSocket and voice all use it.

| Kind of room | Who gets in |
| --- | --- |
| `LINK`: ordinary rooms and design rounds | The owner, and people who joined with the secret link |
| `LINK` without a secret link: boards made before there were secret links (December 2026) | Everyone who is signed in and knows the number |
| `PRIVATE`: the code of a DSA practice page | Its owner |
| `PRIVATE`: interviews | The owner, and people who accepted an invite or signed in with the email address that the interviewer entered |

> [!WARNING]
> Room numbers count up, so the number of an older board can be guessed. Treat it as public for all signed-in people, until its owner makes a secret link in the Share window.

## Shared boards

- The link has a random key of 256 bits behind the `#`. The site sends it in the body of a request, so it is in no address that a server sees or writes down.
- The database holds the key itself, because the owner must be able to copy the link again.
- Whoever joins becomes a member who can edit or only look. The servers check that for every change, whatever the site shows.
- Removing someone makes a new key. They leave the board at once. We also ask the video service to take them out of the call, which can fail when that service has a problem.
- If the browser of the owner cannot tell the drawing server, the server finds out by itself. It checks rooms where something happens once a minute. Until such a check works, that person keeps what they could do.
- A person can try 20 links in a minute.

## Invite links

- An invite link has a random secret of 256 bits. It works once and expires.
- The secret is behind the `#` in the address, so browsers do not send it to the server with the page request.
- The database holds only a SHA-256 hash of it. Nobody can read a link from the database.
- A person can try ten links in a minute.
- When the email address of the candidate changes, links that QuickDraw sent to the old address stop working.

## Emails

- An email goes only to the address that is saved with the interview, in a fixed text. Only the title and the notes come from the interviewer.
- An account can send 20 in a day. The count is in the database.
- Reminders have no invite link in them.

## In an interview

- The server sends the problem, the notes and the code to a candidate only after the start.
- Private notes, the interviewer guide and what to look for are never sent to a candidate.
- The candidate cannot open the room after 15 minutes from the finish. The database decides this for HTTP and for the WebSocket.
- When someone is removed, the server closes the room for them at once and takes them out of the call.

## What people type

- Every WebSocket event is checked with a Zod schema. Unknown events are ignored.
- Notes are HTML, so they are cleaned before they are shown.
- Python and TypeScript run in a frame of their own, without access to the page, the login or other websites.
- Java and C++ never run on the QuickDraw server.

## Keys

- AI keys of users stay in their browser. The server passes them on and never saves them. They can only go to four fixed addresses, those of the AI providers. See [AI with your own key](/docs/ai#where-your-key-is-stored).
- A login token from Clerk is valid for one minute, and the app gets new ones by itself. The servers accept it for 2 minutes more, because a sleeping server needs time to wake up.
- Tokens for calls are valid for one hour.

## What to know before you run your own copy

- The HTTP server accepts requests from every origin. Requests need a token in a header, so another website cannot use someone's login.
- The WebSocket token is part of the address of the connection. Some proxies write addresses in their logs. Turn this off for the WebSocket server.
- Only some routes have a [limit on requests](/docs/api/http#limits). Put a proxy in front if you need more.
- Data is not encrypted from one person to the other. The people who run the server and the database can read boards, notes and chat.
