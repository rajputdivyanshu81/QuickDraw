# QuickDraw System Design

How the parts of QuickDraw work together. The reasons are in the [decision records](decisions).

## The parts

| Part | What it does |
|---|---|
| `excelidraw-frontend` | The site. Draws the board on an HTML canvas |
| `http-backend` | The API: rooms, interviews, practice, teams, emails |
| `ws-backend` | The drawing server: drawings, pointers, chat, shared code, interview stages |
| `worker` | Optional. Sends emails and reminders in the background (ADR 039) |
| `code-runner` | Optional. Runs Java and C++ in our own container (ADR 040) |
| PostgreSQL | Holds everything that must not be lost |
| Redis | Optional. Connects several copies of the API and of the drawing server (ADR 038) |

Clerk does the logins, Stream the video calls and LiveKit the AI voice interviewer.

## How a drawing travels

1. The browser connects to the drawing server with a login token from Clerk, and joins the room. The server checks in the database who may look and who may edit.
2. The browser shows a new shape at once, and sends it as one event: `chat` for a new shape, `update_shape` or `delete_shape`. The name `chat` is from the first version. Messages between people are `group_message`.
3. The server checks the event, saves it, and only then sends it to everyone in the room. The browser keeps it until the server answers `saved`, so nothing is lost while the database is away (ADR 050).
4. After a lost connection the browser loads the whole board again and keeps what it changed meanwhile.

Pointers and the laser are sent at most 20 times a second and never saved.

## Many people at once

- **Several servers.** With `REDIS_URL` set, a room can be open on more than one drawing server. Redis carries the messages between them and counts the limits of the API. It never holds the only copy of anything.
- **A server that stops** first waits for the drawings that are on their way (ADR 038).
- **Database.** Every search for the drawings of a board uses an index. Pictures can be kept in a store like Cloudflare R2 instead of the database (ADR 042).
- **Ready and off.** A read-only copy of the database for large downloads, never for questions about who may enter (ADR 047). A history of the boards in Kafka, with room number, kind of change and time (ADR 048). Linkerd and Chaos Mesh (ADR 049).
- **Later.** `Chat` in parts, when it no longer fits into the memory of the database. On the way to 10,000 people Redis limits us first: the pointers of a room should be sent together. The tests are in [apps/load-tests](../apps/load-tests/README.md).

## Where it runs

Now the site is on Vercel, the two servers are on Render and the database is on Neon. Everything for a larger setup on AWS and Cloudflare is written down in [infra](../infra/README.md). It runs the same code with other settings. GitHub builds and checks the images of the servers, and puts them into the image store of AWS once it knows the account.

## Security

- **Login.** Every connection, and every request for someone's data, needs a valid token from Clerk. Without one there are only the health check, the look for a board by its name, and two routes for other services, which prove themselves with a secret or a signature.
- **Rooms.** `getRoomAccess` in `packages/db` is the only place that decides who may open a room, for both servers (ADR 035). Someone who is removed loses the open board at once. After they were taken out of a team, or if that message gets lost, it is within a minute after something happens there.
- **Input.** Zod checks every message before anything else happens with it.
- **Monitoring** records no names, emails, drawings or code (ADR 041).

## Shared Code Events

See ADR 011. Binary Yjs data is sent as base64.

| Event | From browser | From server |
|---|---|---|
| `code_sync` | `stateVector`: what this tab already has | `update`: what it lacks, `stateVector`: what the server has, `awareness`: other cursors |
| `code_update` | `update`: new edits | The same, to everyone else in the room |
| `code_awareness` | `update`: this tab's cursor and name | The same, to everyone else; also sent when someone leaves |
| `code_error` | | `reason`: `unavailable` (sync again), `invalid` or `too_large` (edit refused) |
