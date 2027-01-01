# ADR 055: A Status Site of Its Own

## Status
Accepted. Built, not yet online.

## Context
Nobody could see if QuickDraw was up. Both servers answer `/health`, but they say "ok" without the database too, and nothing remembers a past outage. Grafana is inside the cluster and not public, and it goes down with the cluster.

## Decision
**One Cloudflare Worker with a D1 database** (`apps/status`). It runs apart from Vercel and AWS. Once a minute it checks the website, the API, the drawing server and the database, and keeps 90 days.

**A new open address, `GET /health/database`.** It says only up or down. The answer is kept for 10 seconds and a question that hangs is not sent again, so strangers cannot load the database with it. `/health` stays as it was: Kubernetes uses it, and restarting a server does not bring a database back.

**A part is down after two failed checks in a row.** One lost request is not an outage. The outage then counts from the first of them.

**What we do not know is never shown as up.** Without a check in the last 5 minutes the page says "No recent checks". Days without data are grey. Percentages are rounded down.

**No row for each check**, only one for each part and day, and one for each outage. That is about 12,000 to 20,000 written rows a day.

## Alternatives
- **A page on the site itself.** It goes down together with the site, and remembers nothing.
- **A service such as Better Stack.** Less work, and it sends emails. But one more account, and its design instead of ours.

## Consequences
- When Cloudflare fails, this page fails too. The API and the drawing server are behind Cloudflare as well.
- When the API is down, "Saved work" is down too, because only the API can ask the database.
- An outage of less than a minute or two can stay unseen.
- It sends no alerts. Clerk, Stream and LiveKit are not checked, the page links to their own status pages. Running Java and C++ is not checked either: an honest check would run a program every minute.
