/** Every page, in the order of the menu and of the links to the next page. A name is a file in content/ and the address after /docs/. */
export const GROUPS = [
    { title: "First steps", pages: ["getting-started"] },
    { title: "The board", pages: ["board", "board/shortcuts", "board/icons", "board/diagrams", "board/export"] },
    { title: "Practice and code", pages: ["screens", "practice", "code"] },
    { title: "Talk", pages: ["calls", "recordings", "chat-and-notes"] },
    { title: "Interviews", pages: ["interviews", "interviews/run", "interviews/score", "interviews/questions", "interviews/teams", "interviews/candidates"] },
    { title: "AI and privacy", pages: ["ai", "privacy"] },
    { title: "Help", pages: ["limits", "faq"] },
    { title: "Developers", pages: ["local-setup", "architecture", "api/http", "api/ws", "environment", "deployment", "security", "contributing"] },
];

export const SLUGS = GROUPS.flatMap((group) => group.pages);

export interface MenuGroup {
    title: string;
    pages: { href: string; title: string }[];
}
