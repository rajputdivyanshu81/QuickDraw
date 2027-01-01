---
title: HTTP API
description: Every route of the HTTP server, with who may call it, what it takes and what it returns.
---

The site uses this API. It is not a public product with a fixed version, so routes can change with a release.

## Basics

- On your computer the server runs at `http://localhost:3001`.
- Bodies and answers are JSON. A request can have up to 50 MB.
- Send the session token from Clerk in a header. Every route needs it, except `GET /room/:slug`, `GET /health`, `GET /health/database`, `POST /reminders/run` and `POST /email-events`.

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
| 410 | The invite link is not valid, has expired or was used. Or your account was deleted |
| 429 | Too many requests |
| 501 | This server has no video service or no email service, or running code is turned off |
| 502 | An outside service did not answer |
| 503 | The database is not ready |

## Rooms and boards

| Route | What it does |
| --- | --- |
| `POST /room` | Makes an ordinary room. Body: `name`, 3 to 20 characters. Returns `roomId`. |
| `GET /room/:slug` | Finds an older board without a secret link by name. **No login.** Returns `room` with `id` and `slug`, or `null`. |
| `GET /chats/:roomId` | Shapes on the board, oldest first, up to 1,000. Returns `messages` and `nextCursor`. Send `?after=` with that cursor to get more, until it is `null`. |
| `POST /pictures/:roomId` | Asks to add a picture. Body: `type` (`image/png`, `image/jpeg`, `image/webp` or `image/gif`) and `size` in bytes. Returns `upload` with the name in `picture`, and a `url` that takes exactly this file with `PUT` for two minutes. `upload` is `null` if the server has no store. Then the picture goes into the shape. |
| `GET /pictures/:roomId/:picture` | Returns a `url` where the picture can be loaded for two minutes |
| `GET /document/:roomId` | The shared notes as HTML, in `document` |
| `PUT /document/:roomId` | Replaces the shared notes. Body: `document`. Someone who may only look gets 403. |
| `GET /rooms` | Boards that you made, last opened first, up to 500. Returns `boards`, and `more` if there are older ones. `shared` has the boards that others shared with you. |
| `PATCH /rooms/:roomId` | Renames your board. Body: `title`, up to 80 characters. An empty one takes the name away. Returns `board`. |
| `DELETE /rooms/:roomId` | Deletes your board with everything in it, for everyone |

`GET /chats`, `GET /pictures` and `GET /document` answer a candidate with 403 when the room is closed, 15 minutes after the finish.

The routes for `/rooms` and `/rooms/:roomId` know only your own boards. For a board of someone else, an interview or an unknown number the answer is 404. The list also leaves out the rooms behind DSA practice pages. `:roomId` must be the number here. If a recording of the board is not ready yet, deleting it answers with 409. After a delete, send [`room_deleted`](/docs/api/ws#room-and-board) over the WebSocket, which closes the board for everyone who has it open.

`POST /room` has two unusual answers. If the name is too short or too long, the status is 200, with the message "Incorrect inputs" and without a `roomId`. If the name is taken, the status is 411.

### Sharing

| Route | Who | What it does |
| --- | --- | --- |
| `POST /rooms/:roomId/join` | Everyone | Body: `key`, the part of the link after `#k=`. Makes you a member. `joined` is `false` if you could open the board before, and then your role stays the same. |
| `DELETE /rooms/:roomId/membership` | People it was shared with | Leaves the board |
| `GET /rooms/:roomId/sharing` | Owner | Returns `linkAccess` (`EDIT`, `VIEW` or `NONE`), `key` and `people` |
| `PUT /rooms/:roomId/sharing` | Owner | Body: `linkAccess`, or `newLink: true` for a new key. An older board, where `key` is `null`, gets one with any change. |
| `PUT /rooms/:roomId/people/:userId` | Owner | Body: `role`, `EDITOR` or `VIEWER` |
| `DELETE /rooms/:roomId/people/:userId` | Owner | Removes someone, and makes a new key |

The routes of the owner return the same as `GET`. They work for boards and design rounds. For an interview, a DSA practice page or a board of someone else the answer is 404. A wrong or old key gets 410, and 403 if the owner lets nobody new in. After a change, send [`sharing_changed`](/docs/api/ws#room-and-board) over the WebSocket, so that it counts at once.

## Interviews

"Interviewer" means the owner or an invited interviewer. Practice rounds are interviews too, with the mode `solo`. The owner of one may use the routes that are marked with "also practice".

### Plan and list

| Route | Who | What it does |
| --- | --- | --- |
| `POST /interviews` | Everyone | Makes an interview or a practice round. See the body below. Status 201 |
| `POST /interviews/:roomId/again` | Interviewer, also practice | Makes a new room with the same question and settings |
| `GET /interviews` | Everyone | Your interviews, newest first, 50 at a time. Send `?before=` with `nextBefore` to get more. |
| `GET /interviews/upcoming` | Everyone | Up to 100 interviews that are coming. Also adds you to those that were booked for your email address. |
| `GET /interviews/:roomId` | People who may open the room | The interview, the reviews you may see and, for interviewers, the people. For them `interview` also has `voice` with `again`: the date when new voice minutes come, or `null` while there are some. `voice` is `null` without a voice service. `?only=interview` leaves out the rest. |
| `PUT /interviews/:roomId/schedule` | Interviewer | Changes title, time, length, email address and notes, before the start |
| `PUT /interviews/:roomId/question` | Interviewer | Chooses the question, before the start |
| `PUT /interviews/:roomId/shown-problem` | Interviewer | Shows the candidate a built-in problem while no question is chosen, also after the start: `{ shown: { screen, problemId } }`, or `null` to take it away |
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
| `problemId` or `questionId` | One of them. `questionId` is one of your own questions or of your team, for LLD only. |
| `roundMinutes` | 45, 60, 90, or 0 for practice without a timer. Without it: 60 |
| `schedule` | Only for `company`. `title` is required, up to 120 characters. `startsAt` can be `null` and is less than a year ahead. |
| `team` | Only with `schedule`: `teamId`, `candidateId` and `interviewerIds`, up to 10 people of the team. The email address of the candidate then comes from their page. |

### Invites and people

| Route | Who | What it does |
| --- | --- | --- |
| `POST /interviews/:roomId/invites` | Interviewer | Body: `role` (`CANDIDATE` or `INTERVIEWER`) and `expiresInHours`, 1 to 168. Returns the `token` this one time. |
| `GET /interviews/:roomId/invites` | Interviewer | The links, without their tokens |
| `POST /interviews/:roomId/invitation` | Interviewer | Emails an invitation with a new link to the saved address of the candidate. Body: `timeZone`, for example `Asia/Kolkata` |
| `DELETE /interviews/:roomId/invites/:inviteId` | Interviewer | Stops a link that was not used |
| `POST /interviews/invites/accept` | Everyone | Body: `token`. Returns `roomId`, `role` and `joined`. |
| `DELETE /interviews/:roomId/members/:userId` | Interviewer | Removes a candidate. The owner can remove everyone else. |

The invitation answers with 409 if there is no address, if the interview has started or is cancelled, or if the last invitation is less than 10 minutes old. After 20 emails in a day the answer is 429. If the email service fails, it is 502.

When the candidate was invited by email, `PUT /interviews/:roomId/schedule` and `PUT /interviews/:roomId/cancelled` also email a new time or a cancellation. Then the answer has `told`: `sent`, `failed` or `limit`. The change is saved in all three cases.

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
| `PUT /interviews/:roomId/ai` | Interviewer, also practice | Body: `enabled`. Turns the AI with voice on or off, and ends a pause. Returns `aiEnabled` and `aiPaused` |
| `PUT /interviews/:roomId/ai/paused` | Interviewer | Body: `paused`. The AI hears and says nothing until it is `false` again. 409 while the AI is off, and 502 when it may not have heard it. Then send the same again. |
| `POST /interviews/:roomId/review` | Interviewer, also practice | AI feedback on an LLD design. Body: `diagram`, `code` and `ai` |
| `GET /interviews/:roomId/report` | Interviewer, also practice | Everything for the printed report |

The names of the seven scores are `requirements`, `classDesign`, `relationships`, `solidPatterns`, `codeQuality`, `extensibility` and `communication`.

## Own questions

| Route | What it does |
| --- | --- |
| `GET /questions` | Your questions, and those of your teams. `canEdit` says whether you may change one. |
| `POST /questions` | Saves a new one. Status 201 |
| `PUT /questions/:id` | Changes one |
| `DELETE /questions/:id` | Deletes one |
| `PUT /questions/:id/team` | Body: `teamId`. Shares your question with a team, which can have 200, or takes it back with `null` |

You reach your own questions and those of your teams. Only the writer and the admins change a question of a team. Every field is optional, so that drafts can be saved. The answer has a list `missing` that says what a question still needs.

## Teams

| Route | Who | What it does |
| --- | --- | --- |
| `GET /teams` | Everyone | The teams you are in, with your `role` |
| `POST /teams` | Everyone | Body: `name`, up to 80 characters. You become its admin. Status 201 |
| `GET /teams/:teamId` | Member | The team and its people. Admins also get the open `invites`, without their tokens, and `canEmail`. |
| `PATCH /teams/:teamId` | Admin | Body: `name` |
| `POST /teams/:teamId/invites` | Admin | Body: `role`, `ADMIN` or `MEMBER`. Returns the `token` this one time. |
| `POST /teams/:teamId/invites/email` | Admin | Emails an invite link. Body: `email`, `role` and `timeZone`, for example `Asia/Kolkata`. Returns the team, without the token. Status 201 |
| `DELETE /teams/:teamId/invites/:inviteId` | Admin | Stops a link that was not used |
| `POST /teams/invites/accept` | Everyone | Body: `token`. Returns `teamId`, and `joined`, which is `false` if you were in the team before |
| `PUT /teams/:teamId/members/:userId` | Admin | Body: `role` |
| `DELETE /teams/:teamId/members/:userId` | Admin, or you for yourself | Takes someone out. If nobody else is in the team, this answers 409 unless you add `?deleteTeam=true`. `teamDeleted` then is `true`. |

### Candidates

| Route | Who | What it does |
| --- | --- | --- |
| `GET /teams/:teamId/candidates` | Member | All candidates, newest first |
| `POST /teams/:teamId/candidates` | Member | Body: `name`, and optionally `email`, `position` and `notes`. Status 201 |
| `GET /teams/:teamId/candidates/:id` | Member | The candidate and the `rounds` |
| `PUT /teams/:teamId/candidates/:id` | Member | Replaces the four fields |
| `PUT /teams/:teamId/candidates/:id/status` | Admin | Body: `status`, one of `IN_PROGRESS`, `OFFER`, `REJECTED` and `ON_HOLD` |
| `DELETE /teams/:teamId/candidates/:id` | Admin | Deletes the page. The interviews stay. |

In a round, `results` is `all`, `score-first` (you interviewed and have not scored yet) or `none`. Only with `all` are there `reviews`. `roomId` is `null` if you are not in the room. Strangers get 404 on all of these routes, and so does somebody who asks for the page about themselves.

## DSA practice

| Route | What it does |
| --- | --- |
| `GET /dsa/progress` | What you tried and solved. Returns `progress`, and `days` with the dates on which you pressed Submit. |
| `PUT /dsa/progress/:problemId` | Saves the result of a Submit |
| `POST /dsa/practice/:problemId` | Returns `roomId`, the private room that holds your code for this problem. The first call makes it. |
| `GET /dsa/submissions/:problemId` | Your kept answers, newest first, without the code. Returns `submissions`. |
| `GET /dsa/submissions/:problemId/:id` | One answer with its `code`, in `submission` |

You only reach your own data. An unknown problem gives 404. The ids are in `packages/common/src/dsa.ts`.

```json Body of PUT /dsa/progress/two-sum
{
    "room": "42",
    "result": {
        "solved": true,
        "language": "python",
        "day": "2027-01-15",
        "submission": {
            "id": "7f8b2c1e-3d4a-4b5c-8d6e-9f0a1b2c3d4e",
            "code": "def two_sum(nums, target): ...",
            "passed": 12,
            "total": 12
        }
    }
}
```

- `room` is the room in which you pressed Submit. For a room with an interview the answer is 409, and nothing is saved.
- `language` is `java`, `python`, `cpp` or `typescript`.
- `day` is the date where the person is. It is optional, and is left out if it is not today anywhere on earth.
- `submission` is optional. Make a new `id` for each Submit. The same `id` is saved only once. `code` has up to 20,000 characters.

> [!NOTE]
> The browser reports these results, so they prove nothing. Do not use them to judge a candidate.

## Your account

These routes are only about the person who asks.

| Route | What it does |
| --- | --- |
| `GET /account` | What you have, as numbers in `counts`. `started` is true when your data is deleted but your login is not. |
| `GET /account/data` | One part of a copy of your data, in `data`. Send `?from=` with `next` to get the next part, until it is `null`. `owner` is your user id. The rest of a very large board comes in `moreShapes`. |
| `POST /account/delete` | Deletes your account. Body: `confirm` with the text `DELETE`. |

One request to delete works for about 15 seconds. It returns `state`: `working` means that you have to ask again, and `done` that everything is gone. `left` is the number of rooms that remain. `notTold` has the email addresses of candidates who were not told that their interview is cancelled. After an error you can also ask again. It goes on where it stopped. The answer is 409 while a recording is not ready. All recordings are checked first, so usually nothing is deleted then. If a new recording starts at that moment, some older ones can be gone already.

After the end, open a WebSocket connection once with the old token. It is refused, and the server closes the boards that are gone. Without this it does so within a minute.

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

Someone who does not own an ordinary room and is not a member also needs `?key=` with the id of the call to see a shared recording. It is part of the link that the host copies.

## AI

The key of the user is part of the body, as `ai` with `provider`, `apiKey` and `model`. The provider is `anthropic`, `openai`, `xai` or `groq`. The server does not save it.

| Route | What it does |
| --- | --- |
| `POST /ai-chat` | Body: `messages`, 1 to 20, `ai`, and optionally `board`, the diagram as text with up to 12,000 characters. Returns `content`. |
| `POST /ai/check` | Body: `ai`. Sends one short message to see if the key works |
| `POST /ai/dsa-hint` | A hint in words for somebody who practises a DSA problem. Body: `reason` (`asked`, `quiet` or `failed`), `problem` and `code` as text, `language`, `result` with what the last run said or `null`, `changed` for whether the code is another one since the last hint, `messages` with up to 10 hints and answers so far, and `ai`. Returns `hint`. Nothing is saved. |
| `POST /api/livekit/token` | Starts a call with the AI interviewer. Body: `roomName`, the number of the room, or nothing to talk without a room. Returns `token`, `roomName` and `url` for LiveKit, and `call` with `id` and `msLeft`. The token is valid for 5 minutes, only for joining. |
| `POST /api/livekit/calls/:id/alive` | Send it every minute while you are in the call, and once with `left` as `true` when you leave. Returns `msLeft`, or `null` when the call is over. |

`msLeft` is the time until the call has to end, in milliseconds. Every start gets 4 hours. The answer is 403 when the AI may not be in the room now: in an interview while it is off, before the start, after the finish, and as long as there is no problem. It is 429 when the voice minutes of the month are used up. Then `again` says when new ones come. You still get into a call that runs, also after a reload. If the signs stop, the server asks LiveKit whether you are still in the call, and stops counting if you are not.

Errors from the AI also have a `code`: `AI_KEY_MISSING`, `AI_KEY_REJECTED`, `AI_MODEL_UNAVAILABLE`, `AI_LIMIT`, `AI_REFUSED` or `AI_FAILED`.

## Code and slides

| Route | What it does |
| --- | --- |
| `POST /code/run` | Runs Java or C++. Body: `language` (`java` or `cpp`), `code` and `input`. Returns `outcome`, `output` and `errors`. |
| `POST /generate-ppt` | Body: `slides`. Returns a PowerPoint file |

The `outcome` is `finished`, `compile_error`, `crashed`, `stopped` or `too_much_output`. The status is 200 in all these cases, because the server did its job.

## For the server itself

| Route | What it does |
| --- | --- |
| `GET /health` | Says that the server is awake: `{"status":"ok"}`. No login, and it does not ask the database. The WebSocket server has the same route. |
| `GET /health/database` | Says if the database answers: 200 with `{"status":"ok"}`, or 503 with `{"status":"down"}`. No login. The answer can be 10 seconds old. |
| `POST /reminders/run` | Hands the reminders of the next three days to the email service. Send `Authorization: Bearer` with the value of `REMINDER_SECRET`. Returns `checked`, `failed` and `more`. |
| `POST /email-events` | Only for Amazon SNS, which reports emails that came back. 404 without `EMAIL_EVENTS_TOPIC_ARN`, and 403 when the message is not signed for that topic. |

The [daily job](/docs/deployment#emails-and-reminders) calls `/reminders/run`. It also deletes the login of accounts where only that was left, stored pictures of rooms that are gone, and voice calls of earlier months. Those that failed are counted in `failed` too. Calling it twice is safe. With a wrong secret, or without one on the server, the answer is 403. If something failed, it is 502, so that the job tries again.

## Limits

| Route | Limit for each person |
| --- | --- |
| All routes that need a login, together | 1,000 in a minute |
| `GET /account` | 20 in a minute |
| `GET /account/data` | 200 in 10 minutes |
| `POST /account/delete` | 10 in a minute |
| `POST /code/run` | 15 in a minute, 2 at the same time. All people together: 4 at the same time, and 12 waiting for up to 20 seconds |
| `POST /generate-ppt` | 10 in a minute |
| `POST /ai-chat` | 20 in a minute |
| `POST /ai/check` | 10 in a minute |
| `POST /ai/dsa-hint` | 10 in a minute |
| `POST /interviews/:roomId/review` | 5 in 10 minutes |
| `POST /interviews/invites/accept` | 10 in a minute |
| `POST /teams` | 10 in a minute |
| `POST /teams/invites/accept` | 10 in a minute |
| `POST /teams/:teamId/invites` | 20 in a minute |
| `POST /teams/:teamId/invites/email` | 20 in a minute, and 20 emails in a day together with emails to candidates. One in 10 minutes to the same address |
| `POST /interviews/:roomId/invitation` | 20 emails in a day, together with emails about changes |
| `POST /pictures/:roomId` | 60 in an hour |
| `GET /pictures/:roomId/:picture` | 600 in a minute |
| `POST /rooms/:roomId/call` | 20 in a minute |
| `POST /rooms/:roomId/join` | 20 in a minute |
| `POST /reminders/run` | 20 in a minute for everyone together |
| `GET /room/:slug` | 600 in a minute for everyone together |
| `POST /api/livekit/token` | 20 in a minute. The minutes of a month are on the page [Limits](/docs/limits#ai) |
| `POST /api/livekit/calls/:id/alive` | 30 in a minute |

The code for a run has up to 150,000 characters and the input up to 10,000. Output and errors are cut at 50,000 characters each.
