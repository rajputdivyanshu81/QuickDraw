---
title: WebSocket events
description: How to connect, every event that a browser may send, and every event that the server sends.
---

The WebSocket carries everything that happens live: drawing, chat, shared code, the stages of an interview and who is in the call.

## Connect

The token from Clerk is part of the address:

```text
ws://localhost:8080?token=<session token from Clerk>
```

The server checks the token before it opens the connection. If the token is not valid, or the account was deleted, it answers with 401. If it cannot reach the database, it answers with 503. A browser shows both as a connection that did not open. The server sends a ping every 30 seconds and ends connections that do not answer. Browsers answer by themselves.

A message may have at most 32 MiB. If it is longer, the server closes the connection with the code 1009.

Every message is JSON text with a `type`. After connecting, join a room:

```json
{ "type": "join_room", "roomId": "42" }
```

You then get `room_access`, which says what you may do. If you are new in the room, everyone in it gets `room_people` with the number of other people. If something is wrong, you get `room_denied` or `room_error`. You can send events for the room directly after `join_room`. They wait until the check is done.

> [!NOTE]
> The server checks every message with the schema `ClientMessageSchema` in `packages/common/src/types.ts`. It ignores messages that do not fit, and does not answer them.

## Events you send

All of them have a `roomId`. It is the number of the room or its name, and you get it back in the same form.

### Room and board

| Type | Fields | What it does |
| --- | --- | --- |
| `join_room` | | Opens the room. A name that does not exist yet makes a new ordinary room, and you own it. An unknown number does not. |
| `leave_room` | | Leaves the room |
| `chat` | `message` | A **new shape**, as JSON text with a `shape` that has an `id` |
| `update_shape` | `shape` | Replaces the shape with the same `id` |
| `delete_shape` | `shapeId` | Removes a shape |
| `laser_pointer` | `x`, `y` | Position of the laser pointer |
| `pointer` | `x`, `y` | Where your mouse is on the board. It is never saved. Send at most 20 in a second, and none while you are alone. |
| `room_people` | | Asks how many other people are in the room |
| `room_deleted` | | Send it after you deleted a board over HTTP. If the room is not in the database any more, the server closes it for everyone. Otherwise nothing happens. |
| `sharing_changed` | | Send it after you changed the sharing of your board over HTTP. The server checks everybody in the room again. |
| `group_message` | `message` | A text message in the chat, 1 to 10,000 characters |
| `call_presence` | `inCall` | Says whether this tab is in the video call |

```json A new rectangle
{
    "type": "chat",
    "roomId": "42",
    "message": "{\"shape\":{\"id\":\"b7c1\",\"type\":\"rect\",\"x\":10,\"y\":20,\"width\":160,\"height\":90,\"color\":\"black\"}}"
}
```

The `id` of a shape has 1 to 64 letters, digits or hyphens.

### Interviews

Only interviewers can use these, except `interview_refresh`. Events from others are ignored.

| Type | Fields | What it does |
| --- | --- | --- |
| `interview_stage` | `stage`, `minutes` | Goes to a stage. `minutes`, from 0.5 to 180, starts a countdown. Leave it out for none. |
| `interview_pause` | `paused` | Stops the countdown, or goes on |
| `interview_refresh` | | Asks for the current state. From an interviewer, everyone else gets it too. |
| `member_removed` | `userId` | Checks again whether this person may be here. Send it after you removed them over HTTP. |

The stages are `CLARIFY`, `ENTITIES`, `DIAGRAM`, `CODE`, `EXTEND` and `DONE`.

### Shared code

The content is [Yjs](https://yjs.dev) data in base64.

| Type | Fields | Limit |
| --- | --- | --- |
| `code_sync` | `stateVector` | 64 KB |
| `code_update` | `update` | 1 MB. The whole document of a room also has at most 1 MB. |
| `code_awareness` | `update` | 4 KB. Cursors and selections |

Send `code_sync` first. The answer has everything that you do not have yet.

## Events you get

| Type | Fields | When |
| --- | --- | --- |
| `room_denied` | `reason`: `missing`, `denied`, `finished`, `deleted` or `account` | The room does not exist, you may not open it, the interview is over for the candidate, the owner deleted the board, or your own account was deleted. After `account` the server closes the connection. |
| `room_access` | `id`, `role`, `canEdit` | You joined, or the owner changed what you may do. `id` is the number of the room. With `canEdit: false` the server ignores your shapes and code. |
| `room_people` | `others` | Someone came or went, or you asked. The number of other people in the room. Someone with two windows counts once. |
| `room_error` | | The room could not be checked after three tries |
| `chat` | `message` | Someone added a shape |
| `update_shape` | `shape` | Someone changed a shape |
| `delete_shape` | `shapeId` | Someone removed a shape |
| `laser_pointer` | `userId`, `name`, `x`, `y` | Someone else moves the laser pointer |
| `pointer` | `userId`, `name`, `x`, `y` | Someone else moves their mouse on the board |
| `group_message` | `message`, `userId`, `name`, `id` | A text message |
| `call_people` | `people` | Who is in the call has changed. Each person has `userId` and `name`. |
| `interview_state` | `stage`, `stageEndsAt`, `startedAt`, `endedAt`, `pausedSeconds`, `aiEnabled`, `aiPaused`, `revealedHints`, `serverNow` | The interview has changed, or you asked |
| `code_sync` | `update`, `stateVector`, `awareness` | Answer to your `code_sync` |
| `code_update` | `update` | Someone typed |
| `code_awareness` | `update` | Someone moved their cursor |
| `code_error` | `reason`: `invalid`, `too_large` or `unavailable` | Your code change was not taken |

All events also have the `roomId`. You also get your own shapes and text messages back. You do not get your own laser pointer or pointer back.

## Good to know

- **Order:** a shape is saved first and then sent. A shape that you get is already in the database.
- **Older shapes** are not sent over the WebSocket. Get them with [`GET /chats/:roomId`](/docs/api/http#rooms-and-boards).
- **Time:** count down to `stageEndsAt` with `serverNow`, not with the clock of the browser.
- **Lost connections:** the server does not remember what you missed. Join again, load the shapes, and send `code_sync` again. The app does this by itself, with a pause of up to 15 seconds between two tries.
- **After an interview has finished,** drawing and code from the candidate are ignored. From 15 minutes after the finish, a candidate who joins gets `room_denied` with `finished`.
- **Looks:** `fill: true`, `dash: true`, `stroke` (`thin` or `thick`) and `textSize` (`small` or `large`). A missing field means the usual look. Which shapes have which field is in `draw/style.ts`.
- **Rectangles and circles** can have a `label`, the words inside.
- **Arrows** can have `fromId` and `toId`, the shapes at their ends, and a `label`. The saved points of a joined end are only where it was last. Each browser works out the real place, so moving a shape sends that shape only.
- **Awake or not:** `GET /health` on the same address answers without a login. It wakes a server that sleeps.
