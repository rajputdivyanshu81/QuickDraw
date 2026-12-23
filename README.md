[![CI](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml/badge.svg)](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Discussions](https://img.shields.io/github/discussions/rajputdivyanshu81/QuickDraw)](https://github.com/rajputdivyanshu81/QuickDraw/discussions)
[![Contributors](https://img.shields.io/github/contributors/rajputdivyanshu81/QuickDraw)](https://github.com/rajputdivyanshu81/QuickDraw/graphs/contributors)

# QuickDraw 🎨 ⚡

[![CI](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml/badge.svg)](https://github.com/rajputdivyanshu81/QuickDraw/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](http://makeapullrequest.com)
[![Built with Turbo](https://img.shields.io/badge/built%20with-turbo-000.svg?style=flat-square&logo=turborepo)](https://turbo.build/repo)
[![pnpm](https://img.shields.io/badge/maintained%20with-pnpm-cc3534.svg?style=flat-square&logo=pnpm)](https://pnpm.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

QuickDraw is a high-performance, real-time collaborative whiteboarding application. Built with a modern monorepo architecture, it enables seamless stroke synchronization with ultra-low latency, AI-powered design assistance, and robust room-based collaboration.

**🌐 Live Demo: [quick-draw-excelidraw-frontend.vercel.app](https://quick-draw-excelidraw-frontend.vercel.app)**

<img width="2852" height="1558" alt="image" src="https://github.com/user-attachments/assets/e94a035d-cf2e-41e7-b6b7-3239e6ff55d8" />


### 📖 Resources
- [**Documentation**](./apps/docs) - Comprehensive guides, API reference, and architecture.
- [**Contributing Guide**](./apps/docs/app/docs/contributing) - How to set up locally and contribute code.
- [**Discussions**](https://github.com/rajputdivyanshu81/QuickDraw/discussions) - Connect with the community and share ideas.

---

## 🚀 Features

- **Real-Time Collaboration**: Stroke synchronization (approx. 50ms latency) using WebSockets.
- **LLD and HLD Interviews**: Practise alone or interview a candidate in a private room, with a problem brief, timed stages, UML class boxes, and a shared code editor for Java, Python, C++ and TypeScript.
- **Interviewer Tools**: Invite links, private notes, follow-up requirements, a scorecard and a report.
- **Video Calls and Recording**: Camera, microphone and screen sharing beside the board. Interviewers can record a call and share it with the candidate. Recordings are kept for two weeks.
- **Scheduling**: Book an interview for a date and time, or start a room at once.
- **AI With Your Own Key**: An AI assistant, written feedback and an optional voice interviewer. Add a Claude, OpenAI, Grok or Groq key in AI settings; it stays in your browser.
- **Private Drawing Rooms**: Create and join unique rooms for focused group brainstorming.

<img width="2850" height="1566" alt="image" src="https://github.com/user-attachments/assets/439bf853-a3a0-460c-8ec4-848ad79323d2" />


- **PPT Export**: Export your whiteboard designs directly to PowerPoint presentations.
- **Modern Auth**: Secure user management and authentication powered by Clerk.
- **Responsive UI**: High-performance interface built with Next.js 15 and Tailwind CSS.
- **Monorepo Architecture**: Efficient code sharing and task orchestration via TurboRepo.

---

## 🛠️ Tech Stack

- **Frontend**: Next.js 15 (App Router), Tailwind CSS, Framer Motion, Lucide React.
- **Backend**: Node.js, Express, WS (WebSocket).
- **Database**: PostgreSQL with Prisma ORM.
- **AI**: Claude, OpenAI, Grok or Groq through each person's own key. LiveKit and Deepgram for the voice interviewer.
- **Video calls**: Stream (getstream.io), with keys on `http-backend` only.
- **Tooling**: TurboRepo, pnpm, Docker.

---

## ⚙️ How it Works

<img width="2850" height="1362" alt="image" src="https://github.com/user-attachments/assets/ca75cbe3-e9d0-4446-b480-f34a65482a33" />


Detailed instructions are available in the [**Contributing Guide**](CONTRIBUTING.md).

```bash
# 1. Install dependencies
pnpm install

# 2. Setup database
pnpm db:generate

# 3. Start development
pnpm dev
```

## 📂 Project Structure

```text
QuickDraw/
├── apps/
│   ├── excelidraw-frontend/ # Main drawing application (Client)
│   ├── http-backend/         # REST API for users, rooms, and AI
│   ├── ws-backend/           # WebSocket server for strokes, shared code and interview stages
│   ├── ai-interviewer-agent/ # Voice AI interviewer (LiveKit Agents)
│   └── web/                  # Landing page and secondary components
├── packages/
│   ├── db/                   # Prisma schema and shared DB client
│   ├── common/               # Shared Zod schemas and TypeScript types
│   ├── ui/                   # Shared React component library
│   └── eslint-config/        # Shared ESLint configurations
```

## 🤝 Contributing

Contributions make the community an amazing place to learn and create. Please read our [**Contributing Guide**](CONTRIBUTING.md) to get started.

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.

---
Created by [Divyanshu Rajput](https://github.com/rajputdivyanshu81)

<img width="1564" height="1006" alt="ChatGPT Image May 6, 2026, 08_11_20 PM" src="https://github.com/user-attachments/assets/41bff8a4-69ba-4b4b-8f4f-ee3dd8616ccb" />
