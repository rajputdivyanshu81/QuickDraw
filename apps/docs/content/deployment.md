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
- Run **one** copy of each server, or set the same `REDIS_URL` for all copies of both. The WebSocket server keeps the connections and the open code documents in memory. See [Architecture](/docs/architecture#limits-of-this-design).
- Both servers answer `GET /health` without a login, and without asking the database.
- Your host must allow WebSocket connections. The server sends a ping every 30 seconds.
- Give the WebSocket server 30 seconds to stop. When it gets the signal to shut down, it waits for the last drawings and saves the code that is still in memory. That mostly takes less than a second, and never more than 24.

### Many people

For several copies of each server on AWS, with Kubernetes and Terraform, start with the [guide in `infra`](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/infra/README.md). It is checked without an AWS account, but nobody has run it there yet. The [load tests](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/apps/load-tests/README.md) show how many people your servers can carry.

### Run the servers in Docker

The `Dockerfile` in the main folder makes an image for each server. Render does not use it. `apps/code-runner` has a `Dockerfile` of its own, see [ADR 040](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/docs/decisions/040-own-code-runner.md).

| Target | What it is | Port |
| --- | --- | --- |
| `http-backend` | HTTP server | `PORT`, or 3001 |
| `ws-backend` | WebSocket server | `PORT`, or 8080 |
| `worker` | Sends emails and reminders. Only needed with [these settings](/docs/environment#emails-through-aws-and-a-worker) | `PORT`, or 8081. Only a health check |
| `ai-interviewer-agent` | AI interviewer with voice | `PORT`, or 8080. Only a health check |
| `migrate` | Runs the database migrations once and ends | None |

Build and start one:

```bash
docker build --target http-backend -t quickdraw-http-backend .
docker run -p 3001:3001 -e DATABASE_URL="..." -e CLERK_SECRET_KEY="..." quickdraw-http-backend
```

- Give the [environment variables](/docs/environment) to `docker run` or to your host. The images hold no settings and no keys.
- For every update, run `migrate` with `DATABASE_URL` first, then start the new servers.
- These images do not run as root, and need no write access to their own files.
- Give the servers 30 seconds to stop: `docker stop -t 30`. Docker alone waits only ten. They need the time to finish requests and to save.

To try both servers with an empty database and Redis on your computer, use a test key of Clerk:

```bash
CLERK_SECRET_KEY="sk_test_..." docker compose --profile servers up --build
```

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

## Pictures on boards

This part is optional. Without it, pictures are kept in the database, inside the drawing. With it, new pictures go to a store such as [Cloudflare R2](https://developers.cloudflare.com/r2/), and the database stays small. Older pictures stay where they are.

1. Make a bucket in R2. Keep it private. Use a bucket of its own for each database, because pictures of rooms that are not in the database get deleted.
2. In the settings of the bucket, add this CORS policy with the address of your site. Without it, browsers refuse to send and show pictures.

   ```json
   [{ "AllowedOrigins": ["https://your-site.example"], "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["content-type"] }]
   ```

3. Make an API token for R2 that can read and write objects in this bucket only.
4. Set `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` on the HTTP server. The endpoint is `https://<account id>.r2.cloudflarestorage.com`, without the name of the bucket.
5. Release the site before you set them. An older site does not show the new pictures.

> [!WARNING]
> Do not take the settings away again. Pictures in the store cannot be shown without them, and are not deleted with their rooms.

The [daily job](#emails-and-reminders) also looks for pictures that arrived just after their room was deleted, and deletes them.

## Site

The site is a normal Next.js app in `apps/excelidraw-frontend`. On [Vercel](https://vercel.com), choose that folder as the root directory. Use addresses with encryption for the servers:

- `NEXT_PUBLIC_HTTP_BACKEND` starts with `https://`
- `NEXT_PUBLIC_WS_URL` starts with `wss://`

They are read during the build, so build again after a change.

## Docs

These docs are in `apps/docs`. They need no environment variables and no server.

## Status site

Optional. `apps/status` is a small page that says if everything is up, with 90 days of history. It runs on Cloudflare Workers, apart from the site and the servers, so it stays up when they fail. The steps are in [its README](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/apps/status/README.md).

## AI interviewer with voice

Run `apps/ai-interviewer-agent` as a program that is always on. It connects to LiveKit by itself. `render.yaml` does not include it.

A free LiveKit project has 5,000 minutes a month for all people together, and then lets nobody in. Set `VOICE_MINUTES_PER_MONTH` to the number of your plan in the [HTTP server](/docs/environment#http-server). Then QuickDraw counts them, and says before a start when new ones come. For more minutes, take a larger plan or run [LiveKit on your own server](https://docs.livekit.io/transport/self-hosting/), which has no limit.

## Check it

1. Sign in and make a room.
2. Open the same room in another browser with another account. Draw in both.
3. Reload one of them. The drawing must still be there.
4. Solve a DSA problem with **Submit**. It must be marked as solved in the list.
5. If you use emails, book an interview with an address of your own and press **Send invitation**. Check the link in the email.
6. If you use Stream, start a call and record for a few seconds.
