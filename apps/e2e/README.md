# Browser tests

These tests open real browsers and use QuickDraw as people do. They run with two API servers and two drawing servers, which share one PostgreSQL and one Redis. The first person in a test uses the first copy of the servers, and the second person uses the second. So they also check that the copies work together.

GitHub runs them on every pull request (`.github/workflows/e2e.yml`). No secret is needed.

## Run them on your computer

You need PostgreSQL and Redis on your own computer. Then, from the root of the repository:

```bash
export E2E_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/e2e
export E2E_REDIS_URL=redis://127.0.0.1:6379/5
export E2E_BROWSER=chrome   # the Chrome you have. Without it: pnpm --filter e2e exec playwright install chromium
pnpm --filter e2e test:e2e
```

- **The database is deleted at the start of each run.** So the tests only accept a database on your own computer with a name that starts with `e2e`.
- The first build of the site takes some minutes. After that it is only built again when something changed.
- `pnpm test` does not start these tests.
- When a test fails, look in `test-results` (a picture and a trace of each browser) and in `logs` (what the servers wrote).

The tests of the AI interviewer also need LiveKit on your computer, and about 2 GB of free memory for a call. Without `E2E_LIVEKIT_URL` they are left out.

```bash
docker compose --profile voice up -d livekit
export E2E_LIVEKIT_URL=ws://127.0.0.1:7880
```

## The pretended login

Clerk needs secret keys, so the tests replace it. The code of the product knows nothing about this:

- **Servers:** they are the normal builds. The tests start them with `node --import pretend-clerk/hook.mjs`, which gives them another `@clerk/backend`. The hook stops the server when its database is not a test database on this computer.
- **Site:** `stack/build.mjs` copies the site to `.site`, and builds it there with another `@clerk/nextjs`. The real site and its build are not touched. The copy has no `.env` files.
- **Tokens:** they have no signature. `pretend-login.spec.ts` starts the servers without the hook, so with the real library of Clerk and a key made by the test, and checks that they refuse these tokens. It also checks that no other code in `apps` and `packages` knows the pretended login. It says nothing about the live Clerk.

## The pretended AI

No test needs an AI key, a Deepgram key or voice minutes. `pretend-ai/services.ts` answers in place of the AI companies and Deepgram, and remembers what it was asked and what the AI interviewer said. The servers are the normal builds again. `pretend-ai/hook.mjs` sends their requests there, and refuses every other address outside this computer.

The sound is real. A test lets somebody talk, the sound goes from their browser over LiveKit to the AI interviewer, and the answer comes back the same way. Only the meaning of the sound comes from the test.

## What is not tested

Clerk itself (its forms, its real tokens), video calls, email, the store for pictures (without it they are kept inside the drawing), and what a real AI answers. The browsers cannot reach anything outside this computer.

## Folders

- `tests`: the tests. `people.ts` opens a browser for a person, and `board.ts` draws and looks at the board.
- `tests/code.spec.ts` also starts a third drawing server and stops it in the middle, like a crash.
- `stack`: makes the database, builds, and starts and stops the servers on free ports.
- `tests/ai.ts` opens a browser for somebody with an AI key and a microphone.
- `pretend-clerk`: the pretended login.
- `pretend-ai`: the pretended AI companies and the pretended Deepgram.
