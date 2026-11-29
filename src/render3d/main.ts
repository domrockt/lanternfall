/**
 * HD-2D-Renderer-Spike — Dev-Entry (M11-proto).
 *
 * Eigenständiger Entry NEBEN dem Phaser-Spiel (kein Umbau der Phaser-Szenen):
 * - Vite dev:  http://<host>:<port>/src/render3d/index.html
 * - Das echte Szenen-Schalten (?r=three) kommt in der Anbindungs-Karte NACH m11-split.
 *
 * Leitfaden §5.3/§10: WebGLRenderer (antialias:false, high-performance), Low-Res
 * 640×360, ganzzahlige Hochskalierung (nearest), nie darunter. Kamera FOV 25°,
 * ~50° Neigung, am Texelraster eingerastet (§5.3). Toon-Lambert 3 Stufen,
 * Mond (1024²-Schatten, nur Requisiten/Gelände), Laterne am Spieler, Nebel,
 * DoF 1 Pass, Bloom nur Emissive (abschaltbar).
 */
import * as THREE from "three";
import { createMockEnemies, advanceMockSim } from "./mockSim";
import { TerrainRing, terrainHeight } from "./terrain";
import { LightsRig } from "./lights";
import { PostPipeline } from "./post";
import { BillboardLayer } from "./billboards";
import { PropField } from "./props";

// Lane m11-render3d-res-query (FIX 2 aus m11-proto-device-r2): Stufen-Schaltung
// per Query-Param `?res=native|75|50` — dieselben Puffergrößen wie der
// Stufen-Test über `__lf3d.setResolution` (m11-proto-device-r2: Stufe A native
// 2560×1600, B 0,75 → 1920×1200, C 0,5 → 1280×800). Default ohne Param =
// native. Damit sind Messläufe ohne CDP-Hook reproduzierbar; der LF_3D_PX-
// Build-Transform in vite.config.ts entfällt (separate Karte K2).
const RES_STAGES = {
  native: { w: 2560, h: 1600 },
  "75": { w: 1920, h: 1200 },
  "50": { w: 1280, h: 800 },
} as const;
type ResStage = keyof typeof RES_STAGES;

function resolveResStage(): ResStage {
  const value = new URLSearchParams(location.search).get("res");
  if (value === null || value === "") return "native";
  if (value in RES_STAGES) return value as ResStage;
  console.warn(`?res=${value} unbekannt — erlaubt: native|75|50; verwende native`);
  return "native";
}

const RES_STAGE: ResStage = resolveResStage();
const LOW_RES_W = RES_STAGES[RES_STAGE].w;
const LOW_RES_H = RES_STAGES[RES_STAGE].h;
const FOV = 25; // Leitfaden §5.3: 22–28°
const TILT_DEG = 50; // ~50° über dem Boden
const CAM_DIST = 14;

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
  const camera = new THREE.PerspectiveCamera(FOV, LOW_RES_W / LOW_RES_H, 0.5, 120);

  const terrain = new TerrainRing();
  scene.add(terrain.group);
  const lights = new LightsRig(scene);
  const post = new PostPipeline(renderer, LOW_RES_W, LOW_RES_H);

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
  const props = new PropField();
  scene.add(props.group);
  const billboards = new BillboardLayer(sim, scene);

  // Kamera am Texelraster (§5.3): Welt-meter-pro-Low-Res-Texel am Zielpunkt.
  const texelWorld = (2 * CAM_DIST * Math.tan((FOV * Math.PI) / 360)) / LOW_RES_H;
  function snap(v: number): number {
    return Math.round(v / texelWorld) * texelWorld;
  }

  const camOffset = new THREE.Vector3(
    0,
    Math.sin((TILT_DEG * Math.PI) / 180) * CAM_DIST,
    -Math.cos((TILT_DEG * Math.PI) / 180) * CAM_DIST,
  );

  const status = document.getElementById("lf3d-status");

  // Debug/Probe-Schalter (Spike): ?post=0 überspringt die Post-Pipeline,
  // ?basic=1 ersetzt das Toon-Terrain-Material durch MeshBasicMaterial.
  const usePost = q.get("post") !== "0";
  const basic = q.get("basic") === "1";
  if (basic) terrain.setDebugBasic();

  // Budget-Beleg (K4): info über beide Pässe (Szene + Post) akkumulieren.
  renderer.info.autoReset = false;

  let last = performance.now();
  let jsMsAvg = 0;
  let jsMsMax = 0;
  function frame(now: number): void {
    const t0 = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    renderer.info.reset();

    // Spike: der Mock-Spieler wandert langsam, damit Kamera-Follow/Ring sichtbar sind.
    advanceMockSim(sim, dt);
    sim.playerX = Math.sin(sim.time * 0.12) * 6;
    sim.playerZ = Math.cos(sim.time * 0.12) * 6;

    terrain.update(sim.playerX, sim.playerZ);
    lights.update(sim.playerX, sim.playerZ, sim.time);
    billboards.update(sim, lights.lantern.position, sim.time);

    // Kamera: Zielpunkt auf Geländehöhe, Position am Texelraster eingerastet.
    const groundY = terrainHeight(sim.playerX, sim.playerZ);
    const tx = snap(sim.playerX);
    const tz = snap(sim.playerZ);
    camera.position.set(tx + camOffset.x, groundY + camOffset.y, tz + camOffset.z);
    camera.lookAt(tx, groundY + 0.6, tz);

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
        `render3d spike | sim ${sim.count} enemies | calls ${info.render.calls} tris ${info.render.triangles}`;
    }
    // JS-ms je Frame (Budget §10 ≤ 5 ms): CPU-Anteil des Frames (ohne GPU-Wait).
    const js = performance.now() - t0;
    jsMsAvg = jsMsAvg * 0.95 + js * 0.05;
    if (js > jsMsMax) jsMsMax = js;
    window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);

  /** Qualitätswechsel für verify-3d (K4): 640×360 „mittel“ / 960×540 „hoch“. */
  function setResolution(w: number, h: number): void {
    renderer.setSize(w, h, false);
    post.resize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lowRes.w = w;
    lowRes.h = h;
  }
  const lowRes: { w: number; h: number } = { w: LOW_RES_W, h: LOW_RES_H };

  // Beleg-Hook für scripts/verify-3d.mjs (K4).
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
  };
}

boot();
