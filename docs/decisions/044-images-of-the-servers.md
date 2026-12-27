# ADR 044: Images of the Servers

## Status
Accepted. Render does not use them: it builds from the code, as before. They are for AWS (ADR 039 to 041 name parts that need it) and for trying the servers on your own computer.

## Context
Kubernetes runs images. An image that we publish can be read by everybody who gets it, and it holds a whole small Linux with its known holes. So it must have no keys in it, little else, and somebody has to look at it again and again.

The servers load the `.ts` files of `packages/` as they are. That needs Node 22.18 or newer, and it works only outside of `node_modules`.

## Decision
**One `Dockerfile` for all servers, with a target for each:** `http-backend`, `ws-backend`, `worker`, `ai-interviewer-agent`, and `migrate`. They share nearly all of their steps. The code runner has its own in `apps/code-runner`, because it shares nothing with them (ADR 040). The site has none, it stays on Vercel.

**`migrate` is an image too.** It changes the tables once and ends. The servers do not do that when they start: several copies start at once, and they have no right to change tables.

**The packages stay in `packages/`.** `pnpm deploy` would copy them into `node_modules`, where Node does not load `.ts` files.

**`.dockerignore` keeps everything out and names what may come in.** A new file with a key in it is not sent by accident. `.env` files stay out even inside the folders that may come in.

**What runs has few rights.** It is not root, the files belong to root, and it works when no file can be written. There are no package managers in it, because nothing uses them there and scans find old packages in them. `tini` is the first process, since Node ignores the signal to stop when it is the first itself.

**Debian and not Alpine.** LiveKit has no build for Alpine, and one kind of Linux for all is less to look after.

**GitHub builds each image, starts it and asks it something**, in `.github/workflows/images.yml`. It is started as in Kubernetes: not root, files read-only, no special rights, with an empty PostgreSQL and Redis or RabbitMQ. The check asks the database through the server, looks if a request without a login is refused, and if the server stops by itself. The code runner is attacked with the tests of ADR 040.

**Trivy looks for known holes that have a fix, and for keys in the repository.** Only serious ones stop a pull request. On a pull request, only images whose files changed are built.

## Alternatives
- **An image for each server with its own `Dockerfile`.** Five files that say the same.
- **Distroless images.** Smaller, but Prisma needs OpenSSL and LiveKit needs certificates and system libraries, and nobody can look inside when something is wrong.
- **Changing the tables when a server starts.** One step less, but see above.

## Consequences
- The images have 330 to 470 MB, and 110 to 170 MB when they are sent. Most of it is Node, Prisma and LiveKit.
- They are built for `linux/amd64` only. ARM machines are cheaper, but GitHub would need much longer to build for both.
- A server needs up to 30 seconds to stop. Docker alone waits ten: `docker stop -t 30`.
- A new app or package has to be added in `.dockerignore` and in the `Dockerfile`, or the build fails.
- ADR 049 adds the workflow that publishes them. It is off until GitHub knows an AWS account.
- **What was tried.** All five were built, started and checked on a laptop with the same script that GitHub uses. Files with made-up keys that lay in the folders did not come into an image.
- **What was not.** No workflow has run on GitHub. The image of the code runner was not built in its final form. Nothing was tried on ARM, and no real interview was held with the image of the voice interviewer.
