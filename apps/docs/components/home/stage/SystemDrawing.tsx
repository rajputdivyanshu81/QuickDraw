// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
import { AI_AT, BROWSERS_AT, DATA_AT, HTTP_AT, PATHS, RUNNER_AT, SOCKET_AT, VIDEO_AT, type V3 } from "./sim";

/** Isometric line drawing of the same model: the placeholder, and the fallback without WebGL. */
const C = Math.cos(Math.PI / 6);
const UNIT = 22;
const at = (x: number, y: number, z: number) => `${(290 + (x - z) * C * UNIT).toFixed(1)},${(162 + (x + z) * 0.5 * UNIT - y * UNIT).toFixed(1)}`;

function Block({ place: [x, , z], w, d, h, accent }: { place: V3; w: number; d: number; h: number; accent?: boolean }) {
    const [x0, x1, z0, z1] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    return (
        <g className={accent ? "qd-fill-accent" : "qd-fill-card"}>
            <polygon points={[at(x0, h, z0), at(x1, h, z0), at(x1, h, z1), at(x0, h, z1)].join(" ")} />
            <polygon points={[at(x0, h, z1), at(x1, h, z1), at(x1, 0, z1), at(x0, 0, z1)].join(" ")} />
            <polygon points={[at(x1, h, z0), at(x1, h, z1), at(x1, 0, z1), at(x1, 0, z0)].join(" ")} />
        </g>
    );
}

export function SystemDrawing({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 640 400" className={className} stroke="var(--line)" strokeWidth="1.5" strokeLinejoin="round" fill="none">
            {PATHS.map(({ points }, i) => <polyline key={i} points={points.map(([x, , z]) => at(x, 0, z)).join(" ")} strokeDasharray="6 5" />)}
            <Block place={BROWSERS_AT[0]!} w={0.5} d={2.8} h={2.4} />
            <Block place={BROWSERS_AT[1]!} w={0.5} d={2.8} h={2.4} />
            <Block place={SOCKET_AT} w={1.8} d={1.8} h={2.1} accent />
            <Block place={DATA_AT} w={2.5} d={2.5} h={2.2} />
            <Block place={HTTP_AT} w={2} d={2} h={2.8} />
            <Block place={VIDEO_AT} w={1.7} d={1.7} h={1.1} />
            <Block place={RUNNER_AT} w={1.7} d={1.7} h={1.1} />
            <Block place={AI_AT} w={1.7} d={1.7} h={1.1} />
        </svg>
    );
}
