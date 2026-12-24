// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
import * as THREE from "three";
import { AI_AT, BROWSERS_AT, DATA_AT, HTTP_AT, PATHS, POOL, RUNNER_AT, SOCKET_AT, TRAYS, VIDEO_AT, type Sim, type V3 } from "./sim";

/** One look for the whole scene. The page moves through several of them as it scrolls. */
export interface Palette {
    sheet: string;
    body: string;
    raised: string;
    deep: string;
    chalk: string;
    turret: string;
    /** What a browser sends, what it gets back, and video. */
    request: string;
    returned: string;
    stream: string;
    lamp: string;
    band: string;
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
    request: "#FF5A3C", returned: "#F1F4EA", stream: "#F2B134", lamp: "#FFC247", band: "#F2B134",
    line: "#8FD0CB", key: "#FFD9B0", sky: "#BFE9F0", bounce: "#5A1F16", shade: "#000000", shadow: 0.6, grid: 1,
};
export const DAY: Palette = {
    sheet: "#E6EDE4", body: "#0F7C80", raised: "#1E979A", deep: "#0E3A41", chalk: "#FFFFFF", turret: "#F0492E",
    request: "#F0492E", returned: "#0E2A2F", stream: "#F2B134", lamp: "#FFC247", band: "#F2B134",
    line: "#0E2A2F", key: "#FFF1DC", sky: "#FFFFFF", bounce: "#C98F7A", shade: "#0E3A41", shadow: 0.3, grid: 1,
};
export const RED: Palette = {
    sheet: VERMILION, body: "#0E3A41", raised: "#15525A", deep: INK, chalk: CHALK, turret: MARIGOLD,
    request: CHALK, returned: INK, stream: MARIGOLD, lamp: MARIGOLD, band: MARIGOLD,
    line: "#3B0D05", key: "#FFF0DC", sky: "#FFE3D6", bounce: "#D63A20", shade: "#5C1206", shadow: 0.55, grid: 2,
};
export const AMBER: Palette = {
    sheet: MARIGOLD, body: "#0F7C80", raised: "#1E979A", deep: "#0E3A41", chalk: CHALK, turret: VERMILION,
    request: VERMILION, returned: INK, stream: CHALK, lamp: "#FFD879", band: CHALK,
    line: INK, key: "#FFFFFF", sky: "#FFF3D6", bounce: "#D9962A", shade: "#6B3F00", shadow: 0.42, grid: 1.6,
};
export const TEAL: Palette = {
    sheet: "#085C62", body: "#E3EADF", raised: "#FFFFFF", deep: "#9FC4BE", chalk: INK, turret: VERMILION,
    request: VERMILION, returned: INK, stream: MARIGOLD, lamp: VERMILION, band: MARIGOLD,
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
export const SERVER_TOP = 0.2 + TRAYS * (TRAY_H + TRAY_GAP);

type Shade = Exclude<keyof Palette, "shadow" | "grid">;
/** The board on each screen: boxes and the lines between them, one more for every shape that arrives. */
const SHAPES: [x: number, y: number, w: number, h: number, shade: Shade][] = [
    [-0.85, 0.42, 0.6, 0.44, "raised"], [-0.3, 0.42, 0.42, 0.06, "chalk"], [0.25, 0.42, 0.6, 0.44, "band"], [0.25, 0.02, 0.06, 0.3, "chalk"],
    [0.25, -0.38, 0.6, 0.44, "turret"], [0.78, -0.38, 0.4, 0.06, "chalk"], [1.05, -0.38, 0.2, 0.44, "raised"], [-0.85, 0.02, 0.06, 0.3, "chalk"], [-0.85, -0.38, 0.6, 0.44, "band"],
];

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
    const tones: { material: THREE.MeshLambertMaterial; tone: THREE.Color; shade: Shade }[] = [];
    const solid = (shade: Shade) => {
        const material = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        tones.push({ material, tone: new THREE.Color(), shade });
        return material;
    };
    const body = solid("body");
    const raised = solid("raised");
    const deep = solid("deep");
    const chalk = solid("chalk");
    const red = solid("turret");
    const yellow = solid("band");
    const lamp = solid("lamp");
    const inks: Partial<Record<Shade, THREE.Material>> = { raised, chalk, turret: red, band: yellow };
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
    const place = (at: V3) => {
        const part = new THREE.Group();
        part.position.set(...at);
        group.add(part);
        return part;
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
    for (const { points } of PATHS)
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1]!, b = points[i]!;
            const along = a[2] === b[2];
            const sign = along ? Math.sign(b[0] - a[0]) : Math.sign(b[2] - a[2]);
            for (const side of [-0.24, 0.24])
                rails.push(
                    a[0] + (along ? sign * 0.24 : side), 0.01, a[2] + (along ? side : sign * 0.24),
                    b[0] + (along ? -sign * 0.24 : side), 0.01, b[2] + (along ? side : -sign * 0.24),
                );
        }
    const railLines = lines(rails, track);
    group.add(railLines);

    /* Two browsers with the same board on the screen, and a keyboard that sends what they do. */
    const stand = box(0.5, 0.7, 0.4);
    const screen = box(3, 2, 0.22);
    const glass = box(2.76, 1.76, 0.04);
    const keyboard = box(2.5, 0.16, 0.95);
    const stroke = keep(new THREE.BoxGeometry(1, 1, 0.03));
    const keycap = keep(new THREE.BoxGeometry(0.17, 0.1, 0.19));
    const browsers = BROWSERS_AT.map((at, n) => {
        const browser = place(at);
        browser.rotation.y = n ? 0.42 : 0.3;
        browser.scale.setScalar(0.92);
        put(browser, block(stand.geometry, stand.edges, deep), [0, 0.35, -0.3], n * 0.14);
        const monitor = block(screen.geometry, screen.edges, chalk);
        put(browser, monitor, [0, 1.65, -0.15], 0.1 + n * 0.14);
        put(monitor, block(glass.geometry, null, deep), [0, 0, 0.11]);
        const shapes = SHAPES.map(([x, y, w, h, ink]) => {
            const mesh = new THREE.Mesh(stroke, inks[ink]);
            put(monitor, mesh, [x, y, 0.14]);
            return { mesh, w, h, size: 0 };
        });
        put(browser, block(keyboard.geometry, keyboard.edges, body), [0, 0.08, 0.95], 0.18 + n * 0.14);
        const keys = new THREE.InstancedMesh(keycap, raised, 30);
        put(browser, keys, [0, 0.2, 0.95], 0.18 + n * 0.14);
        return { shapes, keys, down: new Float32Array(30), seen: 0 };
    });

    /* The WebSocket server: a hexagonal turret whose head turns to the one it sends to. */
    const socket = place(SOCKET_AT);
    const foot = shape(new THREE.CylinderGeometry(1.2, 1.3, 0.3, 6));
    put(socket, block(foot.geometry, foot.edges, deep), [0, 0.15, 0], 0.32);
    const turret = shape(new THREE.CylinderGeometry(0.85, 1.05, 1.5, 6));
    put(socket, block(turret.geometry, turret.edges, red), [0, 1.05, 0], 0.4);
    const head = new THREE.Group();
    put(socket, head, [0, 1.98, 0], 0.52);
    const cap = shape(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 6));
    head.add(block(cap.geometry, cap.edges, chalk));
    const pointer = box(1.15, 0.2, 0.26);
    put(head, block(pointer.geometry, pointer.edges, chalk), [0.72, 0, 0]);

    /* The HTTP server: a plinth and four trays. A tray slides out and lights up while it holds a request. */
    const plinth = box(2.1, 0.2, 2.1);
    const http = place(HTTP_AT);
    put(http, block(plinth.geometry, plinth.edges, deep), [0, 0.08, 0], 0.5);
    const tray = box(2, TRAY_H, 2);
    const handle = keep(new THREE.BoxGeometry(1.5, 0.13, 0.06));
    const trays = Array.from({ length: TRAYS }, (_, t) => {
        const mesh = block(tray.geometry, tray.edges, t === TRAYS - 1 ? raised : body);
        const light = new THREE.Mesh(handle, deep);
        put(mesh, light, [0, 0, 1.03]);
        put(http, mesh, [0, 0.2 + TRAY_H / 2 + t * (TRAY_H + TRAY_GAP), 0], 0.55 + t * 0.07);
        return { mesh, light, out: 0 };
    });

    /* PostgreSQL: three platters on a spindle. The top one jumps a little on each write. */
    const platter = shape(new THREE.CylinderGeometry(1.45, 1.45, 0.56, 56));
    const notch = keep(new THREE.BoxGeometry(0.5, 0.58, 0.14));
    const data = place(DATA_AT);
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

    /* Outside services, smaller than the parts of QuickDraw: a camera, a terminal and an AI. */
    const outside = (at: V3, when: number) => {
        const part = place(at);
        put(part, block(plinth.geometry, plinth.edges, deep), [0, 0.08, 0], when);
        return part;
    };
    const video = outside(VIDEO_AT, 1);
    const camera = box(1.3, 1, 1);
    put(video, block(camera.geometry, camera.edges, body), [0.15, 0.75, 0], 1.06);
    const lens = shape(new THREE.CylinderGeometry(0.2, 0.46, 0.6, 4, 1).rotateY(Math.PI / 4).rotateZ(-Math.PI / 2));
    put(video, block(lens.geometry, lens.edges, yellow), [-0.75, 0.75, 0], 1.1);
    const runner = outside(RUNNER_AT, 1.08);
    const terminal = box(1.7, 1.25, 0.3);
    const slate = block(terminal.geometry, terminal.edges, body);
    put(runner, slate, [0, 0.82, 0], 1.14);
    for (const [i, w] of [0.7, 1.1, 0.45].entries()) {
        const text = new THREE.Mesh(stroke, i === 2 ? yellow : chalk);
        text.scale.set(w, 0.1, 1);
        put(slate, text, [-0.65 + w / 2, 0.32 - i * 0.28, 0.16]);
    }
    const ai = outside(AI_AT, 1.16);
    const crystal = shape(new THREE.OctahedronGeometry(0.78));
    const gem = block(crystal.geometry, crystal.edges, yellow);
    put(ai, gem, [0, 1.05, 0], 1.22);

    /* Parcels */
    const cubes = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.34, 0.34, 0.34)), new THREE.MeshLambertMaterial(), POOL);
    cubes.frustumCulled = false;
    const cubeMaterial = cubes.material as THREE.MeshLambertMaterial;
    const request = new THREE.Color();
    const returned = new THREE.Color();
    const stream = new THREE.Color();
    for (let p = 0; p < POOL; p++) cubes.setColorAt(p, request);
    group.add(cubes);

    /* The line that closes round QuickDraw in the finished drawing. The outside services stay outside. */
    const [left, right, back, front] = [-10, 9.6, -6, 6.6];
    const corners: V3[] = [[left, 0, front], [right, 0, front], [right, 0, back], [left, 0, back], [left, 0, front]];
    const wallShape = keep(new THREE.BoxGeometry(1, 0.12, 0.12).translate(0.5, 0, 0));
    const fence = new THREE.MeshBasicMaterial({ color: VERMILION });
    const perimeter = 2 * (right - left + front - back);
    let before = 0;
    const sides = corners.slice(0, 4).map((from, i) => {
        const to = corners[i + 1]!;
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

    const other = new THREE.Color();
    const between = (color: THREE.Color, a: Palette, b: Palette, k: number, name: Shade) => color.set(a[name]).lerp(other.set(b[name]), k);

    /** Colours everything `k` of the way from one look to the next. */
    const grade = (a: Palette, b: Palette, k: number) => {
        between(sheet, a, b, k, "sheet");
        between(request, a, b, k, "request");
        between(returned, a, b, k, "returned");
        between(stream, a, b, k, "stream");
        between(shade.color, a, b, k, "shade");
        for (const material of [line, minor, major, track]) between(material.color, a, b, k, "line");
        shadow = a.shadow + (b.shadow - a.shadow) * k;
        grid = a.grid + (b.grid - a.grid) * k;
        for (const { tone, shade: name } of tones) between(tone, a, b, k, name);
        paint(Math.max(0, painted));
    };

    /** Returns whether anything that casts a shadow moved. */
    const update = (dt: number, elapsed: number, flat: number, enclosed: number) => {
        if (elapsed < 2.4) for (const part of falling) part.object.position.y = part.y + drop(elapsed - part.at);
        railLines.visible = elapsed > 0.3;

        for (let n = 0; n < browsers.length; n++) {
            const { shapes, keys, down } = browsers[n]!;
            // A key goes down for each thing that is sent
            if (sim.sent[n] !== browsers[n]!.seen) {
                browsers[n]!.seen = sim.sent[n]!;
                down[(sim.sent[n]! * 17) % 30] = 1;
            }
            for (let k = 0; k < 30; k++) {
                down[k] = Math.max(0, down[k]! - dt * 5);
                matrix.makeTranslation(-1.06 + (k % 10) * 0.236, -down[k]! * 0.07, (Math.floor(k / 10) - 1) * 0.27);
                keys.setMatrixAt(k, matrix);
            }
            keys.instanceMatrix.needsUpdate = true;
            // A full board starts again
            const count = sim.shapes[n]! % (shapes.length + 1);
            for (let i = 0; i < shapes.length; i++) {
                const part = shapes[i]!;
                part.size += ((i < count ? 1 : 0) - part.size) * (dt ? 1 - Math.exp(-dt * 11) : 1);
                part.mesh.visible = part.size > 0.02;
                part.mesh.scale.set(part.w * part.size, part.h * part.size, 1);
            }
        }

        head.rotation.y += (sim.looks - head.rotation.y) * (1 - Math.exp(-dt * 12));

        for (let t = 0; t < TRAYS; t++) {
            const part = trays[t]!;
            const busy = sim.trays[t]! > 0;
            part.out += ((busy ? 0.24 : 0) - part.out) * (1 - Math.exp(-dt * 12));
            part.mesh.position.z = part.out;
            part.light.material = busy ? lamp : deep;
        }

        if (sim.written !== seenWritten) {
            seenWritten = sim.written;
            bump = 1;
        }
        bump = Math.max(0, bump - dt * 5);
        for (let i = 0; i < 3; i++) {
            const { mesh, y } = platters[i]!;
            mesh.rotation.y += dt * (i === 1 ? -0.7 : 0.45);
            if (i === 2 && elapsed >= 2.4) mesh.position.y = y + 0.1 * bump * (2 - bump);
        }
        gem.rotation.y += dt * 0.6;

        for (let p = 0; p < POOL; p++) {
            const s = sim.scale[p]!;
            matrix.makeScale(s, s, s);
            matrix.setPosition(sim.position[p * 3]!, sim.position[p * 3 + 1]!, sim.position[p * 3 + 2]!);
            cubes.setMatrixAt(p, matrix);
            cubes.setColorAt(p, sim.tint[p] === 1 ? returned : sim.tint[p] === 2 ? stream : request);
        }
        cubes.instanceMatrix.needsUpdate = true;
        if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;

        for (const { mesh, size, before: start } of sides) {
            const shown = clamp((enclosed * perimeter - start) / size);
            mesh.visible = shown > 0;
            mesh.scale.x = Math.max(0.001, shown * size);
        }
        if (Math.abs(flat - painted) > 0.002) paint(flat);
        return elapsed < 2.4;
    };

    const dispose = () => {
        geometries.forEach((g) => g.dispose());
        tones.forEach((t) => t.material.dispose());
        [line, minor, major, track, shade, cubeMaterial, fence].forEach((m) => m.dispose());
        browsers.forEach(({ keys }) => keys.dispose());
        cubes.dispose();
    };

    return { group, update, grade, sheet, dispose };
}
