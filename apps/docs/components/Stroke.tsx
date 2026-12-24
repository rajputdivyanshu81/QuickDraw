import { Ink } from "./Ink";

/** A line drawn by hand under a heading. Always the same size, because a stretched one would not draw evenly. */
export function Stroke({ tone, long = false }: { tone: "teal" | "red"; long?: boolean }) {
    return (
        <svg className="docs-stroke" width={long ? 230 : 96} height={12} viewBox={`0 0 ${long ? 230 : 96} 12`} aria-hidden="true">
            <Ink d={long ? "M3,7 C48,2 96,9 142,5 S204,4 227,7" : "M2,7 C22,3 44,9 64,5 S86,5 94,7"} tone={tone} width={long ? 4 : 3} />
        </svg>
    );
}
