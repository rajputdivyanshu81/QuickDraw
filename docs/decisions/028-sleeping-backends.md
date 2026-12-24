# ADR 028: Sleeping Backends

## Status
Accepted.

## Context
`http-backend` and `ws-backend` run on Render's free plan. A free server sleeps after 15 minutes without traffic. The next request wakes it, which takes from half a minute to a minute. The first person of the day saw "Opening the room..." for that time, with no reason given.

Render gives a workspace 750 free hours a month, shared by all its free servers. When they are used up, it turns all of them off until the next month.

| Awake | Hours in a month of 31 days |
|---|---|
| Both servers all day | 2 x 744 = 1,488 |
| Both servers 10 hours a day | about 635, with the 15 minutes before they fall asleep |

So keeping both awake all day would take the site down for half of every month.

## Decision
**Both backends answer `GET /health`** to anyone, without the database and without details.

**Opening any page wakes both servers** (`lib/wake-backends.ts`). It runs once for each page load, and nothing waits for it. It gives up after 90 seconds without an error.

**A room connects at once, as before.** Render holds the connection while the server starts. If the server has not answered after 4 seconds, the room says that it is waking up. When it answers, the room tries again at once instead of at its next turn.

**Pages wait for a server that is starting.** A request gives up after 20 seconds, which is less than a start takes. That time now counts from when the server is awake (`awake` in `lib/interviews-api.ts`). Meanwhile the page says that the server is waking up. If the host refuses a request during the start, reading is tried again. A change is never sent twice.

**A bot keeps both awake from 10:00 to 20:00 India time.** It is a job for each server on cron-job.org that calls `/health` every 10 minutes. Outside those hours the wake-up above is enough.

**No `healthCheckPath` in `render.yaml`.** Render checks today that the port is open, which is enough. With a path it also restarts a server that answers slowly for a minute, and its docs do not say whether those requests count as traffic. If they did, both servers would stay awake and use up the free hours.

## Alternatives
- **GitHub Actions as the bot.** Scheduled runs come late or not at all when GitHub is busy.
- **Wait for `/health` before connecting.** It makes everyone wait longer, also when the servers are awake.
- **Paid servers.** They never sleep. This is the right step once interviews depend on it, and then the bot can go.

## Consequences
- The bot leaves about 115 hours a month for visits outside its hours. Every visit to any page uses at least 15 minutes of both servers. Other free servers in the same workspace share the hours. If they run low, give the bot fewer hours.
- The bot stops a request after 30 seconds, so its first call of the day may fail. It wakes the server anyway.
- Set up the bot only after both backends are released. Without `/health` every call fails, and cron-job.org turns a job off after more than 25 failures in a row.
- If the free hours run out, both servers are off and no request can wake them.
