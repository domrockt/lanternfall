/**
 * HD-2D-Renderer-Proto (M11-proto) — Sicht-Stand (Lane m11-proto-sight, K1).
 *
 * Eigenständiger Entry NEBEN dem Phaser-Spiel (kein Umbau der Phaser-Szenen):
 * - Vite dev:  http://<host>:<port>/src/render3d/index.html
 * - Das echte Szenen-Schalten (?r=three) kommt in der Anbindungs-Karte NACH m11-split.
 *
 * K1 (m11-proto-sight): Weltfeld + Boden/Wasser/Stimmung aus m11-world-ground-mood
 * (src/render3d/worldfield.ts + details.ts) und echte Schmiede-Requisiten
 * (propsGltf.ts) statt Platzhalter-Klötzen. Leitfaden §5.3/§10: WebGLRenderer
 * (antialias:false, high-performance), ganzzahlige Hochskalierung (nearest),
 * Kamera FOV 25°, ~50° Neigung, am Texelraster eingerastet. Toon-Lambert 3 Stufen
 * (Mond + Laterne, in den Welt-Shadern nachgeführt), Nebelschwaden, Post
 * (Bloom/DoF), ganzzahlige Skalierung (§5.3). KEINE Leistungsoptimierung hier —
 * Gerätemessung liegt bei m11-proto-device.
 */
import * as THREE from "three";
import { createMockEnemies, advanceMockSim } from "./mockSim";
import { LightsRig } from "./lights";
import { PostPipeline } from "./post";
import { BillboardLayer } from "./billboards";
import { WorldField, cellAt, findShore, findWalkableAnchor, heightNearest } from "./worldfield";
import { DetailLayer } from "./details";
import { PropFieldGltf, type PropsStatus } from "./propsGltf";

// Lane m11-render3d-res-query (FIX 2 aus m11-proto-device-r2): Stufen-Schaltung
// per Query-Param `?res=native|75|50|host` — native ist der Gerät-Standard
// (2560×1600, Redmi Pad); `host` (1280×720) dient NUR der Host-Aufnahme in der
// Fenster-Auflösung (Sicht-Belege m11-proto-sight), keine Gerätestufe.
const RES_STAGES = {
  native: { w: 2560, h: 1600 },
  "75": { w: 1920, h: 1200 },
  "50": { w: 1280, h: 800 },
  host: { w: 1280, h: 720 },
} as const;
type ResStage = keyof typeof RES_STAGES;

function resolveResStage(): ResStage {
  const value = new URLSearchParams(location.search).get("res");
  if (value === null || value === "") return "native";
  if (value in RES_STAGES) return value as ResStage;
  console.warn(`?res=${value} unbekannt — erlaubt: native|75|50|host; verwende native`);
  return "native";
}

const RES_STAGE: ResStage = resolveResStage();
const LOW_RES_W = RES_STAGES[RES_STAGE].w;
const LOW_RES_H = RES_STAGES[RES_STAGE].h;
const FOV = 25; // Leitfaden §5.3: 22–28°
const TILT_DEG = 50; // ~50° über dem Boden
const CAM_DIST = 14;

/** Kamera-Vorschläge für die Sicht-Belege (relativ zum Spieler). */
type CamName = "game" | "close" | "overview" | "shore";
const CAM_SETUP: Record<CamName, { dist: number; tiltDeg: number; fov: number; lift: number }> = {
  game: { dist: 14, tiltDeg: 50, fov: 25, lift: 0.6 },
  close: { dist: 8.5, tiltDeg: 40, fov: 25, lift: 0.8 },
  overview: { dist: 34, tiltDeg: 52, fov: 25, lift: 0.6 },
  shore: { dist: 20, tiltDeg: 26, fov: 25, lift: 0.6 },
};

function boot(): void {
  const q = new URLSearchParams(location.search);
  const probe = q.get("probe") === "1";
  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: probe, // ?probe=1: Pixel-Readback für Farb-Fehlersuche
  });
  renderer.setSize(LOW_RES_W, LOW_RES_H, false);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap; // harte Pixel-Schatten passen zur Optik

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, LOW_RES_W / LOW_RES_H, 0.5, 300);

  const lights = new LightsRig(scene);
  const post = new PostPipeline(renderer, LOW_RES_W, LOW_RES_H);

  // Debug (Probe): ?dbg=nowater|noterrain|nodetails blendet Ebenen aus.
  const dbg = q.get("dbg");

  // Weltfeld + Details + Requisiten (K1): Weltraum [0,96)², Anker auf begehbarem Boden.
  const anchor = findWalkableAnchor();
  const world = new WorldField();
  scene.add(world.group);
  if (dbg === "nowater") world.group.children[1].visible = false;
  if (dbg === "noterrain") world.group.children[0].visible = false;
  const details = new DetailLayer();
  scene.add(details.group);
  if (dbg === "nodetails") details.group.visible = false;

  /** Ganzzahlige Hochskalierung: kurze Seite füllen, Rest als Rand (Leitfaden §5.3). */
  const canvas2 = canvas;
  function resize(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.max(1, Math.floor(Math.min(vw / LOW_RES_W, vh / LOW_RES_H)));
    canvas2.style.width = `${LOW_RES_W * scale}px`;
    canvas2.style.height = `${LOW_RES_H * scale}px`;
  }
  window.addEventListener("resize", resize);
  resize();

  // Mock-SimView: feste Testdaten, echte Simulation kommt nach m11-split.
  const sim = createMockEnemies();
  // Spieler auf den Weltfeld-Anker setzen (Mock startet um (0,0)).
  sim.playerX = anchor.x;
  sim.playerZ = anchor.z;
  for (let i = 0; i < sim.count; i++) {
    sim.x[i] += anchor.x;
    sim.z[i] += anchor.z;
  }
  const props = new PropFieldGltf(anchor.x, anchor.z);
  scene.add(props.group);
  const billboards = new BillboardLayer(sim, scene);

  // Kamera am Texelraster (§5.3): Welt-meter-pro-Low-Res-Texel am Zielpunkt.
  const texelWorld = (2 * CAM_DIST * Math.tan((25 * Math.PI) / 360)) / LOW_RES_H;
  function snap(v: number): number {
    return Math.round(v / texelWorld) * texelWorld;
  }

  // Sicht-Beleg-Steuerung (K2): Kameramodus + Spielerpose/Spaziergang.
  let camName: CamName = "game";
  let pose: { x: number; z: number } | null = null;
  let walk: { t0: number; seconds: number } | null = null;
  const WALK_LEG_M = 5;

  const status = document.getElementById("lf3d-status");

  // Debug/Probe-Schalter (Spike): ?post=0 überspringt die Post-Pipeline.
  const usePost = q.get("post") !== "0";

  // Budget-Beleg (K4): info über beide Pässe (Szene + Post) akkumulieren.
  renderer.info.autoReset = false;

  let last = performance.now();
  let jsMsAvg = 0;
  let jsMsMax = 0;

  function camRightVector(out: THREE.Vector3): THREE.Vector3 {
    return out.set(1, 0, 0).applyQuaternion(camera.quaternion);
  }
  const camRight = new THREE.Vector3();

  function frame(now: number): void {
    const t0 = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    renderer.info.reset();

    const tSec = now / 1000;
    // Spike: der Mock-Spieler wandert langsam (oder Sicht-Pose/Spaziergang).
    advanceMockSim(sim, dt);
    if (walk) {
      const wt = (now - walk.t0) / 1000;
      const leg = Math.floor(wt / (walk.seconds / 4)) % 4;
      const frac = (wt / (walk.seconds / 4)) % 1;
      const dirs: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      const [dx, dz] = dirs[leg];
      sim.playerX += dx * WALK_LEG_M * dt / (walk.seconds / 4);
      sim.playerZ += dz * WALK_LEG_M * dt / (walk.seconds / 4);
      void frac;
    } else if (pose) {
      sim.playerX = pose.x;
      sim.playerZ = pose.z;
    } else {
      sim.playerX = anchor.x + Math.sin(tSec * 0.12) * 6;
      sim.playerZ = anchor.z + Math.cos(tSec * 0.12) * 6;
    }

    lights.update(sim.playerX, sim.playerZ, tSec);
    billboards.update(sim, lights.lantern.position, tSec);

    // Kamera: Zielpunkt auf Geländehöhe, Position am Texelraster eingerastet.
    const setup = CAM_SETUP[camName];
    const groundY = heightNearest(sim.playerX, sim.playerZ);
    const tx = snap(sim.playerX);
    const tz = snap(sim.playerZ);
    const texel = (2 * setup.dist * Math.tan((setup.fov * Math.PI) / 360)) / LOW_RES_H;
    const sx = Math.round(sim.playerX / texel) * texel;
    const sz = Math.round(sim.playerZ / texel) * texel;
    if (camName === "shore") {
      const shore = findShore(sim.playerX, sim.playerZ);
      const dirX = shore.x - sim.playerX;
      const dirZ = shore.z - sim.playerZ;
      const len = Math.hypot(dirX, dirZ) || 1;
      // Kamera hinter dem Spieler, Ufer im Blick; flacher Tilt zeigt Wasser + Horizont.
      const tilt = (setup.tiltDeg * Math.PI) / 180;
      const dist = setup.dist;
      camera.position.set(
        sx - (dirX / len) * dist,
        groundY + Math.sin(tilt) * dist,
        sz - (dirZ / len) * dist,
      );
      camera.fov = setup.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(shore.x, 0.4, shore.z);
    } else {
      const tilt = (setup.tiltDeg * Math.PI) / 180;
      camera.position.set(
        sx,
        groundY + Math.sin(tilt) * setup.dist,
        sz - Math.cos(tilt) * setup.dist,
      );
      camera.fov = setup.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(tx, groundY + setup.lift, tz);
    }

    world.update(camera.position, lights.lantern.position, tSec);
    details.update(camera.position, camRightVector(camRight), tSec);

    if (usePost) {
      post.render(scene, camera);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }

    // ?probe=1: Pixel-Samples INNERHALB des Frames lesen (Buffer bleibt sonst nicht erhalten).
    const hook = (window as unknown as { __lf3d?: { pending?: [number, number][] | null; last?: number[][] } }).__lf3d;
    if (probe && hook?.pending) {
      const gl = renderer.getContext();
      hook.last = hook.pending.map(([x, y]) => {
        const px = new Uint8Array(4);
        gl.readPixels(x, LOW_RES_H - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return Array.from(px.slice(0, 3));
      });
      hook.pending = null;
    }

    if (status) {
      const info = renderer.info;
      status.textContent =
        `render3d sight | sim ${sim.count} enemies | calls ${info.render.calls} tris ${info.render.triangles}`;
    }
    // JS-ms je Frame (Budget §10 ≤ 5 ms): CPU-Anteil des Frames (ohne GPU-Wait).
    const js = performance.now() - t0;
    jsMsAvg = jsMsAvg * 0.95 + js * 0.05;
    if (js > jsMsMax) jsMsMax = js;
    window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);

  /** Qualitätswechsel für verify-3d (K4): z. B. 640×360 „mittel“ / 960×540 „hoch“. */
  function setResolution(w: number, h: number): void {
    renderer.setSize(w, h, false);
    post.resize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lowRes.w = w;
    lowRes.h = h;
  }
  const lowRes: { w: number; h: number } = { w: LOW_RES_W, h: LOW_RES_H };

  // Beleg-Hook für scripts/verify-3d.mjs (K4) + Sicht-Belege (K2).
  (window as unknown as Record<string, unknown>).__lf3d = {
    rendererString: (() => {
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
      } catch {
        return "unknown";
      }
    })(),
    info: renderer.info,
    lowRes,
    resStage: RES_STAGE,
    setResolution,
    jsMs: () => ({ avg: jsMsAvg, max: jsMsMax }),
    pending: null as [number, number][] | null,
    last: null as number[][] | null,
    anchor,
    fieldProbe: (x: number, z: number) => ({ cell: cellAt(x, z), h: heightNearest(x, z) }),
    propsReady: props.ready as Promise<PropsStatus>,
    sight: {
      cameras: Object.keys(CAM_SETUP),
      setCamera: (name: string) => {
        if (name in CAM_SETUP) camName = name as CamName;
        return camName;
      },
      setPose: (x: number, z: number) => {
        walk = null;
        pose = { x, z };
      },
      startWalk: (seconds: number) => {
        pose = null;
        walk = { t0: performance.now(), seconds };
      },
      player: () => ({ x: sim.playerX, z: sim.playerZ }),
    },
  };
}

boot();
