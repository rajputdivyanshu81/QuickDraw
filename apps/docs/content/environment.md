---
title: Environment variables
description: Every setting that the apps read, what it is for, and whether you need it.
---

Each app has an example file called `.env.example`. Copy it to `.env` and fill it in. This page lists only names, never values.

> [!WARNING]
> Variables that start with `NEXT_PUBLIC_` become part of the page in the browser, where everyone can read them. Never put a secret in one.

## Site

`apps/excelidraw-frontend`

| Name | Needed | What it is for |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | The public key of your Clerk application |
| `CLERK_SECRET_KEY` | Yes | The secret key of your Clerk application. It is used on the server to protect pages. |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Yes | Path of the page for logging in |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Yes | Path of the page for signing up |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL` | No | Where people go after they log in |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL` | No | Where people go after they sign up |
| `NEXT_PUBLIC_HTTP_BACKEND` | In production | Address of the HTTP server. Without it: `http://localhost:3001` |
| `NEXT_PUBLIC_WS_URL` | In production | Address of the WebSocket server. Without it: `ws://localhost:8080`. The older name `NEXT_PUBLIC_WS_BACKEND` still works |
| `NEXT_PUBLIC_DOCS_URL` | No | Address of your own docs. Without it, links go to the public docs. |
| `NEXT_PUBLIC_SENTRY_DSN` | No | Sends reports of errors on the site to [Sentry](https://sentry.io). Without it, nothing is sent. |

These values are read when the site is built. Build again after you change one.

## HTTP server

`apps/http-backend`

| Name | Needed | What it is for |
| --- | --- | --- |
| `CLERK_SECRET_KEY` | Yes | Checks who is signed in |
| `DATABASE_URL` | Yes | Address of the PostgreSQL database |
| `PORT` | No | Port of the server. Without it: 3001 |
| `LOGIN_SITES` | No | Only logins from these addresses of your site count, with commas between them. Without it, logins from every site with the same Clerk app count. |
| `REDIS_URL` | For more than one copy | Address of a Redis that all copies of both servers share |
| `NODE_ENV` | No | `pnpm dev` sets it to `development`. Then expired logins work for 10 minutes instead of 2. Never use that value on a server. |
| `STREAM_API_KEY`, `STREAM_API_SECRET` | For video calls | Keys from Stream. Without them, rooms work without calls. |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | For AI voice | Keys from LiveKit |
| `VOICE_MINUTES_PER_MONTH` | No | The voice minutes of a month for all people together. Practice can use three quarters of them. Without it: 4000, because a free LiveKit project has 5,000 |
| `VOICE_MINUTES_PER_PERSON` | No | The voice minutes of one person who practises, in a day. Without it: 45 |
| `VOICE_UNLIMITED_USERS` | No | Clerk ids of people without these two limits, with commas between them. For example yours, while you test. One call still ends after 2 hours. |
| `BREVO_API_KEY` | For emails | Key from [Brevo](https://www.brevo.com) for invitations and reminders |
| `EMAIL_FROM` | For emails | The address that sends the emails. It must be a confirmed sender in Brevo. |
| `REMINDER_SECRET` | For reminders | A long random text. The [daily job](/docs/deployment#emails-and-reminders) on GitHub needs the same one. |
| `SITE_URL` | For emails from your own copy | Address of your site, for the links in emails. Without it, they lead to the public QuickDraw site. |
| `BREVO_API_URL` | No | Another address in place of Brevo, for tests |
| `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | No | A [store for pictures](/docs/deployment#pictures-on-boards) on boards. Unless all four are set, pictures are kept in the database. |
| `CODE_RUNNER_URL` | No | Where Java and C++ run. Empty: Compiler Explorer, then Wandbox. `off`: they cannot be run. Another address: a service that works like Wandbox. |
| `CODE_RUNNER_SECRET` | For our own runner | The secret that `apps/code-runner` wants. Then more programs run at once, and interviews go before practice. |

Without `BREVO_API_KEY` or `EMAIL_FROM`, the app does not offer emails, and everything else works.

### Emails through AWS and a worker

All optional. Without them, emails and reminders go through Brevo as above. The reasons and the order for a change are in [ADR 039](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/docs/decisions/039-background-work.md).

| Name | What it is for |
| --- | --- |
| `EMAIL_PROVIDER` | `ses` sends emails through Amazon SES instead of Brevo. The server needs a role that may use it, and no key. |
| `AWS_REGION` | The region of all AWS services here |
| `SES_CONFIGURATION_SET`, `EMAIL_EVENTS_TOPIC_ARN` | The set that reports emails that came back, and the SNS topic that brings the reports to `POST /email-events` |
| `REMINDER_QUEUE_ARN`, `REMINDER_ROLE_ARN` | Reminders wait at EventBridge Scheduler, which puts them into this SQS queue with this role. Needs the worker. |
| `REMINDER_DEAD_QUEUE_ARN`, `REMINDER_SCHEDULE_GROUP` | A queue for what the Scheduler could not deliver, and a group for the schedules |
| `RABBITMQ_URL`, `EMAIL_TASK_SECRET` | The worker sends the emails. The secret has 32 characters or more, and encrypts emails that wait. |

## Worker

`apps/worker`, optional. It needs the same values as the HTTP server for `DATABASE_URL`, `CLERK_SECRET_KEY`, `SITE_URL`, and everything about emails, AWS and RabbitMQ.

| Name | Needed | What it is for |
| --- | --- | --- |
| `REMINDER_QUEUE_URL` | For reminders on AWS | Address of the SQS queue |
| `PORT` | No | Port of the health check. Without it: 8081 |

## WebSocket server

`apps/ws-backend`

| Name | Needed | What it is for |
| --- | --- | --- |
| `CLERK_SECRET_KEY` | Yes | Checks who is signed in |
| `DATABASE_URL` | Yes | The same database as the HTTP server |
| `PORT` | No | Port of the server. Without it: 8080 |
| `LOGIN_SITES` | No | Only logins from these addresses of your site count, with commas between them. Without it, logins from every site with the same Clerk app count. |
| `REDIS_URL` | For more than one copy | The same address as for the HTTP server |
| `KAFKA_BROKERS` | No | Writes a history of the boards to Kafka: which room number, what kind of change, and when. `host:port`, with commas between several. The topic `quickdraw.board-events` has to exist. |
| `KAFKA_USERNAME`, `KAFKA_PASSWORD` | No | The login for Kafka, with SCRAM-SHA-512 over TLS. Without them, the connection is not encrypted, so only use that inside your own network. |
| `NODE_ENV` | No | `pnpm dev` sets it to `development`. Then expired logins work for 10 minutes instead of 2. Never use that value on a server. |

### Monitoring

For both servers and the worker, and all optional. Without a setting, that part is off: nothing is sent, and no port is opened.

| Name | What it is for |
| --- | --- |
| `METRICS_PORT` | Prometheus reads `/metrics` on this port. Keep it inside your network, and never the same as `PORT`. |
| `SENTRY_DSN` | Sends error reports to [Sentry](https://sentry.io). `SENTRY_ENVIRONMENT` and `SENTRY_RELEASE` say where they come from. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Sends traces to an OpenTelemetry collector, such as `http://localhost:4318`. |
| `OTEL_TRACES_SAMPLER_ARG` | Which part of the requests is traced, from 0 to 1. Without it: 0.05 |
| `LOG_FORMAT` | `json` writes one JSON object for each line. Without it: plain text |

On a server, keys, tokens, email addresses, names, code and what people typed are kept out of all of these. With `NODE_ENV=development` and without `LOG_FORMAT=json`, the console shows everything.

## AI interviewer with voice

`apps/ai-interviewer-agent`, optional

| Name | Needed | What it is for |
| --- | --- | --- |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Yes | The same LiveKit project as the HTTP server |
| `DEEPGRAM_API_KEY` | Yes | Turns speech into text, and text into speech |
| `PORT` | No | Port of the health check. Without it: 8080, which the WebSocket server also uses on your computer. |

## GitHub

Only for the daily job that hands over reminders. Set them in the settings of the repository, under **Secrets and variables**, **Actions**.

| Name | Kind | What it is for |
| --- | --- | --- |
| `BACKEND_URL` | Variable | Address of the HTTP server |
| `REMINDER_SECRET` | Secret | The same text as on the HTTP server |

## AI keys

There is no variable for an AI key. Each person [brings their own](/docs/ai).
