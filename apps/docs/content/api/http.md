---
title: HTTP API
description: Every route of the HTTP server, with who may call it, what it takes and what it returns.
---

The site uses this API. It is not a public product with a fixed version, so routes can change with a release.

## Basics

- On your computer the server runs at `http://localhost:3001`.
- Bodies and answers are JSON. A request can have up to 50 MB.
- Send the session token from Clerk in a header. Every route needs it, except `GET /room/:slug`.

  ```http
  GET /chats/42 HTTP/1.1
  Authorization: Bearer <session token from Clerk>
  ```

- `:roomId` is the number of a room or its name. If it has only digits, it is a number.

### Errors

An error has a status code and a `message` for people:

```json
{ "message": "You do not have access to this room" }
```

| Status | Meaning |
| --- | --- |
| 400 | The body or a value is wrong |
| 403 | The token is missing or not valid, or you may not do this |
| 404 | Not found |
| 409 | Not possible at this moment, for example after an interview has finished |
| 410 | The invite link is not valid, has expired or was used |
| 429 | Too many requests |
| 501 | This server has no video service, or running code is turned off |
| 502 | An outside service did not answer |
| 503 | The database is not ready |

## Rooms and boards

| Route | What it does |
| --- | --- |
| `POST /room` | Makes an ordinary room. Body: `name`, 3 to 20 characters. Returns `roomId`. |
| `GET /room/:slug` | Finds an ordinary room by name. **No login.** Returns `room` with `id` and `slug`, or `null`. |
| `GET /chats/:roomId` | Shapes on the board, oldest first, up to 1,000. Returns `messages` and `nextCursor`. Send `?after=` with that cursor to get more, until it is `null`. |
| `GET /document/:roomId` | The shared notes as HTML, in `document` |
| `PUT /document/:roomId` | Replaces the shared notes. Body: `document` |

`POST /room` has two unusual answers. If the name is too short or too long, the status is 200, with the message "Incorrect inputs" and without a `roomId`. If the name is taken, the status is 411.

## Interviews

"Interviewer" means the owner or an invited interviewer. Practice rounds are interviews too, with the mode `solo`. The owner of one may use the routes that are marked with "also practice".

### Plan and list

| Route | Who | What it does |
| --- | --- | --- |
| `POST /interviews` | Everyone | Makes an interview or a practice round. See the body below. Status 201 |
| `POST /interviews/:roomId/again` | Interviewer, also practice | Makes a new room with the same question and settings |
| `GET /interviews` | Everyone | Your interviews, newest first, 50 at a time. Send `?before=` with `nextBefore` to get more. |
| `GET /interviews/upcoming` | Everyone | Up to 100 interviews that are coming. Also adds you to those that were booked for your email address. |
| `GET /interviews/:roomId` | People who may open the room | The interview, the reviews you may see and, for interviewers, the people. `?only=interview` leaves out the rest. |
| `PUT /interviews/:roomId/schedule` | Interviewer | Changes title, time, length, email address and notes, before the start |
| `PUT /interviews/:roomId/question` | Interviewer | Chooses the question, before the start |
| `PUT /interviews/:roomId/cancelled` | Interviewer | Body: `cancelled`. Cancels before the start, or undoes it |

```json Body of POST /interviews
{
    "mode": "company",
    "track": "LLD",
    "problemId": "parking-lot",
    "roundMinutes": 60,
    "aiEnabled": false,
    "schedule": {
        "title": "Backend engineer, first round",
        "startsAt": "2027-01-15T10:00:00Z",
        "candidateEmail": null,
        "candidateNotes": null
    }
}
```

| Field | Values |
| --- | --- |
| `mode` | `company` for a private interview, `solo` for practice |
| `track` | `HLD` or `LLD`. In a `company` interview you can leave out the track and the question and choose them later. |
| `problemId` or `questionId` | One of them. `questionId` is one of your own questions, for LLD only. |
| `roundMinutes` | 45, 60, 90, or 0 for practice without a timer. Without it: 60 |
| `schedule` | Only for `company`. `title` is required, up to 120 characters. `startsAt` can be `null` and is less than a year ahead. |

### Invites and people

| Route | Who | What it does |
| --- | --- | --- |
| `POST /interviews/:roomId/invites` | Interviewer | Body: `role` (`CANDIDATE` or `INTERVIEWER`) and `expiresInHours`, 1 to 168. Returns the `token` this one time. |
| `GET /interviews/:roomId/invites` | Interviewer | The links, without their tokens |
| `DELETE /interviews/:roomId/invites/:inviteId` | Interviewer | Stops a link that was not used |
| `POST /interviews/invites/accept` | Everyone | Body: `token`. Returns `roomId`, `role` and `joined`. |
| `DELETE /interviews/:roomId/members/:userId` | Interviewer | Removes a candidate. The owner can remove everyone else. |

### During and after

| Route | Who | What it does |
| --- | --- | --- |
| `GET /interviews/:roomId/guide` | Interviewer, also practice | The model answer. In practice only after the finish |
| `POST /interviews/:roomId/clues` | Practice | Shows the next small hint for a stage |
| `POST /interviews/:roomId/hints` | Interviewer, also practice | Body: `current`. Reveals the next new requirement |
| `GET /interviews/:roomId/notes` | Interviewer | Private notes |
| `PUT /interviews/:roomId/notes` | Interviewer | Saves your private notes. Body: `body`, up to 50,000 characters |
| `PUT /interviews/:roomId/scorecard` | Interviewer, also practice | Body: `scores` with seven numbers from 1 to 4, and `summary` |
| `PUT /interviews/:roomId/reviews/:reviewId/share` | Interviewer | Body: `shared`. Shows a review to the candidate, or hides it |
| `PUT /interviews/:roomId/ai` | Interviewer, also practice | Body: `enabled`. Turns the AI with voice on or off |
| `POST /interviews/:roomId/review` | Interviewer, also practice | AI feedback on an LLD design. Body: `diagram`, `code` and `ai` |
| `GET /interviews/:roomId/report` | Interviewer, also practice | Everything for the printed report |

The names of the seven scores are `requirements`, `classDesign`, `relationships`, `solidPatterns`, `codeQuality`, `extensibility` and `communication`.

## Own questions

| Route | What it does |
| --- | --- |
| `GET /questions` | Your questions |
| `POST /questions` | Saves a new one. Status 201 |
| `PUT /questions/:id` | Changes one |
| `DELETE /questions/:id` | Deletes one |

You only reach your own questions. Every field is optional, so that drafts can be saved. The answer has a list `missing` that says what a question still needs.

## Calls and recordings

| Route | Who | What it does |
| --- | --- | --- |
| `GET /rooms/:roomId/call` | People who may open the room | Whether calls work here, whether you are a host, and when you may join |
| `POST /rooms/:roomId/call` | The same | Joins the call, or starts one. Returns a token for Stream that is valid for one hour. |
| `DELETE /rooms/:roomId/call` | Host | Ends the call for everyone |
| `PUT /rooms/:roomId/call/recording` | Host | Body: `recording`. Starts or stops recording |
| `GET /rooms/:roomId/recordings` | People who may open the room | Recordings of the room that you may see |
| `GET /recordings` | Everyone | Recordings of all your rooms |
| `GET /recordings/:id/link` | People who may watch it | A link to the file that works for a short time |
| `PUT /recordings/:id/share` | Host | Body: `shared` |
| `DELETE /recordings/:id` | Host | Deletes the file |

Someone who is not a member of an ordinary room also needs `?key=` with the id of the call to see a shared recording. It is part of the link that the host copies.

## AI

The key of the user is part of the body, as `ai` with `provider`, `apiKey` and `model`. The provider is `anthropic`, `openai`, `xai` or `groq`. The server does not save it.

| Route | What it does |
| --- | --- |
| `POST /ai-chat` | Body: `messages`, 1 to 20, and `ai`. Returns `content`. |
| `POST /ai/check` | Body: `ai`. Sends one short message to see if the key works |
| `POST /api/livekit/token` | A token for a call with the AI interviewer |

Errors from the AI also have a `code`: `AI_KEY_MISSING`, `AI_KEY_REJECTED`, `AI_MODEL_UNAVAILABLE`, `AI_LIMIT`, `AI_REFUSED` or `AI_FAILED`.

## Code and slides

| Route | What it does |
| --- | --- |
| `POST /code/run` | Runs Java or C++. Body: `language` (`java` or `cpp`), `code` and `input`. Returns `outcome`, `output` and `errors`. |
| `POST /generate-ppt` | Body: `slides`. Returns a PowerPoint file |

The `outcome` is `finished`, `compile_error`, `crashed`, `stopped` or `too_much_output`. The status is 200 in all these cases, because the server did its job.

## Limits

| Route | Limit for each person |
| --- | --- |
| `POST /code/run` | 15 in a minute, 2 at the same time. All people together: 4 at the same time, and 12 waiting for up to 20 seconds |
| `POST /generate-ppt` | 10 in a minute |
| `POST /ai-chat` | 20 in a minute |
| `POST /ai/check` | 10 in a minute |
| `POST /interviews/:roomId/review` | 5 in 10 minutes |
| `POST /interviews/invites/accept` | 10 in a minute |
| `POST /rooms/:roomId/call` | 20 in a minute |
| `POST /api/livekit/token` | 20 in a minute for each network address |

The code for a run has up to 150,000 characters and the input up to 10,000. Output and errors are cut at 50,000 characters each.
