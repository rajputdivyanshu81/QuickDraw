import type { ReactNode } from "react";
import { PaintBucket } from "lucide-react";
import { stylesOf, type Style } from "@/draw/style";

/** `undefined` is the usual look. */
const STROKES = [["Thin line", "thin", 1.5], ["Medium line", undefined, 3], ["Thick line", "thick", 5]] as const;
const SIZES = [["Small text", "small", 12], ["Medium text", undefined, 15], ["Large text", "large", 19]] as const;

/** Over the board: the look of the chosen shapes, or of the next one. */
export function StyleBar({ shapes, onChange, hint }: {
    /** The looks to show. Something that differs between them is not marked. */
    shapes: (Style & { type: string })[];
    onChange: (change: Style) => void;
    hint?: ReactNode;
}) {
    const can = (key: keyof Style) => shapes.some((s) => stylesOf(s.type).includes(key));
    const is = <K extends keyof Style>(key: K, value: Style[K]) =>
        shapes.every((s) => !stylesOf(s.type).includes(key) || s[key] === value);
    return (
        <div className="rm-float absolute left-3 top-3 z-10 max-w-[calc(100%-24px)] p-1">
            <div role="toolbar" aria-label="Look of the shape" className="no-scrollbar flex overflow-x-auto">
                {can("fill") && (
                    <button type="button" title="Fill" aria-label="Fill" aria-pressed={is("fill", true)} onClick={() => onChange({ fill: is("fill", true) ? undefined : true })} className="rm-icon"><PaintBucket /></button>
                )}
                {can("fill") && <span className="rm-sep !my-2" />}
                {can("stroke") && STROKES.map(([name, value, width]) => (
                    <button key={name} type="button" title={name} aria-label={name} aria-pressed={is("stroke", value)} onClick={() => onChange({ stroke: value })} className="rm-icon">
                        <svg viewBox="0 0 18 18" stroke="currentColor" strokeWidth={width} aria-hidden><path d="M1 9h16" /></svg>
                    </button>
                ))}
                {can("dash") && (
                    <button type="button" title="Dashed line" aria-label="Dashed line" aria-pressed={is("dash", true)} onClick={() => onChange({ dash: is("dash", true) ? undefined : true })} className="rm-icon">
                        <svg viewBox="0 0 18 18" stroke="currentColor" strokeWidth={2.5} strokeDasharray="4 3" aria-hidden><path d="M1 9h16" /></svg>
                    </button>
                )}
                {can("textSize") && can("stroke") && <span className="rm-sep !my-2" />}
                {can("textSize") && SIZES.map(([name, value, size]) => (
                    <button key={name} type="button" title={name} aria-label={name} aria-pressed={is("textSize", value)} onClick={() => onChange({ textSize: value })} className="rm-icon" style={{ fontSize: size }}>A</button>
                ))}
            </div>
            {hint && <p className="px-3 pb-1 pt-1.5 text-[13px] text-muted">{hint}</p>}
        </div>
    );
}
