---
title: Deployment
description: Put your own copy of QuickDraw on the internet, in the right order.
---

A full copy has a PostgreSQL database, the two servers, and the site. The AI interviewer with voice is optional.

## Order

1. Run the database migrations.
2. Deploy the HTTP server and the WebSocket server.
3. Deploy the site.

Keep this order for every update. New code may need tables or columns that only the migration creates.

## Database

Use any PostgreSQL database that both servers can reach. Then, with `DATABASE_URL` set to its address:

```bash
pnpm --filter @repo/db exec prisma migrate deploy
```

> [!WARNING]
> A database from **before the interview release** needs one extra step first. It has some of the tables already, so the migration fails without it. Follow [Deploy order](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/docs/decisions/009-lld-foundation.md#deploy-order). A new database does not need this.

## Servers

`render.yaml` describes both servers for [Render](https://render.com). On another host, use these commands:

| | HTTP server | WebSocket server |
| --- | --- | --- |
| Build | `pnpm install && pnpm --filter http-backend build` | `pnpm install && pnpm --filter ws-backend build` |
| Start | `pnpm start` in `apps/http-backend` | `pnpm start` in `apps/ws-backend` |
| Port | `PORT`, or 3001 | `PORT`, or 8080 |

- Set the [environment variables](/docs/environment) in the settings of your host, not in a file in the repository.
- Run **one** copy of the WebSocket server. It keeps the connections and the open code documents in memory. See [Architecture](/docs/architecture#limits-of-this-design).
- Your host must allow WebSocket connections. The server sends a ping every 30 seconds.
- Give the WebSocket server time to stop. When it gets the signal to shut down, it saves code that is still in memory, for up to ten seconds.

## Site

The site is a normal Next.js app in `apps/excelidraw-frontend`. On [Vercel](https://vercel.com), choose that folder as the root directory. Use addresses with encryption for the servers:

- `NEXT_PUBLIC_HTTP_BACKEND` starts with `https://`
- `NEXT_PUBLIC_WS_URL` starts with `wss://`

They are read during the build, so build again after a change.

## Docs

These docs are in `apps/docs`. They need no environment variables and no server.

## AI interviewer with voice

Run `apps/ai-interviewer-agent` as a program that is always on. It connects to LiveKit by itself. `render.yaml` does not include it.

## Check it

1. Sign in and make a room.
2. Open the same room in another browser with another account. Draw in both.
3. Reload one of them. The drawing must still be there.
4. If you use Stream, start a call and record for a few seconds.
