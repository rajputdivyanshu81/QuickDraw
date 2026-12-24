import type { Config } from "tailwindcss";

export default {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // From globals.css, where each theme sets them. They take no opacity, as in bg-board/50.
      colors: {
        board: "var(--board)",
        raised: "var(--board-raised)",
        line: "var(--line)",
        rule: "var(--rule)",
        paper: "var(--paper)",
        muted: "var(--muted)",
        accent: "var(--vermilion)",
        "on-accent": "var(--on-accent)",
        marigold: "var(--marigold)",
        warn: "var(--warn)",
        live: "var(--ink-teal)",
      },
      fontFamily: {
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
        num: ["var(--font-martian)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
} satisfies Config;
