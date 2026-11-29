/**
 * Hero-Billboards (Lane m11-render3d-hero-billboard, K2/K3/K4).
 *
 * Bindet den SPIELER (Kael/Mira, Sheets aus der Asset-Schmiede: 8 Richtungen ×
 * 8 Walk-Frames) als Einzel-Billboard an die echte Sim-Kette — Muster:
 * bosses.ts (isolierter Layer, eigenes ShaderMaterial, Kontakt-Ellipse) +
 * billboards.ts (Toon-3-Stufen + Laterne-Distanz im Shader, Alpha-Test, Füße
 * auf Geländehöhe).
 *
 * - Datei ist isoliert: sie ändert NICHTS an main.ts/billboards.ts/sprites.ts/
 *   simSource.ts. Rezepte werden nur KONSUMIERT (assets/recipes/{kael,mira}.json,
 *   ?raw wie in billboards.ts). Gerendert wird über das Probe-Skript
 *   scripts/m11-render3d-hero-probe.mjs (Entry bootHeroProbe, ?hero=kael|mira).
 * - Sheet-Quelle: `~/games/.evidence/m11-kael-figures/m11-kael-figures-retouch-
 *   albedo.png` (2240², Zelle 280²) und `~/games/.assetforge/done/20261129-
 *   050212-mira-cd18/mira_albedo.png` (2224², Zelle 278²) — Belege außerhalb
 *   des Repos; das Probe-Skript serviert sie per Route, hero.ts lädt sie per
 *   URL (loadHeroSheetFromUrl).
 * - Sheet-Layout (Kael-Probe-Muster, docs/lanes/m11-kael-figures.md K3):
 *   SPALTEN = 8 Walk-Frames, REIHEN = 8 Richtungen ab Blick zur Kamera in
 *   45°-Schritten (Reihe 0 = Front). Mapping auf den Sim-Octant siehe
 *   heroFacingRow.
 * - Rein logische Funktionen (Octant, Frame-Auswahl, UV, Bindung) sind von
 *   three entkoppelt und werden von tests/render3d-hero-bind.test.ts direkt
 *   benutzt (K3/K4).
 */
import * as THREE from "three";
import { WorldField, heightNearest } from "./worldfield";
import { makeShadowTexture } from "./sprites";
import { LightsRig } from "./lights";
import { createSimBindSource } from "./simSource";
import { BillboardLayer } from "./billboards";

// ---------------------------------------------------------------------------
// Rein logischer Kern (three-frei, Test K3/K4)
// ---------------------------------------------------------------------------

export type HeroId = "kael" | "mira";
export const HERO_IDS = ["kael", "mira"] as const;

/** Sheet-Konstanten (beide Rezepte: dirs 8, frames 8, move walk). */
export const HERO_SHEET_DIRS = 8;
export const HERO_SHEET_FRAMES = 8;

/** Welt-Höhe der Billboard-Plane (Meter). Chibi-Proportion, ~Kopfgröße der
 *  Gegner-Skala (Mock-Typen 0.75–1.7 m); Probe-Sicht ist der Abnahmepunkt. */
export const HERO_WORLD_HEIGHT_M: Record<HeroId, number> = { kael: 1.4, mira: 1.35 };

/** Walk-Zyklus: 8 Frames/s (Sheet = 1 s pro Zyklus, wie Mock frame=time*6≈). */
export const HERO_WALK_FPS = 8;

/** Bewegungs-Schwelle (Einheiten des Input-Vektors; Bind-Bot: Betrag 0.6). */
export const HERO_MOVE_EPS = 0.05;

/**
 * Sim-Octant aus einem Richtungsvektor — SPIEGEL des Modul-privaten
 * `facingOctant` in simSource.ts (0 = +z = zur Kamera, 45°-Schritte gegen den
 * Uhrzeigersinn um +y). Bitgleiche Referenz für Test K4.
 */
export function heroFacingOctantOf(dx: number, dz: number): number {
  if (dx === 0 && dz === 0) return 0;
  const a = Math.atan2(dx, dz);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

/**
 * Sim-Octant → Sheet-Reihe. Reihe 0 = Front (Blick zur Kamera = +z) — der
 * Octant 0 ist per Definition ebenfalls +z. Die Drehrichtung der Sheet-Reihen
 * (45°-Schritte) ist die der Schmiede-Render-Pipeline (azimut-positiv); Abnahme
 * über Probe-Sicht (K5). Konstanter, dokumentierter Mapping-Punkt: weicht die
 * Drehrichtung, ist NUR diese Zeile zu flippen (`(8 - octant) % 8`).
 */
export function heroFacingRow(octant: number): number {
  return ((octant % HERO_SHEET_DIRS) + HERO_SHEET_DIRS) % HERO_SHEET_DIRS;
}

/** Bewegt sich der Spieler? (Betrag des Richtungsvektors gegen EPS) */
export function heroIsMoving(dirX: number, dirZ: number): boolean {
  return Math.hypot(dirX, dirZ) > HERO_MOVE_EPS;
}

/**
 * Frame-Auswahl: Idle = Frame 0 (stehend), Walk = 8er-Zyklus nach
 * animationszeit (animTime ist tick-gebunden — gleicher Tick ⇒ gleicher Frame,
 * Determinismus K4). `moving` kommt aus heroIsMoving.
 */
export function heroWalkFrame(animTime: number, moving: boolean): number {
  if (!moving) return 0;
  return Math.floor(animTime * HERO_WALK_FPS) % HERO_SHEET_FRAMES;
}

/** Rezept-Subset (assets/recipes/<id>.json, nur gelesen). */
export interface HeroRecipe {
  name: string;
  move: string;
  px: number;
  dirs: number;
  frames: number;
}

/** Einfaches RGBA-Bild (Muster bosses.ts `Img`). */
export interface HeroSheetImg {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export interface HeroSheet {
  id: HeroId;
  img: HeroSheetImg;
  /** Spalten = Frames, Reihen = Richtungen (Sheet-Layout der Schmiede). */
  cols: number;
  rows: number;
  cellPx: number;
}

/**
 * Sheet + Rezept → HeroSheet. `cols/rows` kommen AUS DEM REZEPT (frames/dirs),
 * die Zellgröße aus dem tatsächlichen Sheet (bekannter Schmiede-px-Drift:
 * angefragt px 512, geliefert 280/278 — sheet-intern konsistent, K1-Doku).
 * Wirft bei Layout-Abweichung (Rezept vs Sheet) — kein stiller Fallback.
 */
export function heroSheetFromRecipe(id: HeroId, recipe: HeroRecipe, img: HeroSheetImg): HeroSheet {
  if (recipe.move !== "walk") throw new Error(`hero ${id}: Rezept-move ≠ walk (${recipe.move})`);
  if (recipe.dirs !== HERO_SHEET_DIRS || recipe.frames !== HERO_SHEET_FRAMES) {
    throw new Error(`hero ${id}: Rezept ${recipe.dirs}×${recipe.frames} ≠ Sheet-Vertrag 8×8`);
  }
  const cols = recipe.frames;
  const rows = recipe.dirs;
  const cellPx = Math.floor(img.w / cols);
  if (cellPx * cols !== img.w || cellPx * rows !== img.h) {
    throw new Error(`hero ${id}: Sheet ${img.w}×${img.h} passt nicht zu ${cols}×${rows} Zellen`);
  }
  return { id, img, cols, rows, cellPx };
}

/** Bind-Zustand des Helden (rein, aus der Render-Sicht der Sim abgeleitet). */
export interface HeroBindState {
  /** Position in Metern (view.playerX/playerZ). */
  x: number;
  z: number;
  /** Sheet-Reihe (Richtung) aus dem Sim-Octant. */
  row: number;
  /** Walk/Idle-Frame (Spalte). */
  frame: number;
  moving: boolean;
}

/**
 * K3 — Bindung: Hero-Zustand NUR aus der Render-Sicht (SimView-Form von
 * mockSim.ts, exakt die Felder, die SimBindSource.view exponiert) abgeleitet.
 * Rein/testbar; Position ist eine 1:1-Weitergabe (keine Arithmetik ⇒ bitgleich
 * zur Quelle), Facing/Frame über die Octant-/Frame-Funktionen oben.
 */
export function bindHeroFromView(
  view: {
    playerX: number;
    playerZ: number;
    playerDirX: number;
    playerDirZ: number;
    time: number;
  },
  out?: HeroBindState,
): HeroBindState {
  const moving = heroIsMoving(view.playerDirX, view.playerDirZ);
  const state = out ?? { x: 0, z: 0, row: 0, frame: 0, moving: false };
  state.x = view.playerX;
  state.z = view.playerZ;
  state.moving = moving;
  state.row = heroFacingRow(heroFacingOctantOf(view.playerDirX, view.playerDirZ));
  state.frame = heroWalkFrame(view.time, moving);
  return state;
}

/**
 * Rein: UV einer Sheet-Zelle — SPIEGEL des Fragment-Shaders unten (Muster
 * sprites.ts billboardCellUv; beide müssen synchron gehalten werden).
 * Spalten (u) = Frame, Reihen (v) = Richtung; flipY=false ⇒ v kippen.
 */
export function heroCellUv(
  frame: number,
  row: number,
  cols: number,
  rows: number,
  uv: { x: number; y: number },
): { u: number; v: number } {
  return {
    u: (frame + uv.x) / cols,
    v: (row + 1 - uv.y) / rows,
  };
}

// Rezept-Rohimporte (Vite ?raw, Muster billboards.ts — resolveJsonModule ist
// nicht an, die Rezepte liegen bewusst außerhalb src/).
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import kaelRaw from "../../assets/recipes/kael.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import miraRaw from "../../assets/recipes/mira.json?raw";

/** Beide Helden-Rezepte geprüft (K2-Auftrag): Layout-Vertrag 8×8, move walk. */
export const HERO_RECIPES: Record<HeroId, HeroRecipe> = {
  kael: JSON.parse(kaelRaw) as HeroRecipe,
  mira: JSON.parse(miraRaw) as HeroRecipe,
};

// ---------------------------------------------------------------------------
// three.js: Textur, Billboard-Layer (Muster bosses.ts/billboards.ts)
// ---------------------------------------------------------------------------

const HERO_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const HERO_FRAG = /* glsl */ `
uniform sampler2D uSheet;
uniform float uCols; // Spalten = Frames
uniform float uRows; // Reihen = Richtungen
uniform float uFrame;
uniform float uRow;
uniform vec3 uLantern;
varying vec2 vUv;
varying vec3 vWorld;

void main() {
  // flipY=false → Sheet-Zeile 0 = v=0; Plane-v=0 ist UNTEN → v kippen
  // (SPIEGEL von heroCellUv — beide synchron halten).
  vec2 uv = vec2((uFrame + vUv.x) / uCols, (uRow + 1.0 - vUv.y) / uRows);
  vec4 c = texture2D(uSheet, uv);
  if (c.a < 0.5) discard; // Alpha-Test statt Blending (§6.3)

  // Toon-Licht 3 Stufen: Mond-Basis + Laterne nach Distanz (wie billboards.ts,
  // Fake-Normale Front; Palettenfarben → linear mit EINER pow(2.2)-Stufe —
  // kein SRGBColorSpace auf der Textur, sonst doppelte Konversion → Schwarz).
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  float light = 0.55 + lantern;
  light = floor(light * 3.0 + 0.5) / 3.0;
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));
  gl_FragColor = vec4(pow(c.rgb, vec3(2.2)) * light * tint, 1.0);
}
`;

function heroTexture(img: HeroSheetImg): THREE.DataTexture {
  const data = new Uint8Array(img.data.buffer.slice(0));
  const tex = new THREE.DataTexture(data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false; // Sheet-Zeile 0 (Richtung Front) = v=0 (heroCellUv-Vertrag)
  tex.magFilter = THREE.NearestFilter; // Vergrößerung pixelig (§6.1)
  tex.minFilter = THREE.LinearMipmapLinearFilter; // Verkleinerung linear (Dom 21:45Z)
  tex.generateMipmaps = true; // WebGL2 erlaubt NPOT-Mipmaps (Sheet 2240²/2224²)
  tex.colorSpace = THREE.NoColorSpace; // EINE pow(2.2)-Konversion im Shader
  tex.needsUpdate = true;
  return tex;
}

/**
 * Ein Hero-Billboard: Plane (Ursprung an den Füßen, §6.3) + weiche Kontakt-
 * Ellipse. Boden-Verankerung über heightNearest (kein Schweben, K3).
 */
export class HeroBillboard {
  readonly id: HeroId;
  readonly sheet: HeroSheet;
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  readonly shadow: THREE.Mesh;
  readonly heightM: number;

  constructor(sheet: HeroSheet, scene: THREE.Scene, heightM = HERO_WORLD_HEIGHT_M[sheet.id]) {
    this.id = sheet.id;
    this.sheet = sheet;
    this.heightM = heightM;

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0); // Ursprung an den Füßen
    this.mat = new THREE.ShaderMaterial({
      vertexShader: HERO_VERT,
      fragmentShader: HERO_FRAG,
      uniforms: {
        uSheet: { value: heroTexture(sheet.img) },
        uCols: { value: sheet.cols },
        uRows: { value: sheet.rows },
        uFrame: { value: 0 },
        uRow: { value: 0 },
        uLantern: { value: new THREE.Vector3() },
      },
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 3; // vor Gegnern (2) zeichnen — Held bleibt lesbar
    scene.add(this.mesh);

    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false }),
    );
    this.shadow.renderOrder = 1;
    scene.add(this.shadow);
  }

  /** K3: Bind-Zustand anwenden — Position tick-genau, Boden-Verankerung. */
  applyBind(state: HeroBindState, lantern: THREE.Vector3): void {
    this.setPose(state.x, state.z, state.row, state.frame, lantern);
  }

  /** Platziert den Helden an (x, z) mit Sheet-Reihe `row` und Frame `frame`. */
  setPose(x: number, z: number, row: number, frame: number, lantern: THREE.Vector3): void {
    const gy = heightNearest(x, z);
    this.mesh.position.set(x, gy, z);
    this.mesh.scale.set(this.heightM, this.heightM, this.heightM);
    this.mesh.rotation.y = 0; // Billboard-Front zur Kamera (Kamera rotiert nie)
    const u = this.mat.uniforms;
    u.uFrame.value = frame % this.sheet.cols;
    u.uRow.value = row % this.sheet.rows;
    (u.uLantern.value as THREE.Vector3).copy(lantern);
    // Kontakt-Ellipse: breiter als hoch, knapp über dem Boden (billboards-Muster)
    this.shadow.position.set(x, gy + 0.03, z);
    this.shadow.scale.set(this.heightM * 1.1, 1, this.heightM * 0.55);
  }
}

/**
 * Lädt ein Hero-Sheet per URL (PNG, RGBA) — Browser-Pfad für Probe/Verkabelung.
 * Dekodierung über Image+Canvas (Browser-Codec), Pixel nie resampelt (nur
 * gelesen). Wirft bei fehlendem Sheet (kein stiller Fallback auf ein anderes
 * Rezept).
 */
export async function loadHeroSheetFromUrl(id: HeroId, url: string): Promise<HeroSheet> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`hero ${id}: Sheet-URL ${url} → HTTP ${res.status}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  const cv = document.createElement("canvas");
  cv.width = bmp.width;
  cv.height = bmp.height;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, cv.width, cv.height);
  bmp.close();
  return heroSheetFromRecipe(id, HERO_RECIPES[id], {
    w: img.width,
    h: img.height,
    data: img.data,
  });
}

// ---------------------------------------------------------------------------
// Probe-Entry (nur für scripts/m11-render3d-hero-probe.mjs, kein main.ts-Edit)
// ---------------------------------------------------------------------------

export interface HeroProbeHook {
  rendererString: string;
  info: THREE.WebGLRenderer["info"];
  heroReady: Promise<{ loaded: HeroId[]; failed: string[] }>;
  setHero: (id: HeroId) => void;
  /** Aktueller Bind-Zustand des aktiven Helden (Probe-Abgleich). */
  heroState: () => HeroBindState & { tick: number };
  simTick: () => number;
  simPlayer: () => { x: number; z: number; dirX: number; dirZ: number; time: number };
}

export function bootHeroProbe(): void {
  const q = new URLSearchParams(location.search);
  const wanted = (q.get("hero") ?? "kael,mira").split(",") as string[];

  const canvas = document.createElement("canvas");
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1, 0.5, 300);

  function resize(): void {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);

  const lights = new LightsRig(scene);
  const world = new WorldField(null);
  scene.add(world.group);

  // Echte Sim-Kette (SimBindSource, fester Seed) + Gegner-Horde als Kontext.
  const sim = createSimBindSource();
  const billboards = new BillboardLayer(sim.view, scene);

  const heroes = new Map<HeroId, HeroBillboard>();
  let active: HeroId | null = null;
  const heroReady = (async (): Promise<{ loaded: HeroId[]; failed: string[] }> => {
    const loaded: HeroId[] = [];
    const failed: string[] = [];
    for (const id of HERO_IDS) {
      if (!wanted.includes(id)) continue;
      try {
        const sheet = await loadHeroSheetFromUrl(id, `/hero-sheets/${id}.png`);
        heroes.set(id, new HeroBillboard(sheet, scene));
        loaded.push(id);
      } catch (e) {
        failed.push(`${id}: ${(e as Error).message}`);
      }
    }
    active = loaded[0] ?? null;
    return { loaded, failed };
  })();

  const bind: HeroBindState = { x: 0, z: 0, row: 0, frame: 0, moving: false };
  let last = performance.now();

  function tick(now: number): void {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    sim.advance(dt);
    const t = now / 1000;
    lights.update(sim.view.playerX, sim.view.playerZ, t);

    const view = sim.view;
    billboards.update(view, lights.lantern.position, view.time);

    if (active) {
      bindHeroFromView(view, bind);
      heroes.get(active)!.applyBind(bind, lights.lantern.position);
      // Kamera wie main.ts "game" (dist 14, tilt 50°, lift 0.6) am Spieler.
      const gy = heightNearest(view.playerX, view.playerZ);
      const tilt = (50 * Math.PI) / 180;
      camera.position.set(
        view.playerX,
        gy + Math.sin(tilt) * 14,
        view.playerZ - Math.cos(tilt) * 14,
      );
      camera.lookAt(view.playerX, gy + 0.6, view.playerZ);
    }
    renderer.render(scene, camera);
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);
  resize();

  const hook: HeroProbeHook = {
    rendererString: renderer.getContext().getParameter(renderer.getContext().RENDERER) as string,
    info: renderer.info,
    heroReady,
    setHero: (id) => {
      if (heroes.has(id)) active = id;
    },
    heroState: () => ({
      ...(active ? bind : { x: NaN, z: NaN, row: -1, frame: -1, moving: false }),
      tick: sim.tickNow(),
    }),
    simTick: () => sim.tickNow(),
    simPlayer: () => ({
      x: sim.view.playerX,
      z: sim.view.playerZ,
      dirX: sim.view.playerDirX,
      dirZ: sim.view.playerDirZ,
      time: sim.view.time,
    }),
  };
  (window as unknown as Record<string, unknown>).__lf3dHero = hook;
}
