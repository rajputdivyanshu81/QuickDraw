---
title: Run it on your computer
description: Install QuickDraw, set up the database and sign-in, and start the site and both servers.
---

## What you need

- [Node.js](https://nodejs.org) 22
- [pnpm](https://pnpm.io) 9
- [Docker](https://www.docker.com), for a PostgreSQL database
- A free [Clerk](https://clerk.com) application, for sign-in

## Install

```bash
git clone https://github.com/rajputdivyanshu81/QuickDraw.git
cd QuickDraw
pnpm install
```

Start a PostgreSQL database on port 5432:

```bash
docker compose up -d db
```

## Settings

Each app reads its settings from a file called `.env`. Copy the three examples:

```bash
cp apps/excelidraw-frontend/.env.example apps/excelidraw-frontend/.env
cp apps/http-backend/.env.example apps/http-backend/.env
cp apps/ws-backend/.env.example apps/ws-backend/.env
```

Then fill in these values:

1. The two keys of your Clerk application: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` for the site, and `CLERK_SECRET_KEY` in both backends.
2. `DATABASE_URL` in both backends. The user, the password and the name of the database are in `docker-compose.yml`.

```bash Form of the database address
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/quickdraw?schema=public"
```

The page [Environment variables](/docs/environment) has the full list.

> [!WARNING]
> Never commit a `.env` file. Only the `.env.example` files belong in the repository, without real values.

## Create the tables

```bash macOS and Linux
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/quickdraw?schema=public" pnpm --filter @repo/db exec prisma migrate deploy
```

```powershell Windows PowerShell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/quickdraw?schema=public"
pnpm --filter @repo/db exec prisma migrate deploy
```

## Start it

```bash
pnpm exec turbo dev --filter=excelidraw-frontend --filter=http-backend --filter=ws-backend
```

| App | Address |
| --- | --- |
| Site | http://localhost:3000 |
| HTTP server | http://localhost:3001 |
| WebSocket server | ws://localhost:8080 |

Open the site, sign up, and make a room.

## Optional parts

Drawing, notes, chat and interviews work without any other key. So does running code: the browser downloads Python from the internet, and Java and C++ go to public services.

- **Video calls** need `STREAM_API_KEY` and `STREAM_API_SECRET` in `apps/http-backend/.env`. Without them, the app says that calls are not set up.
- **Emails** need `BREVO_API_KEY` and `EMAIL_FROM` in `apps/http-backend/.env`. Set `SITE_URL` to `http://localhost:3000`, so that the links in emails lead to your computer. Without a key, nothing about email is shown.
- **The AI interviewer with voice** is an app of its own. LiveKit carries the sound. It can run on your computer, so that your tests use no minutes of a LiveKit project.

  On Windows, download the file for Windows from the [releases of LiveKit](https://github.com/livekit/livekit/releases) and unpack it. Start it in a window of its own, and leave that window open:

  ```powershell Windows PowerShell
  .\livekit-server.exe --dev --bind 127.0.0.1 --node-ip 127.0.0.1
  ```

  On macOS and Linux, Docker can start it. So far we have tested the sound only with the program for Windows:

  ```bash macOS and Linux
  docker compose up -d livekit
  ```

  Then make the settings of the app:

  ```bash
  cp apps/ai-interviewer-agent/.env.example apps/ai-interviewer-agent/.env
  ```

  Put these three into `apps/http-backend/.env` and `apps/ai-interviewer-agent/.env`:

  ```bash
  LIVEKIT_URL="ws://127.0.0.1:7880"
  LIVEKIT_API_KEY="devkey"
  LIVEKIT_API_SECRET="secret"
  ```

  Then allow the microphone for `http://localhost:3000` in the browser, with the button to the left of the address. Do this in every window of your test, also for an interviewer who only listens. Without it, Chrome on Windows cannot reach LiveKit on your own computer.

  Deepgram turns speech into text and back. It has no version for your computer, so `DEEPGRAM_API_KEY` needs a real key. A call needs about 2 GB of free memory. Then start the app:

  ```bash
  pnpm --filter ai-interviewer-agent dev
  ```

- **These docs** are in `apps/docs`. They open at http://localhost:3006:

  ```bash
  pnpm --filter docs dev
  ```

## Check your changes

```bash
pnpm lint
pnpm check-types
pnpm test
```

## Problems

| Problem | What to try |
| --- | --- |
| "QuickDraw is starting up. Try again in a moment." | The HTTP server cannot reach the database. Check that Docker runs, and check `DATABASE_URL`. |
| The answer is always 403 | The site and the backends use keys of two different Clerk applications. |
| "Can't reach the drawing server" | Start `ws-backend`, and check `NEXT_PUBLIC_WS_URL`. |
| Errors about a missing table or column after an update | Run [Create the tables](#create-the-tables) again. An update can bring new migrations. |
| A port is in use | Stop the other program. For the backends you can also set `PORT`. |
| Every page crashes after a build on Windows | Run the build from a path with a capital drive letter, such as `C:\QuickDraw`. |
