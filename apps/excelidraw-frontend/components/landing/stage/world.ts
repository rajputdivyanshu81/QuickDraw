// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
import * as THREE from "three";
import {
  BALANCER_AT, CLIENT_AT, DATA_AT, FROM_QUEUE, IN, POOL, QUEUE_X, QUEUE_Z, SERVICE_AT, TO_DATA, TO_QUEUE, TO_SERVICE, TRAYS,
  type Path, type Sim, type V3,
} from "./sim";

/** One look for the whole scene. The page moves through several of them as it scrolls. */
export interface Palette {
  sheet: string;
  body: string;
  raised: string;
  deep: string;
  chalk: string;
  turret: string;
  /** Requests on their way, sent back, and waiting. */
  request: string;
  returned: string;
  waiting: string;
  lamp: string;
  band: string;
  dead: string;
  line: string;
  key: string;
  sky: string;
  bounce: string;
  shade: string;
  shadow: number;
  grid: number;
}
const INK = "#0A2227";
const CHALK = "#F1F4EA";
const VERMILION = "#F0492E";
const MARIGOLD = "#F2B134";

/** Night: petrol almost black, lit by a warm lamp. */
export const NIGHT: Palette = {
  sheet: "#07181C", body: "#1C6C74", raised: "#2A8C92", deep: "#0E3A41", chalk: "#F1F4EA", turret: "#F0492E",
  request: "#FF5A3C", returned: "#F1F4EA", waiting: "#F2B134", lamp: "#FFC247", band: "#F2B134", dead: "#12282D",
  line: "#8FD0CB", key: "#FFD9B0", sky: "#BFE9F0", bounce: "#5A1F16", shade: "#000000", shadow: 0.6, grid: 1,
};
export const DAY: Palette = {
  sheet: "#E6EDE4", body: "#0F7C80", raised: "#1E979A", deep: "#0E3A41", chalk: "#FFFFFF", turret: "#F0492E",
  request: "#F0492E", returned: "#0E2A2F", waiting: "#F2B134", lamp: "#FFC247", band: "#F2B134", dead: "#8FA39A",
  line: "#0E2A2F", key: "#FFF1DC", sky: "#FFFFFF", bounce: "#C98F7A", shade: "#0E3A41", shadow: 0.3, grid: 1,
};
export const RED: Palette = {
  sheet: VERMILION, body: "#0E3A41", raised: "#15525A", deep: INK, chalk: CHALK, turret: MARIGOLD,
  request: CHALK, returned: INK, waiting: MARIGOLD, lamp: MARIGOLD, band: MARIGOLD, dead: "#7C2213",
  line: "#3B0D05", key: "#FFF0DC", sky: "#FFE3D6", bounce: "#D63A20", shade: "#5C1206", shadow: 0.55, grid: 2,
};
export const AMBER: Palette = {
  sheet: MARIGOLD, body: "#0F7C80", raised: "#1E979A", deep: "#0E3A41", chalk: CHALK, turret: VERMILION,
  request: VERMILION, returned: INK, waiting: CHALK, lamp: "#FFD879", band: CHALK, dead: "#8A6A2A",
  line: INK, key: "#FFFFFF", sky: "#FFF3D6", bounce: "#D9962A", shade: "#6B3F00", shadow: 0.42, grid: 1.6,
};
export const TEAL: Palette = {
  sheet: "#085C62", body: "#E3EADF", raised: "#FFFFFF", deep: "#9FC4BE", chalk: INK, turret: VERMILION,
  request: VERMILION, returned: INK, waiting: MARIGOLD, lamp: VERMILION, band: MARIGOLD, dead: "#4B7F80",
  line: "#062F33", key: "#FFF1DC", sky: "#E8FFFB", bounce: "#0E7A80", shade: "#012A2E", shadow: 0.5, grid: 1.6,
};

const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (t: number) => t * t * (3 - 2 * t);

const FALL = 0.42;
/** Height above rest, `t` seconds after a part is let go: it falls, then settles with one small hop. */
function drop(t: number) {
  if (t <= 0) return 11;
  if (t < FALL) return 11 * (1 - (t / FALL) ** 2);
  const u = (t - FALL) / 0.22;
  return u < 1 ? 0.7 * u * (1 - u) : 0;
}

const TRAY_H = 0.52;
const TRAY_GAP = 0.13;
const HALF = 1;
export const SERVER_TOP = 0.2 + TRAYS * (TRAY_H + TRAY_GAP);

interface Falling {
  object: THREE.Object3D;
  y: number;
  at: number;
}

/** Builds the scene once and moves it in place. No React, and no allocation in `update`. */
export function createWorld(sim: Sim) {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const keep = <T extends THREE.BufferGeometry>(g: T) => (geometries.push(g), g);

  // `tone` is the resting colour. `flat` turns the whole model into a line drawing by moving colour from lit to unlit.
  type Shade = Exclude<keyof Palette, "shadow" | "grid">;
  const tones: { material: THREE.MeshLambertMaterial; tone: THREE.Color; shade: Shade; service: number }[] = [];
  const solid = (shade: Shade, service = -1) => {
    const material = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    tones.push({ material, tone: new THREE.Color(), shade, service });
    return material;
  };
  const body = solid("body");
  const raised = solid("raised");
  const deep = solid("deep");
  const chalk = solid("chalk");
  const red = solid("turret");
  const yellow = solid("band");
  const lamp = solid("lamp");
  const serverTones = SERVICE_AT.map((_, i) => ({ body: solid("body", i), top: solid("raised", i) }));
  const line = new THREE.LineBasicMaterial({ transparent: true });
  const minor = new THREE.LineBasicMaterial({ transparent: true });
  const major = new THREE.LineBasicMaterial({ transparent: true });
  const track = new THREE.LineBasicMaterial({ transparent: true });

  const falling: Falling[] = [];
  const block = (geometry: THREE.BufferGeometry, edges: THREE.BufferGeometry | null, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    if (edges) mesh.add(new THREE.LineSegments(edges, line));
    return mesh;
  };
  const shape = (geometry: THREE.BufferGeometry, angle = 30) => ({ geometry: keep(geometry), edges: keep(new THREE.EdgesGeometry(geometry, angle)) });
  const box = (w: number, h: number, d: number) => shape(new THREE.BoxGeometry(w, h, d));
  const put = (parent: THREE.Object3D, object: THREE.Object3D, [x, y, z]: V3, at?: number) => {
    object.position.set(x, y, z);
    parent.add(object);
    if (at !== undefined) falling.push({ object, y, at });
    return object;
  };

  /* Floor: hairline squares, heavier every fifth, like the ruler ticks on the page. */
  const small: number[] = [];
  const large: number[] = [];
  for (let n = -45; n <= 45; n++) (n % 5 ? small : large).push(n, 0, -45, n, 0, 45, -45, 0, n, 45, 0, n);
  const lines = (points: number[], material: THREE.LineBasicMaterial) => {
    const geometry = keep(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return new THREE.LineSegments(geometry, material);
  };
  const floor = new THREE.Group();
  floor.add(lines(small, minor), lines(large, major));
  floor.position.y = -0.02;
  const shade = new THREE.ShadowMaterial();
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(60, 60)), shade);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.receiveShadow = true;
  group.add(floor, ground);

  /* Tracks: two rails per path, drawn on the floor. */
  const rails: number[] = [];
  const paths: Path[] = [IN, ...TO_SERVICE, ...TO_DATA, TO_QUEUE, FROM_QUEUE];
  for (const { points } of paths)
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const along = a[2] === b[2];
      const sign = along ? Math.sign(b[0] - a[0]) : Math.sign(b[2] - a[2]);
      for (const side of [-0.24, 0.24])
        rails.push(
          a[0] + (along ? sign * 0.24 : side), 0.01, a[2] + (along ? side : sign * 0.24),
          b[0] + (along ? -sign * 0.24 : side), 0.01, b[2] + (along ? side : -sign * 0.24)
        );
    }
  const railLines = lines(rails, track);
  group.add(railLines);

  /* Client: a screen with two people's code on it, and a keyboard that sends the requests. */
  const client = new THREE.Group();
  client.position.set(...CLIENT_AT);
  client.rotation.y = 0.3;
  group.add(client);
  const stand = box(0.5, 0.7, 0.4);
  put(client, block(stand.geometry, stand.edges, deep), [0, 0.35, -0.3], 0);
  const screen = box(3, 2, 0.22);
  const glass = box(2.76, 1.76, 0.04);
  const monitor = block(screen.geometry, screen.edges, chalk);
  put(client, monitor, [0, 1.65, -0.15], 0.1);
  put(monitor, block(glass.geometry, null, deep), [0, 0, 0.11]);
  const codeBar = keep(new THREE.BoxGeometry(1, 0.075, 0.03).translate(0.5, 0, 0));
  const widths = [1.35, 1.05, 1.6, 1.25, 0.95, 1.45, 0.5, 0.2];
  const indents = [0, 0.15, 0.15, 0.3, 0.3, 0.45, 0.15, 0];
  const bars = widths.map((w, i) => {
    const bar = new THREE.Mesh(codeBar, i === 3 ? yellow : i === 5 ? red : raised);
    put(monitor, bar, [-1.15 + indents[i], 0.68 - i * 0.19, 0.14]);
    return { bar, w };
  });
  const keyboard = box(2.5, 0.16, 0.95);
  put(client, block(keyboard.geometry, keyboard.edges, body), [0, 0.08, 0.95], 0.18);
  const keys = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.17, 0.1, 0.19)), raised, 30);
  put(client, keys, [0, 0.2, 0.95], 0.18);
  const keyDown = new Float32Array(30);

  /* Balancer: a hexagonal turret whose head turns to the service it picked. */
  const balancer = new THREE.Group();
  balancer.position.set(...BALANCER_AT);
  group.add(balancer);
  const foot = shape(new THREE.CylinderGeometry(1.2, 1.3, 0.3, 6));
  put(balancer, block(foot.geometry, foot.edges, deep), [0, 0.15, 0], 0.22);
  const turret = shape(new THREE.CylinderGeometry(0.85, 1.05, 1.5, 6));
  put(balancer, block(turret.geometry, turret.edges, red), [0, 1.05, 0], 0.3);
  const head = new THREE.Group();
  put(balancer, head, [0, 1.98, 0], 0.42);
  const cap = shape(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 6));
  head.add(block(cap.geometry, cap.edges, chalk));
  const pointer = box(1.15, 0.2, 0.26);
  put(head, block(pointer.geometry, pointer.edges, chalk), [0.72, 0, 0]);

  /* Services: a plinth and four trays. A tray slides out and lights up while it holds a request. */
  const plinth = box(HALF * 2.1, 0.2, HALF * 2.1);
  const tray = box(HALF * 2, TRAY_H, HALF * 2);
  const handle = keep(new THREE.BoxGeometry(1.5, 0.13, 0.06));
  const dim = solid("deep");
  const servers = SERVICE_AT.map(([x, , z], i) => {
    // Hinged on the far bottom edge, so it can fall over.
    const hinge = new THREE.Group();
    hinge.position.set(x + HALF, 0, z);
    group.add(hinge);
    put(group, block(plinth.geometry, plinth.edges, deep), [x, 0.08, z], 0.45 + i * 0.1);
    const trays = Array.from({ length: TRAYS }, (_, t) => {
      const mesh = block(tray.geometry, tray.edges, t === TRAYS - 1 ? serverTones[i].top : serverTones[i].body);
      const light = new THREE.Mesh(handle, dim);
      put(mesh, light, [0, 0, HALF + 0.03]);
      put(hinge, mesh, [-HALF, 0.2 + TRAY_H / 2 + t * (TRAY_H + TRAY_GAP), 0], 0.5 + i * 0.1 + t * 0.07);
      return { mesh, light, out: 0 };
    });
    return { hinge, trays, angle: 0, spin: 0, dark: 0 };
  });

  /* Data: three platters on a spindle. The top one jumps a little on each write. */
  const platter = shape(new THREE.CylinderGeometry(1.45, 1.45, 0.56, 56));
  const notch = keep(new THREE.BoxGeometry(0.5, 0.58, 0.14));
  const data = new THREE.Group();
  data.position.set(...DATA_AT);
  group.add(data);
  const platters = [0, 1, 2].map((i) => {
    const mesh = block(platter.geometry, platter.edges, i === 1 ? yellow : body);
    for (let n = 0; n < 3; n++) {
      const mark = new THREE.Mesh(notch, i === 1 ? deep : raised);
      mark.position.set(Math.cos((n * Math.PI) / 1.5) * 1.23, 0, Math.sin((n * Math.PI) / 1.5) * 1.23);
      mark.rotation.y = (-n * Math.PI) / 1.5;
      mesh.add(mark);
    }
    put(data, mesh, [0, 0.36 + i * 0.72, 0], 0.72 + i * 0.09);
    return { mesh, y: 0.36 + i * 0.72 };
  });
  const spindle = shape(new THREE.CylinderGeometry(0.22, 0.22, 2.5, 24));
  put(data, block(spindle.geometry, spindle.edges, chalk), [0, 1.25, 0], 1);
  let bump = 0;

  /* Queue: a long tray with 24 places. */
  const length = QUEUE_X[1] - QUEUE_X[0];
  const middle = (QUEUE_X[0] + QUEUE_X[1]) / 2;
  const bed = box(length + 0.3, 0.3, 1.36);
  put(group, block(bed.geometry, bed.edges, body), [middle, 0.15, QUEUE_Z], 0.9);
  const wall = box(length + 0.3, 0.34, 0.1);
  put(group, block(wall.geometry, wall.edges, raised), [middle, 0.47, QUEUE_Z - 0.63], 0.98);
  put(group, block(wall.geometry, wall.edges, raised), [middle, 0.47, QUEUE_Z + 0.63], 1.02);

  /* Requests */
  const cubes = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.34, 0.34, 0.34)), new THREE.MeshLambertMaterial(), POOL);
  cubes.frustumCulled = false;
  const cubeMaterial = cubes.material as THREE.MeshLambertMaterial;
  const request = new THREE.Color();
  const returned = new THREE.Color();
  const waiting = new THREE.Color();
  for (let p = 0; p < POOL; p++) cubes.setColorAt(p, request);
  group.add(cubes);

  /* The line that closes round the finished drawing. */
  const [left, right, back, front] = [-9.2, 9, -6, 7];
  const corners: V3[] = [[left, 0, front], [right, 0, front], [right, 0, back], [left, 0, back], [left, 0, front]];
  const wallShape = keep(new THREE.BoxGeometry(1, 0.12, 0.12).translate(0.5, 0, 0));
  const fence = new THREE.MeshBasicMaterial({ color: VERMILION });
  const perimeter = 2 * (right - left + front - back);
  let before = 0;
  const sides = corners.slice(0, 4).map((from, i) => {
    const to = corners[i + 1];
    const size = Math.hypot(to[0] - from[0], to[2] - from[2]);
    const mesh = new THREE.Mesh(wallShape, fence);
    mesh.position.set(from[0], 0.05, from[2]);
    mesh.rotation.y = -Math.atan2(to[2] - from[2], to[0] - from[0]);
    group.add(mesh);
    const side = { mesh, size, before };
    before += size;
    return side;
  });

  const matrix = new THREE.Matrix4();
  const sheet = new THREE.Color();
  let shadow = 0;
  let grid = 1;
  let painted = -1;
  let seenSent = 0;
  let seenWritten = 0;

  const paint = (flat: number) => {
    for (const { material, tone } of tones) {
      material.color.copy(tone).multiplyScalar(1 - flat);
      material.emissive.copy(sheet).multiplyScalar(flat);
    }
    line.opacity = 0.5 + 0.5 * flat;
    track.opacity = 0.45 + 0.35 * flat;
    minor.opacity = 0.09 * grid;
    major.opacity = 0.22 * grid;
    shade.opacity = shadow * (1 - flat);
    painted = flat;
  };

  const dead = new THREE.Color();
  const other = new THREE.Color();
  const between = (color: THREE.Color, a: Palette, b: Palette, k: number, name: Shade) =>
    color.set(a[name]).lerp(other.set(b[name]), k);
  const fade = (entry: (typeof tones)[number]) => {
    const dark = entry.service < 0 ? 0 : servers[entry.service].dark;
    if (dark > 0) entry.tone.lerp(dead, dark);
  };
  let look: [Palette, Palette, number] = [NIGHT, NIGHT, 0];

  /** Colours everything `k` of the way from one look to the next. */
  const grade = (a: Palette, b: Palette, k: number) => {
    look = [a, b, k];
    between(sheet, a, b, k, "sheet");
    between(dead, a, b, k, "dead");
    between(request, a, b, k, "request");
    between(returned, a, b, k, "returned");
    between(waiting, a, b, k, "waiting");
    between(shade.color, a, b, k, "shade");
    for (const material of [line, minor, major, track]) between(material.color, a, b, k, "line");
    shadow = a.shadow + (b.shadow - a.shadow) * k;
    grid = a.grid + (b.grid - a.grid) * k;
    for (const entry of tones) {
      between(entry.tone, a, b, k, entry.shade);
      fade(entry);
    }
    paint(Math.max(0, painted));
  };

  /** Returns whether anything that casts a shadow moved. */
  const update = (dt: number, elapsed: number, flat: number, enclosed: number) => {
    let moved = elapsed < 2.4;
    if (elapsed < 2.4) for (const part of falling) part.object.position.y = part.y + drop(elapsed - part.at);
    railLines.visible = elapsed > 0.3;

    // A key goes down for each request.
    if (sim.sent !== seenSent) {
      seenSent = sim.sent;
      keyDown[(sim.sent * 17) % 30] = 1;
    }
    for (let k = 0; k < 30; k++) {
      keyDown[k] = Math.max(0, keyDown[k] - dt * 5);
      matrix.makeTranslation(-1.06 + (k % 10) * 0.236, -keyDown[k] * 0.07, (Math.floor(k / 10) - 1) * 0.27);
      keys.setMatrixAt(k, matrix);
    }
    keys.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < bars.length; i++) {
      // Lines on the screen retype themselves, two at a time.
      const t = (elapsed * 0.16 + (i % 4) * 0.13 + (i > 3 ? 0.07 : 0)) % 1;
      bars[i].bar.scale.x = Math.max(0.03, bars[i].w * clamp(t * 5));
    }

    const want = -Math.atan2(SERVICE_AT[sim.lastTarget][2], 2.6);
    head.rotation.y += (want - head.rotation.y) * (1 - Math.exp(-dt * 14));

    for (let i = 0; i < 3; i++) {
      const server = servers[i];
      const down = !sim.up[i];
      if (down && sim.backIn[i] > 0.75) {
        if (server.angle < Math.PI / 2 || server.spin) {
          server.spin += (4 + 20 * Math.sin(server.angle)) * dt;
          server.angle += server.spin * dt;
          if (server.angle >= Math.PI / 2) {
            server.angle = Math.PI / 2;
            server.spin = server.spin > 1.2 ? -server.spin * 0.28 : 0;
          }
          moved = true;
        }
      } else if (server.angle > 0) {
        server.spin = 0;
        server.angle = Math.max(0, server.angle - dt * Math.max(0.6, server.angle * 6));
        moved = true;
      }
      server.hinge.rotation.z = -server.angle;
      const dark = down ? Math.min(1, server.dark + dt * 3) : Math.max(0, server.dark - dt * 3);
      if (dark !== server.dark) {
        server.dark = dark;
        for (const entry of tones) {
          if (entry.service !== i) continue;
          between(entry.tone, ...look, entry.shade);
          fade(entry);
        }
        painted = -1;
      }
      const slump = server.angle / (Math.PI / 2);
      for (let t = 0; t < TRAYS; t++) {
        const part = server.trays[t];
        const busy = sim.trays[i][t] > 0;
        part.out += ((busy ? 0.24 : 0) - part.out) * (1 - Math.exp(-dt * 12));
        part.mesh.position.z = part.out + slump * (t % 2 ? 0.22 : -0.16);
        part.mesh.position.x = -HALF - slump * (t % 2 ? 0.02 : 0.1);
        const material = busy ? lamp : dim;
        if (part.light.material !== material) part.light.material = material;
      }
    }

    if (sim.written !== seenWritten) {
      seenWritten = sim.written;
      bump = 1;
    }
    bump = Math.max(0, bump - dt * 5);
    for (let i = 0; i < 3; i++) {
      platters[i].mesh.rotation.y += dt * (i === 1 ? -0.7 : 0.45);
      if (i === 2 && elapsed >= 2.4) platters[i].mesh.position.y = platters[i].y + 0.1 * bump * (2 - bump);
    }

    for (let p = 0; p < POOL; p++) {
      const s = sim.scale[p];
      matrix.makeScale(s, s, s);
      matrix.setPosition(sim.position[p * 3], sim.position[p * 3 + 1], sim.position[p * 3 + 2]);
      cubes.setMatrixAt(p, matrix);
      cubes.setColorAt(p, sim.tint[p] === 1 ? returned : sim.tint[p] === 2 ? waiting : request);
    }
    cubes.instanceMatrix.needsUpdate = true;
    if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;

    for (const { mesh, size, before: start } of sides) {
      const shown = clamp((enclosed * perimeter - start) / size);
      mesh.visible = shown > 0;
      mesh.scale.x = Math.max(0.001, shown * size);
    }
    if (Math.abs(flat - painted) > 0.002) paint(flat);
    return moved;
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    tones.forEach((t) => t.material.dispose());
    [line, minor, major, track, shade, cubeMaterial, fence].forEach((m) => m.dispose());
    keys.dispose();
    cubes.dispose();
  };

  return { group, update, grade, sheet, dispose };
}
export type World = ReturnType<typeof createWorld>;
