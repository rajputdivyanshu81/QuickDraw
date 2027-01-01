# QuickDraw

[![CI](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml/badge.svg)](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/rajputdivyanshu81/Hackerrank/badge)](https://scorecard.dev/viewer/?uri=github.com/rajputdivyanshu81/Hackerrank)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Discussions](https://img.shields.io/github/discussions/rajputdivyanshu81/QuickDraw)](https://github.com/rajputdivyanshu81/QuickDraw/discussions)

**Draw anything. Defend everything.** QuickDraw is a shared whiteboard with everything a system design interview needs built in: problems, a timer, a code editor, video calls and a report. It is free and open source.

**[Open QuickDraw](https://quick-draw-ai.vercel.app)** | [Documentation](https://quick-draw-docs.vercel.app) | [How to use it](USAGE.md) | [Discussions](https://github.com/rajputdivyanshu81/QuickDraw/discussions)

![The QuickDraw landing page](docs/images/landing.png)

## What you can do

### Draw together
- Open a room, share its secret link and draw on the same board at the same time. You see where the others point, with their names.
- Decide who can edit and who can only look, and take people off the board again.
- Pen, shapes, arrows, text, class boxes, sequence diagrams and a laser pointer, with zoom, undo and keyboard shortcuts.
- Write inside shapes, and choose their fill, line and text size.
- Arrows stay joined to the shapes they connect when you move them, and you can write on them.
- Search more than 450 icons for system designs: clients, servers, databases, queues, AWS, Azure, Google Cloud, Kubernetes and many more.
- Shared notes and chat beside the board. Export the board as an image or PDF, or build PowerPoint slides from it.
- Find, rename and delete the boards you made in **My boards**.
- Light and dark theme, on a computer or a phone.
- Download a copy of your data, or delete your account, in **Settings**.

### Switch between Board, HLD, LLD and DSA
Every ordinary room has these four screens. Each person picks their own, while the board, notes and code stay shared.

![A room with an HLD problem beside the board](docs/images/room-hld.png)

| Screen | What it adds |
| --- | --- |
| HLD | 45 high-level design problems with requirements and scale numbers |
| LLD | 33 low-level design problems, UML class boxes and a shared code editor |
| DSA | The NeetCode 150: 150 coding problems with examples and tests. You write only the function or class |

The code editor supports Java, Python, C++ and TypeScript, and can write class outlines from a class diagram.

### Run your code
Choose a problem on the DSA screen and the function or class to fill in appears in **Code**. You do not write a `main` part. **Run** tries your code with the examples or your own test cases, and **Submit** checks it with all tests.

- It works for Java, Python, C++ and TypeScript. Only the open file runs, and only you see the result.
- The tests check that the answers are right, not how fast the code is.
- Python and TypeScript run in your own browser. Java and C++ code, with its input, is sent to an outside service: [Compiler Explorer](https://godbolt.org), or [Wandbox](https://wandbox.org) when the first does not answer. Nobody promises that it is always up.

### Interview someone
![Interviews planned for the week](docs/images/interviews.png)

- Start at once or book a date and time, then send an invite link. If the server has email set up, QuickDraw can email the invitation, and reminders one day and one hour before the start.
- The candidate sees the problem only after you press **Start interview**. Their work locks when you finish, and 15 minutes later they cannot open the room any more.
- Private notes, an interviewer guide for every built-in LLD problem, new requirements to reveal, a scorecard and a printable report. None of the private parts are sent to the candidate.
- Use a built-in problem or write your own.
- Make a team to share questions and candidates. Each candidate has one page with every round, the scores and the decision. People you choose as interviewers see the scores of others only after giving their own.
- Talk in QuickDraw, or share your screen on Meet or Zoom.

### Call and record
- Camera, microphone and screen sharing beside the board.
- The host can record the call, watch it later and share it. Everyone in the call sees when it is being recorded.
- Recordings hold faces, voices and shared screens, and are kept for 14 days. Download the ones you want to keep.

### Practise alone
- **DSA:** search the 150 problems, or filter them by topic, difficulty and what you solved. Each one has its own page with the problem, your code, the tests and a small drawing board.
- Your code and your last 20 submissions for each problem are kept. You see your progress by topic and how many days in a row you practised, and you can set a timer of 20, 30 or 45 minutes.
- **HLD and LLD:** pick a problem and a length. Every stage shows tips, and at the end you score yourself. The built-in LLD problems also have small hints for when you are stuck, and a model answer.

### Use AI, if you want it
An assistant that can read the diagrams and joined arrows on the board, written feedback, hints for DSA problems, and a voice interviewer that sees your board, notes and code. Candidates in an interview do not have the assistant. They need your own Claude, OpenAI, Grok or Groq key, which you add in Settings. The key is saved in your browser and not in our database. You can talk with the voice interviewer as long as you want.

## Run it on your computer

You need Node.js 22, pnpm 9, Docker, and a free [Clerk](https://clerk.com) app for sign-in.

```bash
git clone https://github.com/rajputdivyanshu81/QuickDraw.git
cd QuickDraw
pnpm install

# A PostgreSQL database on port 5432
docker compose up -d db

# Settings for each app
cp apps/excelidraw-frontend/.env.example apps/excelidraw-frontend/.env
cp apps/http-backend/.env.example apps/http-backend/.env
cp apps/ws-backend/.env.example apps/ws-backend/.env
```

Put your Clerk keys in the three `.env` files. In both backends, set the database address that matches `docker-compose.yml`:

```bash
DATABASE_URL="postgresql://postgres:mysecretpassword@localhost:5432/quickdraw?schema=public"
```

Then create the tables and start the three apps:

```bash
DATABASE_URL="postgresql://postgres:mysecretpassword@localhost:5432/quickdraw?schema=public" pnpm --filter @repo/db exec prisma migrate deploy

pnpm exec turbo dev --filter=excelidraw-frontend --filter=http-backend --filter=ws-backend
```

Open http://localhost:3000. In PowerShell, set `$env:DATABASE_URL` first instead of writing it before the command.

### Optional services

| For | Settings | Where |
| --- | --- | --- |
| Video calls and recording | `STREAM_API_KEY`, `STREAM_API_SECRET` from [Stream](https://getstream.io) | `apps/http-backend/.env` |
| AI voice interviewer | `LIVEKIT_*` from [LiveKit](https://livekit.io). To test without using up its free minutes, [run LiveKit on your computer](apps/docs/content/local-setup.md#optional-parts) | `apps/http-backend/.env` and `apps/ai-interviewer-agent/.env` |
| Minutes of your LiveKit plan | `VOICE_MINUTES_PER_MONTH`, 5000 for the free plan. Without it there is no limit, which is right for your own LiveKit server | `apps/http-backend/.env` |
| AI voice interviewer | `DEEPGRAM_API_KEY` from [Deepgram](https://deepgram.com) | `apps/ai-interviewer-agent/.env` |
| Running Java and C++ | `CODE_RUNNER_URL`. Leave it empty to use Compiler Explorer with Wandbox as the backup. `off` turns Java and C++ off | `apps/http-backend/.env` |
| Emails to candidates | `BREVO_API_KEY` from [Brevo](https://www.brevo.com), and `EMAIL_FROM`, a sender address that you confirmed there | `apps/http-backend/.env` |
| Reminders for interviews more than three days ahead | `REMINDER_SECRET`, a long random text | `apps/http-backend/.env`, and the same text as a secret on GitHub |
| Reminders for interviews more than three days ahead | `BACKEND_URL`, the public address of your `http-backend` | A variable on GitHub |
| More than one copy of each backend | `REDIS_URL` | `apps/http-backend/.env` and `apps/ws-backend/.env` |
| Pictures on boards outside the database | `R2_*` from [Cloudflare R2](https://www.cloudflare.com/developer-platform/products/r2/) | `apps/http-backend/.env` |
| Error reports | `SENTRY_DSN` from [Sentry](https://sentry.io), or `NEXT_PUBLIC_SENTRY_DSN` for the site | The `.env` file of the API, the drawing server, the worker and the site |

Everything else works without them.

The two settings on GitHub are for the [daily job](.github/workflows/reminders.yml) that hands reminders to Brevo. For development there are two more in `apps/http-backend/.env`: `SITE_URL` is the site that links in emails open, instead of quick-draw-ai.vercel.app, and `BREVO_API_URL` is a test address in place of Brevo.

The AI voice interviewer is an app of its own. Copy its settings, fill them in, and start it in a second terminal:

```bash
cp apps/ai-interviewer-agent/.env.example apps/ai-interviewer-agent/.env
pnpm --filter ai-interviewer-agent dev
```

## How it is built

```text
apps/
  excelidraw-frontend/    The site: Next.js 15, React 19, Tailwind CSS, Three.js on the landing page
  http-backend/           REST API with Express: rooms, interviews, practice, calls, recordings, emails, AI
  ws-backend/             WebSocket server: drawing, pointers, chat, shared code and notes, interview stages
  ai-interviewer-agent/   AI voice interviewer, on LiveKit
  worker/                 Optional: sends emails and reminders in the background
  code-runner/            Optional: runs Java and C++ in our own container
  docs/                   The documentation site
  e2e/                    Tests in a real browser, with Playwright
  load-tests/             Tests with many people at once, with k6
packages/
  common/                 Types and Zod schemas that the apps share
  db/                     Prisma schema, migrations and the PostgreSQL client
  monitoring/             Numbers, traces and error reports for the servers
infra/                    The setup for AWS and Cloudflare: Terraform, Helm, Argo CD
```

Drawings travel as small events over WebSockets, and the database holds the final state. Shared code uses Yjs, so two people can type in one file at once. More detail is in [the system design](docs/SYSTEM_DESIGN.md), [the interview design](docs/lld/DESIGN.md) and [the decision records](docs/decisions).

```bash
pnpm test          # all tests
pnpm check-types
pnpm lint
```

When you deploy, run the database migrations first, then the two backends, then the site. [render.yaml](render.yaml) describes the backends on Render. On its free plan they sleep when nobody uses them. Opening any page of the site wakes them, which can take a minute.

If your database is from before the interview release, first follow [Deploy order](docs/decisions/009-lld-foundation.md#deploy-order). It has one extra step, and without it the migration fails.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with the [contributing guide](CONTRIBUTING.md) and the [roadmap](ROADMAP.md).

## Credits

- The choice of LLD and HLD problems follows two lists by Ashish Pratap Singh: [awesome-low-level-design](https://github.com/ashishps1/awesome-low-level-design) and [awesome-system-design-resources](https://github.com/ashishps1/awesome-system-design-resources). The briefs and interviewer notes here are our own.
- The choice of DSA problems follows the [NeetCode 150](https://neetcode.io/practice). The texts, examples, tests and solutions here are our own, and NeetCode is not connected with this project.
- Parts of the landing page and the call and schedule screens are adapted from [CodeSync](https://github.com/Akarshkushwaha/interview-platform) by Akarsh Kushwaha. See [third-party notices](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE). Created by [Divyanshu Rajput](https://github.com/rajputdivyanshu81).
