// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
"use client";

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BALANCER_AT, CLIENT_AT, DATA_AT, QUEUE_Z, SERVICE_AT, type Sim } from "./sim";
import { AMBER, createWorld, DAY, NIGHT, RED, SERVER_TOP, smooth, TEAL } from "./world";

/** A camera stop. Angles in degrees; `span` is how many units fit across; `right` and `down` slide the picture on the page. */
type Stop = [x: number, y: number, z: number, turn: number, tilt: number, span: number, fov: number, right: number, down: number];

const WIDE: Stop[] = [
  [0.1, 0.8, 0.9, -20, 25, 17.8, 30, 0.01, 0.185],
  [-6.5, 1.35, 0.2, 10, 11, 8.2, 30, -0.25, 0.09],
  [0.9, 0.9, 0.4, -34, 33, 20.5, 30, 0.255, 0.03],
  [3.6, 0.6, 3, 9, 29, 18, 30, -0.27, 0.03],
  [0.4, 0.4, 1, 26, 24, 23, 30, 0.02, -0.15],
  [-1.2, 1.1, 0.4, -52, 17, 13.5, 30, 0.25, 0.05],
  [5, 1.1, -0.4, 30, 15, 11.5, 30, -0.25, 0.06],
  [0, 0, 0.3, 0, 62, 34, 9, 0, -0.17],
];
const TALL: Stop[] = [
  [0.4, 0.8, 0.8, -52, 34, 10.8, 30, 0, 0.055],
  [-6.6, 1.2, 0.3, 14, 16, 5.6, 30, 0, -0.25],
  [0.3, 0.6, 0, -48, 38, 11.5, 30, 0, -0.26],
  [3.4, 0.4, 3, 10, 36, 10.5, 30, 0, -0.25],
  [0.2, 0.4, 0.8, 24, 40, 17, 30, 0, -0.28],
  [-1, 0.8, 0.4, -42, 26, 8.5, 30, 0, -0.26],
  [5.4, 0.8, -0.6, 26, 24, 8, 30, 0, -0.26],
  [0, 0, 1.2, 0, 62, 20.5, 9, 0, -0.24],
];
const RAD = Math.PI / 180;

/** One per stop: the colour of the page there, and the half of a wide screen that holds the words. */
export const GRADES = ["theme", "red", "amber", "teal", "theme", "amber", "red", "theme"] as const;
const WORDS = ["", "right", "left", "right", "", "left", "right", ""] as const;
const LAST = GRADES.length - 1;
export type Grade = (typeof GRADES)[number];

export const LABEL_AT = [
  [CLIENT_AT[0], 2.75, 0],
  [BALANCER_AT[0], 2.25, 0],
  ...SERVICE_AT.map(([x, , z]) => [x, SERVER_TOP, z]),
  [DATA_AT[0], 2.6, DATA_AT[2]],
  [2.9, 0.7, QUEUE_Z],
] as const;

interface Props {
  sim: Sim;
  still: boolean;
  /** Where the page is, as a fraction of stops: 0 at the top, 7 at the end. */
  place: React.RefObject<number>;
  labels: React.RefObject<(HTMLElement | null)[]>;
  /** The element behind the canvas, painted to match the scene. */
  ground: React.RefObject<HTMLElement | null>;
  onGrade: (grade: Grade) => void;
  onKnock: (service: number) => void;
  onBurst: () => void;
}

function World({ sim, still, place, labels, ground, onGrade, onKnock, onBurst }: Props) {
  const { camera: anyCamera, size, gl, scene, invalidate } = useThree();
  const camera = anyCamera as THREE.PerspectiveCamera;
  const { resolvedTheme } = useTheme();
  const looks = useMemo(() => {
    const own = resolvedTheme === "light" ? DAY : NIGHT;
    const palettes = { theme: own, red: RED, amber: AMBER, teal: TEAL };
    return GRADES.map((name) => palettes[name]);
  }, [resolvedTheme]);
  const tint = useRef({ at: 0, from: -1, k: -1, name: "" });
  const world = useMemo(() => createWorld(sim), [sim]);
  const clock = useRef(still ? 10 : 0);
  const at = useRef(0);
  const filled = useRef(false);
  const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const slow = useRef({ time: 0, frames: 0, ratio: 0 });
  const point = useMemo(() => new THREE.Vector3(), []);
  const hemisphere = useRef<THREE.HemisphereLight>(null);
  const lamp = useRef<THREE.DirectionalLight>(null);
  const spare = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    // A still picture shows the system mid-flow.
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
    const a = stops[from];
    const b = stops[from + 1];
    const mix = (n: number) => a[n] + (b[n] - a[n]) * k;

    // The colour floods in between two chapters, while neither one's words are on screen.
    const c = tint.current;
    c.at += ((still ? 0 : place.current) - c.at) * (1 - Math.exp(-dt * 16));
    const chapter = Math.min(stops.length - 2, Math.floor(c.at));
    const opens = stops === TALL ? 0.8 : 0.56;
    const flood = smooth(Math.min(1, Math.max(0, (c.at - chapter - opens) / 0.2)));
    if (chapter !== c.from || flood !== c.k) {
      c.from = chapter;
      c.k = flood;
      const [x, y] = [looks[chapter], looks[chapter + 1]];
      world.grade(x, y, flood);
      lamp.current?.color.set(x.key).lerp(spare.set(y.key), flood);
      hemisphere.current?.color.set(x.sky).lerp(spare.set(y.sky), flood);
      hemisphere.current?.groundColor.set(x.bounce).lerp(spare.set(y.bounce), flood);
      scene.fog?.color.copy(world.sheet);
      if (ground.current) ground.current.style.backgroundColor = `#${world.sheet.getHexString()}`;
      const name = GRADES[flood < 0.5 ? chapter : chapter + 1];
      if (name !== c.name) onGrade((c.name = name) as Grade);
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
      mix(2) + Math.cos(turn) * Math.cos(tilt) * reach
    );
    camera.lookAt(mix(0), mix(1), mix(2));
    camera.setViewOffset(size.width, size.height, -mix(7) * size.width, -mix(8) * size.height, size.width, size.height);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = reach * 1.15;
      scene.fog.far = reach * 1.9 + 6;
    }

    // Reaching the queue sends one burst, so there is work waiting in it.
    if (!still && at.current > 2.55 && at.current < 3.3) {
      if (!filled.current) sim.burst();
      filled.current = true;
    } else if (at.current < 2) filled.current = false;

    const flat = smooth(Math.min(1, Math.max(0, (at.current - (LAST - 0.75)) / 0.6)));
    const enclosed = Math.min(1, Math.max(0, (at.current - (LAST - 0.55)) / 0.52));
    if (world.update(dt, clock.current, flat, enclosed)) gl.shadowMap.needsUpdate = true;

    camera.updateMatrixWorld();
    const shown = clock.current > 1.5;
    for (let i = 0; i < LABEL_AT.length; i++) {
      const label = labels.current[i];
      if (!label) continue;
      point.set(LABEL_AT[i][0], LABEL_AT[i][1], LABEL_AT[i][2]);
      // A service that has fallen over keeps its label, lower down.
      if (i > 1 && i < 5 && !sim.up[i - 2]) point.set(point.x + 2, 2.1, point.z);
      // Beside the stack while the headline is above it.
      const aside = i === 2 && stops === WIDE && at.current < 0.45 && sim.up[0];
      if (aside) point.set(point.x - 1.05, 1.5, point.z + 1);
      label.classList.toggle("is-left", aside);
      point.project(camera);
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      label.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      // Names stay out of the half of the screen that holds a chapter's words.
      const words = stops === WIDE ? WORDS[Math.round(at.current)] : "";
      const covered = words === "right" ? x > size.width * 0.44 : words === "left" && x < size.width * 0.53;
      const inside = shown && !covered && x > 50 && x < size.width - 50 && y > 40 && y < size.height;
      const opacity = inside ? "1" : "0";
      if (label.style.opacity !== opacity) label.style.opacity = opacity;
    }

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

  const hover = (on: boolean) => () => {
    gl.domElement.style.cursor = on ? "pointer" : "";
  };
  const press = (act: () => void) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    // A drag is not a click.
    if (e.delta < 6) act();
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
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-camera-far={40}
      />
      <primitive object={world.group} />
      {!still &&
        SERVICE_AT.map(([x, , z], i) => (
          <mesh key={i} visible={false} position={[x, 1.4, z]} onClick={press(() => onKnock(i))} onPointerOver={hover(true)} onPointerOut={hover(false)}>
            <boxGeometry args={[2.2, 2.9, 2.4]} />
          </mesh>
        ))}
      {!still && (
        <mesh visible={false} position={[CLIENT_AT[0], 1.4, 0.2]} onClick={press(onBurst)} onPointerOver={hover(true)} onPointerOut={hover(false)}>
          <boxGeometry args={[3, 2.8, 2.4]} />
        </mesh>
      )}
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
