"use client";

const MIN = 20, MAX = 80;

/** The line between two parts, moved by hand or with the arrow keys. It must be a direct child of the box it splits. */
export function Splitter({ direction, label, percent, onPercent }: {
    /** `row` for parts beside each other. */
    direction: "row" | "column";
    label: string;
    /** Of the first part. */
    percent: number;
    onPercent: (percent: number) => void;
}) {
    const isRow = direction === "row";
    const move = (to: number) => onPercent(Math.max(MIN, Math.min(MAX, to)));
    return (
        <div
            role="separator"
            aria-orientation={isRow ? "vertical" : "horizontal"}
            aria-label={label}
            aria-valuemin={MIN}
            aria-valuemax={MAX}
            aria-valuenow={Math.round(percent)}
            tabIndex={0}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const box = e.currentTarget.parentElement!.getBoundingClientRect();
                move(isRow ? ((e.clientX - box.left) / box.width) * 100 : ((e.clientY - box.top) / box.height) * 100);
            }}
            onKeyDown={(e) => {
                const step = { [isRow ? "ArrowLeft" : "ArrowUp"]: -5, [isRow ? "ArrowRight" : "ArrowDown"]: 5 }[e.key];
                if (!step) return;
                e.preventDefault();
                move(percent + step);
            }}
            className={`shrink-0 touch-none select-none border-line bg-board hover:bg-accent focus-visible:bg-accent focus-visible:outline-none active:bg-accent ${
                isRow ? "w-[7px] cursor-col-resize border-x" : "h-[7px] cursor-row-resize border-y"}`}
        />
    );
}
