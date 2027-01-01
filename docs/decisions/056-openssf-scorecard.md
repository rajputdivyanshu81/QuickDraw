# ADR 056: OpenSSF Scorecard

## Status
Accepted.

## Context
[OpenSSF Scorecard](https://scorecard.dev) rates from 0 to 10 how safely an open source repository is run. On 2027-01-01 ours had 6.6. It lost points for versions that can change under us, workflows without a limit on their rights, packages with known problems, no tests with random input, and no reviews.

## Decision
**Nothing we run from others can change by itself.** Actions are pinned to a commit and base images to a digest. Dependabot (`.github/dependabot.yml`) brings new versions once a week, in one pull request for each kind, after they have been public for seven days. Large jumps of packages and images are left to people.

**Every workflow starts with the right to read and nothing else.** A job that needs more asks for it itself.

**Tests with random input (`fast-check`)** where strangers can send us something: WebSocket messages, room keys, names and AI settings, and the cleaner of our logs. It found one bug there: an error with a strange `stack` made the cleaner itself fail.

**The score is public.** `.github/workflows/scorecard.yml` measures it after each merge and once a week, and the README shows it.

## What we leave as it is
- **Reviews are not required.** One person maintains this project, and the rules of `main` hold for them too, so nothing could be merged any more. Reviews by bots do not count. This keeps "Code-Review" at 0 and "Branch-Protection" at 3. Turn it on as soon as a second person reviews regularly.
- **`glob` stays at 14.** Its two known problems are only fixed in 15, a large jump. Only tools for building and checking use it, no server does.
- **No releases.** They are not rated while there are none. Unsigned ones would lower the score.

## Consequences
- The badge has the name of the repository in its address. After a rename, change it in the README.
- When random input finds something, the test prints a seed. Put it into `fc.assert(..., { seed, path })` to see the same failure again.
- Merged updates of packages or base images build new images of the servers.
