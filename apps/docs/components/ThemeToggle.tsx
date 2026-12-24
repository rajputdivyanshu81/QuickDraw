"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

/** CSS picks the icon, so it is right before React knows the theme. */
export function ThemeToggle() {
    const { resolvedTheme, setTheme } = useTheme();
    return (
        <button
            type="button"
            className="qd-icon-btn"
            aria-label="Switch between light and dark"
            title="Switch between light and dark"
            onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}
        >
            <Sun size={19} className="theme-dark-icon" />
            <Moon size={19} className="theme-light-icon" />
        </button>
    );
}
