/** The sheet when its colour follows the theme. */
export const LIGHT_SHEET = "#f7f9f3";
export const DARK_SHEET = "#0a2125";
/** Selection, previews and capture areas. Never part of a drawing. */
export const MARK = "#f0492e";

/**
 * Colours to draw with. A shape is always saved with `value`, so the same drawing can be
 * read on every board: `onLight` and `onDark` are only how it looks.
 */
export const INKS = [
    { name: "Ink", value: "black", onLight: "#0e2a2f", onDark: "#eef3ea" },
    { name: "Red", value: "#ef4444", onLight: "#c93419", onDark: "#ff7f64" },
    { name: "Blue", value: "#3b82f6", onLight: "#1f60bd", onDark: "#86baff" },
    { name: "Green", value: "#22c55e", onLight: "#1b7846", onDark: "#7dd39c" },
    { name: "Violet", value: "#6366f1", onLight: "#5a47c4", onDark: "#b6a9ff" },
    { name: "Amber", value: "#f59e0b", onLight: "#9a6200", onDark: "#f2b134" },
] as const;

const channel = (hex: string, at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

/** Whether light ink is easier to read on this colour, given as #rrggbb. */
export const isDark = (background: string) =>
    0.2126 * channel(background, 1) + 0.7152 * channel(background, 3) + 0.0722 * channel(background, 5) < 0.18;

/** How a saved colour looks on this board. A colour that is not in the list stays as it is. */
export function inkOn(background: string, color: string = "black"): string {
    const ink = INKS.find((i) => i.value === color);
    return ink ? ink[isDark(background) ? "onDark" : "onLight"] : color;
}
