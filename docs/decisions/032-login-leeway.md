# ADR 032: How Long an Expired Login Still Works

## Status
Accepted.

## Context
A login token from Clerk lives for one minute. The site asks for a new one all the time. Both servers accepted a token for 10 minutes after it had expired. The comment in the code said that this was for local development, where the clock of a computer can be wrong, but it was the same on the live servers. Someone who gets hold of an old token, for example from a log, could use it for 11 minutes instead of one. After a sign-out, the last token also worked for that long.

We cannot take the time away completely. The backends sleep when nobody uses them. Render keeps a request until the server is awake, which takes 30 to 60 seconds, and only then does our code see the token. Clerk hands out a stored token until about 15 seconds before its end.

## Decision
**2 minutes on servers.** A token with 15 seconds left can then wait for 135 seconds. That covers a slow start with some room, also for computers whose clock is a little wrong.

**10 minutes only in development.** `loginLeewayMs` in `packages/db/src/login.ts` decides it for both servers. It looks at `NODE_ENV` and gives the long time only for `development`. If nobody set it, the time is short, so a server where it was forgotten is safe.

**`pnpm dev` sets this by itself.** It reads `dev.env` before `.env`. Nobody has to change their `.env`.

## Alternatives
- **A few seconds,** which is what Clerk uses by default (5 seconds). The first request to a sleeping server would then often be refused. Interview pages ask again with a new token, but loading the shapes of a board, making a room, saving notes and starting the AI voice do not. The board would look empty.
- **Try again with a new token everywhere, then use a few seconds.** This is the better end state, but it changes every place where the site calls a server.
- **A setting of its own** for the number of minutes. One more thing to get wrong, and nobody needs another value.

## Consequences
- An expired token works for 2 minutes on the live servers, not for 10.
- A request that takes longer than about 2 minutes to arrive is refused. This can happen when someone exports many large pictures to PowerPoint over a very slow connection, because the whole request has to arrive before the login is checked. Trying again does not help them.
- An open WebSocket is checked only when it opens, as before.
- A computer whose clock is more than 2 minutes wrong needs `pnpm dev`. With `pnpm start` its logins are refused.
