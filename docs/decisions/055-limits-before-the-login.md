# ADR 055: Limits Before and After the Login Check

## Status
Accepted

## Context
Expensive routes had a limit for each person, but many others had none. All limits came after the login check, which writes to the database. So one person could keep the server busy with requests to any route. CodeQL reported this as "performs authorization, but is not rate-limited" for every route.

## Decision
**One limit before the login check.** The same login may send 1,000 requests in a minute. It is the first thing after the headers for other websites, so a request that is too much is not even read. Each copy of the server counts for itself in its memory or in Redis, like all limits (`limitOf`).

**One limit inside the login check,** after the signature and before the database: 1,000 requests in a minute for each person. Somebody can get several logins, so the first limit is not enough. It covers every route, and new routes get it by themselves.

**Expensive routes keep their own, smaller limit.** `GET /room/:slug` needs no login and had none. It now has one for everyone together. The site does not use this route.

1,000 is far more than the site sends. An open board asks about 24 times in a minute, and the largest limit of a single route is 600.

## Alternatives
- **A limit for each internet address.** Behind a load balancer all people can have the same address. Then one of them could lock out everyone. Trusting the header with the real address is only safe if the number of proxies is known, and it is different on Render and on AWS.
- **The user id from a login that was not checked yet.** Then anybody could use up the requests of somebody else.

## Consequences
- Somebody who sends a different made-up login each time is not stopped by these limits. Such a request costs one check of a signature and never reaches the database. Stopping a real flood is the work of what stands in front of the servers.
- Each request with a login asks Redis two more times. If Redis does not answer, each copy counts for itself.
