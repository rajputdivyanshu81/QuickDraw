# ADR 033: Checking the Login Before the WebSocket Opens

## Status
Accepted.

## Context
The drawing server used to accept every WebSocket, then check the login, and close the connection if the login was wrong or the database could not be reached. On our host the browser learned about the close only 11 to 21 seconds later (measured on the live server). During that time the board looked connected. The site sent its drawings, forgot them because they counted as sent, and nobody saved them.

Sending a close message first did not help. It never arrived.

## Decision
**The server answers the login before it opens the WebSocket.** It handles the `upgrade` request itself. A wrong login gets the HTTP answer 401. A database that cannot be reached, or a check that takes longer than 90 seconds, gets 503. Only someone who is logged in gets a WebSocket.

**The site did not need a change.** A connection that never opened counts as "still trying". `RoomSocket` keeps the drawings and tries again with a new token.

**Nothing is read before the login.** What someone sends too early waits in the network, up to a small buffer, so nobody without an account can fill the memory of the server.

## Alternatives
- **A "you are in" message** after the WebSocket opens, which the site waits for. It needs a change in both parts, and a refused login still ends late.
- **`verifyClient` of the `ws` package.** It could do the same, but its authors advise against it.

## Consequences
- Browsers do not show a page the reason for a refused WebSocket. The site cannot tell 401 from 503, and tries again after both, as it did before.
- While a login is checked, the browser shows the connection as "connecting". This is also true while the database wakes up.
