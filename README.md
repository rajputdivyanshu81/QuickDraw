# QuickDraw

**Draw anything. Defend everything.**

QuickDraw is a shared whiteboard with everything a system design interview needs built in: problems, a timer, a code editor that runs your code, video calls and a report. Use it to draw with your team, to practise alone or to interview someone. It is free and open source.

**[Open QuickDraw](https://quick-draw-ai.vercel.app)** | [Documentation](https://quick-draw-docs.vercel.app) | [How to use it](USAGE.md) | [Run it on your computer](#run-it-on-your-computer) | [Discussions](https://github.com/rajputdivyanshu81/QuickDraw/discussions)

[![CI](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml/badge.svg)](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/room-hld-light.png">
  <img src="docs/images/room-hld.png" alt="A QuickDraw room: the problem Design a URL Shortener on the left, and a system design drawn with icons and arrows on the board beside it">
</picture>

## What you can do

### Draw together
- Open a room, share the link and draw on the same board at the same time. Everyone signs in first.
- Pen, shapes, arrows, text, class boxes, sequence diagrams and a laser pointer, with zoom, undo and keyboard shortcuts.
- Search more than 450 icons for system designs: clients, servers, databases, queues, AWS, Azure, Google Cloud, Kubernetes and many more.
- Shared notes and chat beside the board. Export the board as PNG or PDF, or turn parts of it into PowerPoint slides.
- Light and dark theme, on a computer or a phone.

![The icon panel open beside the board, with the results of a search](docs/images/icons.png)

### Switch between Board, HLD, LLD and DSA
Every ordinary room has these four screens. Each person picks their own, while the board, notes and code stay shared.

| Screen | What it adds |
| --- | --- |
| HLD | 45 high-level design problems with requirements and scale numbers |
| LLD | 33 low-level design problems, UML class boxes and a shared code editor |
| DSA | The NeetCode 150: 150 coding problems with examples and tests |

The code editor supports Java, Python, C++ and TypeScript, and can write class outlines from a class diagram.

![The LLD screen: the code of a parking lot beside its class diagram](docs/images/room-lld.png)

### Run your code
Choose a problem on the DSA screen, and the function or class to fill in appears in **Code**. You do not write a `main` part. **Run** tries your code with the examples or your own test cases, and **Submit** checks it with all tests.

![The DSA screen after Submit: the answer is accepted and every test has passed](docs/images/room-dsa.png)

- Only the open file runs, and only you see the result.
- The tests check that the answers are right, not how fast the code is.
- Python and TypeScript run in your own browser. Java and C++ code, with its input, is sent to an outside service: [Compiler Explorer](https://godbolt.org), or [Wandbox](https://wandbox.org) when the first does not answer. Nobody promises that it is always up.

### Interview someone
- Start at once or book a date and time, then send an invite link.
- The candidate sees the problem only after you press **Start interview**. Their work locks when you finish.
- Use a built-in problem or write your own. Every built-in LLD problem has an interviewer guide.
- Private notes, new requirements to reveal, a scorecard and a printable report. The candidate never gets your notes or the guide. They see a new requirement only when you reveal it, and a scorecard only when you share it.
- Talk in QuickDraw, or share your screen on Meet or Zoom.

![Interviews planned for the week](docs/images/interviews.png)

### Call and record
- Camera, microphone and screen sharing beside the board.
- The host can record the call, watch it later and share it. Everyone in the call sees when it is being recorded.
- Recordings hold faces, voices and shared screens, and are kept for 14 days. Download the ones you want to keep.

### Practise alone
Pick an HLD or LLD problem and a length. Every stage shows tips, and at the end you score yourself. The built-in LLD problems also have small hints for when you are stuck, and a model answer to read after you finish.

### Use AI, if you want it
A chat assistant, written feedback on LLD work and a voice interviewer. They need your own Claude, OpenAI, Grok or Groq key, which you add in AI settings. The key is saved in your browser and not in our database. Our servers only pass it on to the AI company when you use one of these.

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

Fill in these settings. The keys are under **API keys** in Clerk, and all three files need the keys of the same Clerk app:

| File | Settings |
| --- | --- |
| `apps/excelidraw-frontend/.env` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` |
| `apps/http-backend/.env` | `CLERK_SECRET_KEY`, `DATABASE_URL` |
| `apps/ws-backend/.env` | `CLERK_SECRET_KEY`, `DATABASE_URL` |

This is the address of the database from `docker-compose.yml`:

```bash
DATABASE_URL="postgresql://postgres:mysecretpassword@localhost:5432/quickdraw?schema=public"
```

Then create the tables and start the three apps. There is nothing to build first:

```bash
DATABASE_URL="postgresql://postgres:mysecretpassword@localhost:5432/quickdraw?schema=public" pnpm --filter @repo/db exec prisma migrate deploy

pnpm exec turbo dev --filter=excelidraw-frontend --filter=http-backend --filter=ws-backend
```

Open http://localhost:3000. The API runs on port 3001 and the WebSocket server on port 8080. In PowerShell, set `$env:DATABASE_URL` first instead of writing it before the command.

<details>
<summary><b>Show people's names instead of "User"</b></summary>

Clerk does not put names in its session token by default, so everyone in your copy is called "User". In the Clerk dashboard, open **Sessions** and add this to the claims of the session token:

```json
{
  "name": "{{user.full_name}}",
  "email": "{{user.primary_email_address}}"
}
```

</details>

<details>
<summary><b>Add video calls, recording and the AI voice interviewer</b></summary>

Everything else works without these.

| For | Settings | Where |
| --- | --- | --- |
| Video calls and recording | `STREAM_API_KEY`, `STREAM_API_SECRET` from [Stream](https://getstream.io) | `apps/http-backend/.env` |
| AI voice interviewer | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` from [LiveKit](https://livekit.io) | `apps/http-backend/.env` and `apps/ai-interviewer-agent/.env` |
| AI voice interviewer | `DEEPGRAM_API_KEY` from [Deepgram](https://deepgram.com) | `apps/ai-interviewer-agent/.env` |
| Running Java and C++ | `CODE_RUNNER_URL`. Leave it empty to use Compiler Explorer with Wandbox as the backup. `off` turns Java and C++ off | `apps/http-backend/.env` |

The AI voice interviewer is an app of its own. Copy its settings, fill them in, and start it in a second terminal:

```bash
cp apps/ai-interviewer-agent/.env.example apps/ai-interviewer-agent/.env
pnpm --filter ai-interviewer-agent dev
```

</details>

## How it is built

QuickDraw is written in TypeScript, in one repository with pnpm and Turborepo.

```mermaid
flowchart TD
    Site["The site in your browser"]
    Http["http-backend"]
    Ws["ws-backend"]
    Db[("PostgreSQL")]
    Stream["Stream"]
    LiveKit["LiveKit"]
    Agent["ai-interviewer-agent"]
    Runner["Compiler Explorer or Wandbox"]
    Ai["The AI company you chose"]

    Site -->|"rooms, interviews, problems"| Http
    Site <-->|"drawing, chat, shared code"| Ws
    Site <-->|"video calls"| Stream
    Site <-->|"voice interviewer"| LiveKit
    Http --> Db
    Ws --> Db
    Http -->|"Java and C++"| Runner
    Http --> Ai
    LiveKit <--> Agent
    Agent --> Ai
```

The main folders:

```text
apps/
  excelidraw-frontend/    The site: Next.js 15, React 19, Tailwind CSS, Three.js on the landing page
  http-backend/           REST API with Express: rooms, interviews, calls, recordings, AI
  ws-backend/             WebSocket server: drawing, chat, shared code, interview stages
  ai-interviewer-agent/   AI voice interviewer, on LiveKit
  docs/                   The documentation site
packages/
  common/                 Types and Zod schemas that the apps share
  db/                     Prisma schema, migrations and the PostgreSQL client
```

- Drawings travel as small events over WebSockets, and the database holds the final state.
- Shared code uses Yjs, so two people can type in one file at once.
- Both backends check the Clerk sign-in and decide what each person may see. In an interview, the problem is not sent to the candidate before it starts.
- Python and TypeScript run in a closed frame in the browser, away from your login. [Why it works this way](docs/decisions/021-running-code.md).

More detail is in [the decision records](docs/decisions) and [the interview design](docs/lld/DESIGN.md).

```bash
pnpm test          # all tests
pnpm check-types
pnpm lint
```

When you deploy, run the database migrations first, then the two backends, then the site. [render.yaml](render.yaml) describes the backends on Render.

If your database is from before the interview release, first follow [Deploy order](docs/decisions/009-lld-foundation.md#deploy-order). It has one extra step, and without it the migration fails.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with the [contributing guide](CONTRIBUTING.md) and the [roadmap](ROADMAP.md).

## Credits

- The choice of LLD and HLD problems follows two lists by Ashish Pratap Singh: [awesome-low-level-design](https://github.com/ashishps1/awesome-low-level-design) and [awesome-system-design-resources](https://github.com/ashishps1/awesome-system-design-resources). The briefs and interviewer notes here are our own.
- The choice of DSA problems follows the [NeetCode 150](https://neetcode.io/practice). The texts, examples, tests and solutions here are our own, and NeetCode is not connected with this project.
- Parts of the landing page and the call and schedule screens are adapted from [CodeSync](https://github.com/Akarshkushwaha/interview-platform) by Akarsh Kushwaha.
- The icons for the board come from [Lucide](https://lucide.dev) and [Simple Icons](https://simpleicons.org). Names and logos belong to their owners, and none of these companies is connected with this project.

The licenses are in the [third-party notices](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE). Created by [Divyanshu Rajput](https://github.com/rajputdivyanshu81).
