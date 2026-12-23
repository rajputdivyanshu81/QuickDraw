/** A stroke that draws itself. `at` is the delay in seconds. */
export function Ink({ d, at = 0, tone = "violet", width = 2.5 }: {
    d: string;
    at?: number;
    tone?: "violet" | "orange" | "paper";
    width?: number;
}) {
    return (
        <path
            d={d}
            pathLength={1}
            className={`qd-ink qd-ink-${tone}`}
            strokeWidth={width}
            style={{ animationDelay: `${at}s` }}
        />
    );
}

/** Handwritten label that appears after its shape. */
export function Note({ x, y, children, at = 0, tone = "paper", size = 18, anchor = "middle" }: {
    x: number;
    y: number;
    children: React.ReactNode;
    at?: number;
    tone?: "violet" | "orange" | "paper";
    size?: number;
    anchor?: "start" | "middle" | "end";
}) {
    return (
        <text
            x={x}
            y={y}
            fontSize={size}
            textAnchor={anchor}
            className={`qd-note qd-note-${tone}`}
            style={{ animationDelay: `${at}s` }}
        >
            {children}
        </text>
    );
}
