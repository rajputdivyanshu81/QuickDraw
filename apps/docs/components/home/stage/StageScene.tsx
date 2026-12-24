// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { PARTS } from "./parts";
import type { Sim } from "./sim";
import { AMBER, createWorld, DAY, NIGHT, RED, smooth, TEAL } from "./world";

/** A camera stop. Angles in degrees; `span` is how many units fit across; `right` and `down` slide the picture on the page. */
type Stop = [x: number, y: number, z: number, turn: number, tilt: number, span: number, fov: number, right: number, down: number];

// One stop for the headline, one for each chapter and one for the end. All lists here have the same length.
const WIDE: Stop[] = [
    [1.3, 0.8, 2.4, -20, 25, 21.4, 30, 0.01, 0.185],
    [-6.2, 1.2, 0.4, 16, 19, 13.5, 30, -0.25, 0.08],
    [1.6, 0.4, 0.6, 26, 26, 29, 30, 0.04, -0.215],
    [4, 0.8, 0.8, 24, 25, 19.5, 30, 0.265, 0.04],
    [1.2, 0, 0.3, 0, 62, 37, 9, 0, -0.17],
];
const TALL: Stop[] = [
    [-1.6, 0.8, 0.2, -44, 36, 13.4, 30, 0, 0.05],
    [-4.6, 1.1, 0.6, 16, 24, 9, 30, 0, -0.25],
    [0.8, 0.4, 0.8, 24, 40, 18, 30, 0, -0.28],
    [3.6, 0.7, 1, 28, 34, 11.5, 30, 0, -0.26],
    [1.4, 0, 1.2, 0, 62, 26, 9, 0, -0.24],
];
const RAD = Math.PI / 180;

/** The colour of the page at each stop, and the half of a wide screen that holds the words. */
export const GRADES = ["theme", "red", "amber", "teal", "theme"] as const;
const WORDS = ["", "right", "", "left", ""] as const;
const LAST = GRADES.length - 1;
export type Grade = (typeof GRADES)[number];

interface Props {
    sim: Sim;
    still: boolean;
    /** Where the page is, as a fraction of stops: 0 at the top, 4 at the end. */
    place: React.RefObject<number>;
    labels: React.RefObject<(HTMLElement | null)[]>;
    /** The element behind the canvas, painted to match the scene. */
    ground: React.RefObject<HTMLElement | null>;
    onGrade: (grade: Grade) => void;
    onOpen: (href: string) => void;
}

function World({ sim, still, place, labels, ground, onGrade, onOpen }: Props) {
    const { camera: anyCamera, size, gl, scene, invalidate } = useThree();
    const camera = anyCamera as THREE.PerspectiveCamera;
    const { resolvedTheme } = useTheme();
    const looks = useMemo(() => {
        const palettes = { theme: resolvedTheme === "light" ? DAY : NIGHT, red: RED, amber: AMBER, teal: TEAL };
        return GRADES.map((name) => palettes[name]);
    }, [resolvedTheme]);
    const tint = useRef({ at: 0, from: -1, k: -1, name: "" });
    const world = useMemo(() => createWorld(sim), [sim]);
    const clock = useRef(still ? 10 : 0);
    const at = useRef(0);
    const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
    const slow = useRef({ time: 0, frames: 0, ratio: 0 });
    const point = useMemo(() => new THREE.Vector3(), []);
    const hemisphere = useRef<THREE.HemisphereLight>(null);
    const lamp = useRef<THREE.DirectionalLight>(null);
    const spare = useMemo(() => new THREE.Color(), []);

    useEffect(() => {
        gl.shadowMap.autoUpdate = false;
        // A still picture shows the system at work.
        if (still) for (let i = 0; i < 240; i++) sim.step(1 / 30);
        return () => world.dispose();
    }, [gl, world, sim, still]);

    useEffect(() => {
        scene.fog = new THREE.Fog("#000000", 10, 60);
        tint.current.k = -1;
        gl.shadowMap.needsUpdate = true;
        invalidate();
    }, [world, looks, scene, gl, invalidate]);

    useEffect(() => {
        const onMove = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return;
            pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
            pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
        };
        window.addEventListener("pointermove", onMove, { passive: true });
        return () => window.removeEventListener("pointermove", onMove);
    }, []);

    useFrame((_, rawDelta) => {
        const dt = still ? 0 : Math.min(rawDelta, 0.05);
        clock.current += dt;
        if (!still && clock.current > 1.35) sim.step(dt);

        at.current += ((still ? 0 : place.current) - at.current) * (1 - Math.exp(-dt * 5));
        const stops = size.width / size.height < 0.95 ? TALL : WIDE;
        const from = Math.min(stops.length - 2, Math.floor(at.current));
        const k = smooth(Math.min(1, Math.max(0, at.current - from)));
        const a = stops[from]!, b = stops[from + 1]!;
        const mix = (n: number) => a[n]! + (b[n]! - a[n]!) * k;

        // The colour floods in between two chapters, while neither one's words are on screen.
        const c = tint.current;
        c.at += ((still ? 0 : place.current) - c.at) * (1 - Math.exp(-dt * 16));
        const chapter = Math.min(stops.length - 2, Math.floor(c.at));
        const opens = stops === TALL ? 0.8 : 0.56;
        const flood = smooth(Math.min(1, Math.max(0, (c.at - chapter - opens) / 0.2)));
        if (chapter !== c.from || flood !== c.k) {
            c.from = chapter;
            c.k = flood;
            const x = looks[chapter]!, y = looks[chapter + 1]!;
            world.grade(x, y, flood);
            lamp.current?.color.set(x.key).lerp(spare.set(y.key), flood);
            hemisphere.current?.color.set(x.sky).lerp(spare.set(y.sky), flood);
            hemisphere.current?.groundColor.set(x.bounce).lerp(spare.set(y.bounce), flood);
            scene.fog?.color.copy(world.sheet);
            if (ground.current) ground.current.style.backgroundColor = `#${world.sheet.getHexString()}`;
            const name = GRADES[flood < 0.5 ? chapter : chapter + 1]!;
            if (name !== c.name) onGrade((c.name = name));
        }

        const p = pointer.current;
        p.sx += (p.x - p.sx) * (1 - Math.exp(-dt * 3));
        p.sy += (p.y - p.sy) * (1 - Math.exp(-dt * 3));
        const calm = 1 - Math.max(0, at.current - (LAST - 1));
        const settle = Math.exp(-clock.current * 1.7);
        const turn = (mix(3) + (p.sx * 5 + Math.sin(clock.current * 0.22) * 1.6) * calm - settle * 26) * RAD;
        const tilt = (mix(4) + p.sy * 2.5 * calm + settle * 10) * RAD;
        const fov = mix(6);
        const aspect = Math.min(size.width / size.height, 1.74);
        const reach = (mix(5) * (1 + settle * 0.25)) / (2 * Math.tan((fov * RAD) / 2) * aspect);
        camera.fov = fov;
        camera.near = reach * 0.1;
        camera.far = reach * 4;
        camera.position.set(
            mix(0) + Math.sin(turn) * Math.cos(tilt) * reach,
            mix(1) + Math.sin(tilt) * reach,
            mix(2) + Math.cos(turn) * Math.cos(tilt) * reach,
        );
        camera.lookAt(mix(0), mix(1), mix(2));
        camera.setViewOffset(size.width, size.height, -mix(7) * size.width, -mix(8) * size.height, size.width, size.height);
        if (scene.fog instanceof THREE.Fog) {
            scene.fog.near = reach * 1.15;
            scene.fog.far = reach * 1.9 + 6;
        }

        const flat = smooth(Math.min(1, Math.max(0, (at.current - (LAST - 0.75)) / 0.6)));
        const enclosed = Math.min(1, Math.max(0, (at.current - (LAST - 0.55)) / 0.52));
        if (world.update(dt, clock.current, flat, enclosed)) gl.shadowMap.needsUpdate = true;

        camera.updateMatrixWorld();
        const shown = clock.current > 1.5;
        // Names stay out of the half of the screen that holds a chapter's words.
        const words = stops === WIDE ? WORDS[Math.round(at.current)] : "";
        PARTS.forEach(({ at: [px, , pz], height }, i) => {
            const label = labels.current[i];
            if (!label) return;
            point.set(px, height, pz).project(camera);
            const x = ((point.x + 1) / 2) * size.width;
            const y = ((1 - point.y) / 2) * size.height;
            label.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
            const covered = words === "right" ? x > size.width * 0.44 : words === "left" && x < size.width * 0.53;
            const inside = shown && !covered && x > 4 && x < size.width - 4 && y > 40 && y < size.height;
            // Near the right edge the name stands on the other side of its line.
            label.classList.toggle("is-end", x > size.width - 135);
            const opacity = inside ? "1" : "0";
            if (label.style.opacity !== opacity) label.style.opacity = opacity;
        });

        // Slow machine: draw fewer pixels.
        const s = slow.current;
        s.time += rawDelta;
        if (++s.frames === 45) {
            if (!still && clock.current > 2.5 && s.time / 45 > 1 / 48 && rawDelta < 0.2) {
                s.ratio = Math.max(0.75, (s.ratio || gl.getPixelRatio()) * 0.82);
                gl.setPixelRatio(s.ratio);
            }
            s.time = s.frames = 0;
        }
    });

    const hover = (i: number, on: boolean) => () => {
        gl.domElement.style.cursor = on ? "pointer" : "";
        labels.current[i]?.classList.toggle("is-hot", on);
    };
    const press = (href: string) => (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        // A drag is not a click.
        if (e.delta < 6) onOpen(href);
    };

    return (
        <>
            <hemisphereLight ref={hemisphere} args={["#ffffff", "#ffffff", 1.35]} />
            <directionalLight
                ref={lamp}
                position={[-6, 13, 9]}
                intensity={2.3}
                castShadow
                shadow-mapSize={[2048, 2048]}
                shadow-bias={-0.0006}
                shadow-normalBias={0.03}
                shadow-camera-left={-14}
                shadow-camera-right={16}
                shadow-camera-top={12}
                shadow-camera-bottom={-12}
                shadow-camera-far={42}
            />
            <primitive object={world.group} />
            {!still && PARTS.map(({ name, at: [x, , z], height, href }, i) => (
                <mesh key={name} visible={false} position={[x, height / 2, z]} onClick={press(href)} onPointerOver={hover(i, true)} onPointerOut={hover(i, false)}>
                    <boxGeometry args={[2.8, height, 2.4]} />
                </mesh>
            ))}
        </>
    );
}

export default function StageScene({ active, onDrawn, ...props }: Props & { active: boolean; onDrawn: () => void }) {
    return (
        <Canvas
            shadows
            flat
            dpr={[1, 1.5]}
            frameloop={props.still ? "demand" : active ? "always" : "never"}
            camera={{ fov: 30, position: [0, 10, 20] }}
            gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
            onCreated={onDrawn}
        >
            <World {...props} />
        </Canvas>
    );
}
