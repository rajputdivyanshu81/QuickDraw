# ADR 008: Publish documentation with Mintlify

## Decision
Public documentation lives in `docs/` as a Mintlify project. Mintlify deploys it from GitHub, so no API key or CI step is needed.

## Consequences
- Pages are MDX and must be updated when the APIs change.
- `apps/docs` (Next.js) is left in place until the Mintlify site is live; then retire it or keep one of the two.
- Internal notes in `docs/` are excluded with `.mintignore`.
