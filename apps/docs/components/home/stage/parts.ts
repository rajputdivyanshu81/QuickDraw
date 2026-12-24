import { AI_AT, BROWSERS_AT, DATA_AT, HTTP_AT, RUNNER_AT, SOCKET_AT, VIDEO_AT, type V3 } from "./sim";

/** The parts of the model, with the height of their name and the page they open. The home page checks these addresses. */
export const PARTS: { name: string; at: V3; height: number; href: string }[] = [
    { name: "Your browser", at: BROWSERS_AT[0]!, height: 2.55, href: "/docs/board" },
    { name: "Their browser", at: BROWSERS_AT[1]!, height: 2.55, href: "/docs/getting-started#share-the-room" },
    { name: "WebSocket server", at: SOCKET_AT, height: 2.25, href: "/docs/api/ws" },
    { name: "HTTP server", at: HTTP_AT, height: 2.8, href: "/docs/api/http" },
    { name: "PostgreSQL", at: DATA_AT, height: 2.6, href: "/docs/architecture#tables" },
    { name: "Video calls", at: VIDEO_AT, height: 1.3, href: "/docs/calls" },
    { name: "Java and C++", at: RUNNER_AT, height: 1.5, href: "/docs/code#where-your-code-runs" },
    { name: "AI", at: AI_AT, height: 1.85, href: "/docs/ai" },
];
