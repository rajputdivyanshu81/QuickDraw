# ADR 041: Seeing What Breaks Without Recording Private Things

## Status
Accepted. Builds on ADR 016 and 038.

## Context
Errors were only written to the console of the host. With several copies of each server nobody would read them all, and there were no numbers at all.

The logs also held private things already. We reproduced these before changing anything:
- Broken JSON in a request or a WebSocket message: Node repeats a piece of it in the error, so a piece of an AI key or of a candidate's code.
- A login without a user id: its name and email address.
- A message for a room that the sender is not in: the name of the board.
- A wrong `%` in an address: that part of the address.
- A call that Prisma refuses to make repeats all of its arguments. None of our tests could cause one from outside.

## Decision
**Every part is off until its setting is there**, and its library is not loaded before that: `METRICS_PORT`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `LOG_FORMAT=json`, and `NEXT_PUBLIC_SENTRY_DSN` for the site.

**The console is cleaned always, except on a developer's computer.** The places that write stay as they are. One function, `@repo/common/clean`, cleans for the logs and for the reports.

**Only what our code wrote is kept.** An AI key may be any text of 8 to 400 characters, so no pattern can find them all. From an error we keep its name, code, the places in the code, and the line that says what is wrong without everything in quotes. Objects are left out, because one can be a login or a request. Patterns for emails, tokens, addresses and long words come on top of that. A refused login writes only its reason, because the message of whoever checked it may repeat the login.

**We write the reports and traces ourselves.** The clients of Sentry collect requests, headers and addresses unless each is turned off, so we use only `@sentry/core` to build and send the envelope. The ready-made OpenTelemetry instrumentation records whole addresses and SQL. Ours has the pattern of the route, the status, and names such as `Room.findUnique` or `publish`. Trace ids that come with a request are ignored: a stranger could turn on tracing for everything.

**Metrics are on a port of their own.** Labels are only words from our code: the pattern of a route, a known kind of message, a status. Everything else is `other` or `invalid`. `quickdraw_redis_up` is missing without `REDIS_URL`, or an alarm would ring for nothing.

**Reports are limited**: the same problem once in ten minutes, 30 in an hour for each server, 5 for each browser. Refused logins and refused AI keys are not reported. The free plan stays enough.

**The API stops gently.** After SIGTERM it takes no new connections, gives running requests 15 seconds, and then lets go of the database.

**An error that nothing caught still ends the process**, with code 1 as before. It is cleaned and reported first, which takes three seconds at most.

## Consequences
- Without the settings no new library is loaded. With all of them and every request traced, a server took 25 to 40 MB more after the start and 60 to 75 MB more under load on our computer. A request or message took about twice the processor time, sometimes a little more, when it did almost nothing (about 0.1 ms more), and about 10 % more when it asked the database. By default only one request of twenty is traced.
- `apps/worker` and `apps/code-runner` do not use this yet.
- Some errors are harder to understand, because what was in quotes is gone. The place in the code is still there.
- A short private text that a library puts into an error without quotes cannot be told from its own words. A new log line must put what people wrote in quotes, or better, leave it out.
- The tests send a marked value to every route and with every kind of message, and look for it in all outputs. New routes and kinds are part of that by themselves.
- Prisma is asked for its calls through the same global name that `@prisma/instrumentation` 6.3 uses. After an update of Prisma, look if the traces still show them.
- `prom-client` is marked as replaced by `@prometheus-io/client`. It works, and moving is a change in one file.
- The code in reports of the site is shortened by the build. Readable places need source maps in Sentry, which we do not send.
