// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
/** Isometric line drawing of the same model: the placeholder, and the fallback without WebGL. */
const C = Math.cos(Math.PI / 6);
const at = (x: number, y: number, z: number) => `${(300 + (x - z) * C * 40).toFixed(1)},${(250 + (x + z) * 20 - y * 40).toFixed(1)}`;

function Block({ x, z, w, d, h, accent }: { x: number; z: number; w: number; d: number; h: number; accent?: boolean }) {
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
    <svg viewBox="0 0 600 480" className={className} stroke="var(--line)" strokeWidth="1.5" strokeLinejoin="round" fill="none">
      <polygon points={[at(-5, 0, -3.4), at(5, 0, -3.4), at(5, 0, 3.4), at(-5, 0, 3.4)].join(" ")} />
      <polyline points={[at(-4, 0, 0), at(-1.8, 0, 0), at(0.4, 0, 0), at(3.4, 0, 0)].join(" ")} strokeDasharray="6 5" />
      <Block x={0.4} z={-2.2} w={1.3} d={1.3} h={1.2} />
      <Block x={3.4} z={-1.4} w={1.6} d={1.6} h={1.8} />
      <Block x={-1.8} z={0} w={1} d={1.6} h={1.5} accent />
      <Block x={0.4} z={0} w={1.3} d={1.3} h={1.2} />
      <Block x={-4} z={0} w={1.8} d={0.4} h={1.5} />
            <Block x={0.4} z={2.2} w={1.3} d={1.3} h={1.2} />
      <Block x={3.4} z={2.2} w={1.8} d={0.9} h={0.6} />
    </svg>
  );
}
