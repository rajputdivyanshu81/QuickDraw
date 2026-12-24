---
title: Deployment
description: Put your own copy of QuickDraw on the internet, in the right order.
---

A full copy has a PostgreSQL database, the two servers, and the site. The AI interviewer with voice is optional.

## Order

1. Run the database migrations.
2. Deploy the HTTP server and the WebSocket server.
3. Deploy the site.
4. Set up [reminders](#emails-and-reminders), if you want emails.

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
- Both servers answer `GET /health` without a login, and without asking the database.
- Your host must allow WebSocket connections. The server sends a ping every 30 seconds.
- Give the WebSocket server time to stop. When it gets the signal to shut down, it saves code that is still in memory, for up to ten seconds.

### Servers that sleep

`render.yaml` uses the free plan of Render. A free server sleeps after 15 minutes without traffic, and needs up to a minute to start. When someone opens any page of the site, it wakes both servers and says so if it takes long. You do not need to set this up.

To keep the servers awake at certain hours, let a service such as [cron-job.org](https://cron-job.org) call `/health` on each server every 10 minutes. All free servers in one workspace of Render share 750 hours in a month. Two servers that are awake all day use about twice that, and Render turns them off when the hours are used up. So choose a part of the day, or a paid plan. Set this up after both servers are released.

## Emails and reminders

This part is optional. Without it, interviewers copy the invitation and send it themselves.

1. Make an account at [Brevo](https://www.brevo.com), confirm a sender address and create an API key.
2. Set `BREVO_API_KEY` and `EMAIL_FROM` on the HTTP server. On Render they are in the environment of `http-backend`.
3. Set `SITE_URL` to the address of your site. Otherwise the links in emails lead to the public QuickDraw site. It is not in `render.yaml`, so add it yourself.
4. Set `REMINDER_SECRET` on the HTTP server to a long random text.
5. In your repository on GitHub, open **Settings**, **Secrets and variables**, **Actions**. Add the secret `REMINDER_SECRET` with the same text, and the variable `BACKEND_URL` with the address of the HTTP server.
6. Open **Actions**, choose **Interview reminders** and run it once by hand. It must end without an error.

The job is in `.github/workflows/reminders.yml` and runs once a day. Brevo keeps an email for up to three days, so the job hands over the reminders of interviews that start in that time. For an interview that starts within three days, the server does this directly after the invitation.

> [!NOTE]
> Without the two settings on GitHub, the job ends without doing anything. Then an interview gets no reminders if you invite the candidate more than three days ahead. GitHub also turns off such jobs in a public repository after 60 days without activity.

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
4. Solve a DSA problem with **Submit**. It must be marked as solved in the list.
5. If you use emails, book an interview with an address of your own and press **Send invitation**. Check the link in the email.
6. If you use Stream, start a call and record for a few seconds.
