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
 * - Sheet-Quelle: `(interner Beleg)
 *   albedo.png` (2240², Zelle 280²) und `~/.assetforge/done/20261129-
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
import { PostPipeline } from "./post";
import { createSimBindSource } from "./simSource";
import { BillboardLayer, FIGURE_SHEET_SOURCES } from "./billboards";
// Restpunkt-1-Patch (Lane m11-render3d-hero-salmon-bind, K2): nur KONSUMIERT —
// an billboards.ts wird nichts geändert (fremd geclaimed).
import { patchMiraBootSalmon } from "./billboards";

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
 * `facingOctant` in simSource.ts (0 = +z als BLICKRICHTUNG des Spielers;
 * die Spiel-Kamera steht bei -z, Oktant 0 zeigt also von ihr WEG — Muster:
 * main.ts "game". Bitgleiche Referenz für Test K4.)
 */
export function heroFacingOctantOf(dx: number, dz: number): number {
  if (dx === 0 && dz === 0) return 0;
  const a = Math.atan2(dx, dz);
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}

/**
 * Sim-Octant → Sheet-Reihe. Die Spiel-Kamera schaut von -z auf den Spieler
 * (main.ts "game"): Octant 0 (+z) = vom Betrachter WEG → Rücken sehen = Sheet-
 * Reihe 4 (Figur schaut in der Schmiede-Renderkamera von Reihe 4 weg); Octant
 * 4 (-z, auf die Kamera zu) → Gesicht = Reihe 0. Daher +4 (180°) auf dem
 * Octanten, mod 8. Verifiziert per Probe-Sicht (K5): Bot läuft +z ⇒ Rücken.
 */
export function heroFacingRow(octant: number): number {
  return (((octant + 4) % HERO_SHEET_DIRS) + HERO_SHEET_DIRS) % HERO_SHEET_DIRS;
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
  /** Boden-Polster je Reihe in Sheet-Pixeln (Kontakt-Frame, heroFeetPadPx). */
  feetPadPx: number[];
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
  return { id, img, cols, rows, cellPx, feetPadPx: heroFeetPadPx(img, cols, rows) };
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
 * Rein: Boden-Polster je Sheet-Reihe (Richtung) — leere Pixel unter dem
 * tiefsten Fuß-Pixel des KONTAKT-Frames (Minimum über die 8 Frames der Reihe,
 * Alpha > 127). Messbasis für die Boden-Verankerung (Kriterium K5: effektives
 * Fuß-Offset nach Korrektur ≤ 2 px): der Plane-Unterrand wird je Richtung um
 * pad[row]/cellPx · heightM gesenkt (setPose), damit der Kontakt-Frame auf dem
 * Boden steht und die Walk-Luft-Frames darüber bleiben.
 */
export function heroFeetPadPx(img: HeroSheetImg, cols: number, rows: number): number[] {
  const cellW = img.w / cols;
  const cellH = img.h / rows;
  const out: number[] = [];
  for (let r = 0; r < rows; r++) {
    let minPad = Infinity;
    for (let c = 0; c < cols; c++) {
      let bottom = -1;
      for (let y = Math.floor(r * cellH); y < Math.floor((r + 1) * cellH); y++) {
        for (let x = Math.floor(c * cellW); x < Math.floor((c + 1) * cellW); x++) {
          if (img.data[(y * img.w + x) * 4 + 3] > 127 && y > bottom) bottom = y;
        }
      }
      const pad = Math.floor((r + 1) * cellH) - 1 - bottom;
      if (pad < minPad) minPad = pad;
    }
    // Leere Reihe (gar kein Fuß): auf Zellhöhe klemmen (kein Voll-Sinken).
    const clamped = Math.min(Number.isFinite(minPad) ? minPad : cellH - 1, cellH - 1);
    out.push(Math.max(0, clamped));
  }
  return out;
}

/**
 * Rein: UV einer Sheet-Zelle — SPIEGEL des Fragment-Shaders unten (Muster
 * sprites.ts billboardCellUv; beide müssen synchron gehalten werden).
 * Spalten (u) = Frame (u gespiegelt: Geometry um π gedreht, Kamera von -z),
 * Reihen (v) = Richtung; flipY=false ⇒ v kippen.
 */
export function heroCellUv(
  frame: number,
  row: number,
  cols: number,
  rows: number,
  uv: { x: number; y: number },
): { u: number; v: number } {
  return {
    u: (frame + 1 - uv.x) / cols,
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
uniform float uHit;   // v3-Figur: Trefferblitz 0..1
uniform float uDeath; // v3-Figur: Tod 0..1
varying vec2 vUv;
varying vec3 vWorld;

void main() {
  // flipY=false → Sheet-Zeile 0 = v=0; Plane-v=0 ist UNTEN → v kippen. Die
  // Geometry ist um π gedreht (Kamera von -z) → u spiegeln, sonst erscheint
  // das Sheet seitenverkehrt (SPIEGEL von heroCellUv — synchron halten).
  vec2 uv = vec2((uFrame + 1.0 - vUv.x) / uCols, (uRow + 1.0 - vUv.y) / uRows);
  vec4 c = texture2D(uSheet, uv);
  // Weiche Deckung ueber fwidth (alphaToCoverage) statt harter Stanzung.
  float heroCov = smoothstep(0.5, 0.5 + max(fwidth(c.a), 1e-4), c.a);
  if (heroCov <= 0.0) discard;

  // Toon-Licht 3 Stufen: Mond-Basis + Laterne nach Distanz (wie billboards.ts,
  // Fake-Normale Front; Palettenfarben → linear mit EINER pow(2.2)-Stufe —
  // kein SRGBColorSpace auf der Textur, sonst doppelte Konversion → Schwarz).
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  // v3 M1: dunkle Kapuzenfigur statt weissem Koerper — kuehles Mondlicht,
  // warme Laterne nur dezent; die Laterne selbst sitzt als Glow in der Hand.
  float light = 0.15 + lantern * 0.26;
  light = floor(light * 3.0 + 0.5) / 3.0;
  vec3 tint = mix(vec3(0.70, 0.86, 1.18), vec3(0.96, 0.94, 0.90), clamp(lantern * 0.8, 0.0, 1.0));
  // warme Laternen-Lichtung an der Handseite (unten links)
  float lampGlow = smoothstep(0.42, 0.02, length(vUv - vec2(0.34, 0.36)));
  vec3 col = pow(c.rgb, vec3(2.2)) * light * tint + c.rgb * vec3(0.75, 0.42, 0.16) * lampGlow;
  // v3-Figur: Trefferblitz + Todes-Ausblendung.
  col = mix(col, vec3(1.0, 0.82, 0.55), clamp(uHit * 0.55, 0.0, 0.55));
  col *= mix(1.0, 0.22, clamp(uDeath, 0.0, 1.0));
  gl_FragColor = vec4(col, heroCov);
}
`;

function heroTexture(img: HeroSheetImg): THREE.DataTexture {
  const data = new Uint8Array(img.data.buffer.slice(0));
  const tex = new THREE.DataTexture(data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false; // Sheet-Zeile 0 (Richtung Front) = v=0 (heroCellUv-Vertrag)
  tex.magFilter = THREE.NearestFilter; // Vergrößerung pixelig (§6.1)
  tex.minFilter = THREE.LinearMipmapLinearFilter; // Verkleinerung linear (Vorgabe 21:45Z)
  tex.generateMipmaps = true; // WebGL2 erlaubt NPOT-Mipmaps (Sheet 2240²/2224²)
  tex.colorSpace = THREE.NoColorSpace; // EINE pow(2.2)-Konversion im Shader
  tex.needsUpdate = true;
  return tex;
}

/**
 * Ein Hero-Billboard: Plane (Ursprung an den Füßen, §6.3) + weiche Kontakt-
 * Ellipse. Boden-Verankerung über heightNearest (kein Schweben, K3).
 */
/**
 * Muss 2 (Lane m11-render3d-scene-nacht-ton, Folgeabnahme FAIL R2 „Held nicht
 * lesbar / Lichtpool verdeckt"): Render-Order des Helden ÜBER dem Licht-Decal.
 * Der Glow-Decal (lanternGlow, additive, renderOrder 3) liegt in der
 * transparenten Pass — ein opakes Held-Mesh würde IMMER VOR der transparenten
 * Pass gezeichnet und der additive Glow läge über der Silhouette. Daher zeichnet
 * der Held in der transparenten Pass mit renderOrder 5 (über Glow 3 und Körper
 * 4): alpha-blend mit c.a < 0.5 discard und Alpha-Ausgabe 1.0 ist ein No-Op
 * gegen Opaque (§6.3 Alpha-Test-Semantik bleibt — keine weichen Kanten),
 * depthWrite bleibt an → Verdeckung durch die Welt unangetastet. (Test-Pin.)
 */
export const HERO_RENDER_ORDER = 5;

export class HeroBillboard {
  readonly id: HeroId;
  readonly sheet: HeroSheet;
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  readonly shadow: THREE.Mesh;
  readonly heightM: number;
  /** v3-Figur: Treffer-/Todes-Timer (Sekunden, von HeroLayer abklingend). */
  hitTimer = 0;
  deathTimer = 0;

  constructor(sheet: HeroSheet, scene: THREE.Scene, heightM = HERO_WORLD_HEIGHT_M[sheet.id]) {
    this.id = sheet.id;
    this.sheet = sheet;
    this.heightM = heightM;

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0); // Ursprung an den Füßen
    // Spiel-Kamera schaut von -z auf den Spieler (main.ts "game") — die Plane-
    // Front (+z) zeigt ihr den Rücken (Back-Face-Culling, Muster billboards.ts
    // yRot=π). Rotation ins Geometry backen + u im Shader spiegeln (sonst
    // seitenverkehrtes Sheet).
    geo.rotateY(Math.PI);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: HERO_VERT,
      fragmentShader: HERO_FRAG,
      transparent: true, // Muss 2: transparente Pass → Held über dem Glow-Decal (s. HERO_RENDER_ORDER)
      blending: THREE.NoBlending,
      alphaToCoverage: true,
      uniforms: {
        uSheet: { value: heroTexture(sheet.img) },
        uCols: { value: sheet.cols },
        uRows: { value: sheet.rows },
        uFrame: { value: 0 },
        uRow: { value: 0 },
        uLantern: { value: new THREE.Vector3() },
        uHit: { value: 0 },
        uDeath: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = HERO_RENDER_ORDER; // Muss 2: über Glow-Decal (3) + Körper (4)
    // Lane m11-render3d-hero-layer-namen (K1): Top-Level-Szenen-Kinder tragen
    // Namen, damit die Layer-A/B-Attribution (scripts/m11-main-attribution-
    // probe.mjs, Fix-Empfehlung 3) jedes Kind NAMENTLICH adressieren kann —
    // nur Naming, kein Verhaltens-/Render-Change.
    this.mesh.name = "hero";
    scene.add(this.mesh);

    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({
        map: makeShadowTexture(),
        transparent: true,
        depthWrite: false,
        // art-director K5: Blob ~1 Stufe heller (dunkles Grau statt Schwarz),
        // damit die Verankerung über dem Schwarz der Gegner-Horde lesbar bleibt.
        color: 0x9aa0a8,
      }),
    );
    this.shadow.renderOrder = 1;
    // Lane m11-render3d-hero-layer-namen (K1): s. mesh.name oben.
    this.shadow.name = "hero-shadow";
    scene.add(this.shadow);
  }

  /** K3: Bind-Zustand anwenden — Position tick-genau, Boden-Verankerung. */
  applyBind(state: HeroBindState, lantern: THREE.Vector3): void {
    this.setPose(state.x, state.z, state.row, state.frame, lantern);
  }

  /** Platziert den Helden an (x, z) mit Sheet-Reihe `row` und Frame `frame`.
   *  Boden-Verankerung: Plane-Unterrand um das gemessene Kontakt-Polster der
   *  Richtung senken (feetPadPx[row]/cellPx · heightM), damit die Füße des
   *  Kontakt-Frames auf heightNearest stehen (Kriterium ≤ 2 px Rest-Offset). */
  setPose(x: number, z: number, row: number, frame: number, lantern: THREE.Vector3): void {
    const gy = heightNearest(x, z);
    const pad = this.sheet.feetPadPx[row % this.sheet.rows];
    const sink = (pad / this.sheet.cellPx) * this.heightM;
    const hit = Math.min(1, Math.max(0, this.hitTimer / 0.16));
    const death = Math.min(1, Math.max(0, this.deathTimer / 0.45));
    this.mesh.position.set(x, gy - sink, z);
    this.mesh.scale.set(
      this.heightM * (1 + 0.35 * death),
      this.heightM * (1 - 0.82 * death) * (1 - 0.10 * hit),
      this.heightM,
    );
    this.mesh.rotation.set(0, 0, 0.25 * death);
    const u = this.mat.uniforms;
    u.uFrame.value = frame % this.sheet.cols;
    u.uRow.value = row % this.sheet.rows;
    u.uHit.value = hit;
    u.uDeath.value = death;
    (u.uLantern.value as THREE.Vector3).copy(lantern);
    // Kontakt-Ellipse: breiter als hoch, knapp über dem Boden (billboards-Muster)
    this.shadow.position.set(x, gy + 0.03, z);
    this.shadow.scale.set(this.heightM * 1.1, 1, this.heightM * 0.55);
  }
}

/**
 * Quellen-Patches je Held (Restpunkt-1 der Retouch-Lane, docs/lanes/
 * m11-render3d-hero-figures-bind.md „Offene Punkte" 1): der Stiefel-Patch
 * (patchMiraBootSalmon, 187 Salmon-px) ist Teil des BINDENS — er wird im
 * Lade-Pfad angewendet, NICHT in der Datei (das md5-verifizierte Deliverable
 * public/v2/figures/mira/mira_albedo.png bleibt byte-identisch, Pin im Test).
 * Nur Quellen MIT Eintrag werden gepatcht; kael hat keinen (kein /v2-Sheet).
 */
const HERO_SOURCE_PATCHES: Readonly<Record<HeroId, ((img: HeroSheetImg) => number) | null>> = {
  mira: (img) => patchMiraBootSalmon(img),
  kael: null,
};

/**
 * Rein/testbar: wendet den Quellen-Patch des Helden IN PLACE an — aber NUR,
 * wenn `url` die gebundene SSOT-Quelle ist (FIGURE_SHEET_SOURCES[id].albedoUrl,
 * Suffix-Vergleich → auch absolute URLs derselben Datei). Beliebige andere
 * URLs (Probe-Routen, Tests mit Synthetik) bleiben byte-identisch. Rückgabe:
 * Anzahl geänderter Pixel (0 = kein Patch angewendet).
 */
export function applyHeroSourcePatch(id: HeroId, url: string, img: HeroSheetImg): number {
  const patch = HERO_SOURCE_PATCHES[id];
  const ssotUrl = FIGURE_SHEET_SOURCES[id]?.albedoUrl;
  if (!patch || !ssotUrl || !url.endsWith(ssotUrl)) return 0;
  return patch(img);
}

/**
 * Lädt ein Hero-Sheet per URL (PNG, RGBA) — Browser-Pfad für Probe/Verkabelung.
 * Dekodierung über Image+Canvas (Browser-Codec), Pixel nie resampelt (nur
 * gelesen). Quellen-Patches (HERO_SOURCE_PATCHES) werden hier angewendet —
 * der Lade-Pfad liefert damit für MIRA die gepatchte Stiefelspitze. Wirft bei
 * fehlendem Sheet (kein stiller Fallback auf ein anderes Rezept).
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
  const patchedPx = applyHeroSourcePatch(id, url, { w: img.width, h: img.height, data: img.data });
  if (patchedPx > 0) console.info(`hero ${id}: Quellen-Patch angewendet (${patchedPx} px) — ${url}`);
  return heroSheetFromRecipe(id, HERO_RECIPES[id], {
    w: img.width,
    h: img.height,
    data: img.data,
  });
}

// ---------------------------------------------------------------------------
// Game-Entry-Anschluss (Lane m11-render3d-hero-gameentry-bind, K1)
// ---------------------------------------------------------------------------

/** Sicht-Subset der Sim — exakt die Felder, die bindHeroFromView liest
 *  (SimSource.view in mockSim.ts bzw. SimBindSource.view in simSource.ts). */
export interface HeroLayerSimView {
  playerX: number;
  playerZ: number;
  playerDirX: number;
  playerDirZ: number;
  time: number;
}

/** Ergebnis des Lade-Pfads (Probe-/Verify-Beleg, Muster propsPreloadState). */
export interface HeroLayerReady {
  loaded: HeroId[];
  failed: string[];
}

/**
 * Game-Entry-taugliche Hero-Quelle: lädt die gebundenen Sheets über den
 * SSOT-Lade-Pfad (FIGURE_SHEET_SOURCES → loadHeroSheetFromUrl, inklusive der
 * Quellen-Patches HERO_SOURCE_PATCHES — der Mira-Stiefel-Patch ist Teil des
 * Bindens, nicht der Datei) und bindet den AKTIVEN Helden je Frame aus der
 * Sim-Sicht (bindHeroFromView: Pose/Facing/Frame).
 *
 * - Konsumiert nur bestehende APIs dieser Datei; mockSim/simSource.ts bleiben
 *   außerhalb (Disponent-Claim, kein Doppelbooking).
 * - Ohne geladenen Held ist ALLES ein No-Op (update/id/heightM — defekte
 *   Sheets dürfen den Spiel-Entry nicht crashen, Muster Boss-Layer in main.ts).
 * - 0 Allokation im Frame-Pfad: HeroBindState-Scratch wird wiederverwendet.
 * - Der Billboard ist erst ab der ERSTEN Bindung sichtbar (kein Origin-Ghost
 *   zwischen Mesh-Konstruktion und erstem update).
 */
export class HeroLayer {
  private readonly heroesById = new Map<HeroId, HeroBillboard>();
  private activeId: HeroId | null = null;
  private readonly bind: HeroBindState = { x: 0, z: 0, row: 0, frame: 0, moving: false };
  private lastTime = -1;
  readonly ready: Promise<HeroLayerReady>;

  constructor(scene: THREE.Scene, ids: readonly HeroId[] = HERO_IDS, skipLoad = false) {
    this.ready = (async (): Promise<HeroLayerReady> => {
      const loaded: HeroId[] = [];
      const failed: string[] = [];
      if (skipLoad) return { loaded, failed };
      for (const id of ids) {
        try {
          const sheet = await loadHeroSheetFromUrl(id, FIGURE_SHEET_SOURCES[id].albedoUrl);
          this.attach(id, new HeroBillboard(sheet, scene));
          loaded.push(id);
        } catch (e) {
          failed.push(`${id}: ${(e as Error).message}`);
        }
      }
      return { loaded, failed };
    })();
    // Defensiv: ready darf nie als unhandled rejection enden (Muster
    // propsPreloadJob in main.ts); Fehler stehen in ready.failed.
    void this.ready.catch(() => { /* unvermeidlicher Doppel-Sicherheitsnetz */ });
  }

  /** Aktiver Held (null, bis der erste Sheet geladen ist). */
  get active(): HeroBillboard | null {
    return this.activeId === null ? null : this.heroesById.get(this.activeId) ?? null;
  }

  /**
   * Lane m11-render3d-hero-layer-namen (K2): öffentlicher Lese-Zugriff für
   * Verbraucher (Layer-A/B-Attribution, scripts/m11-main-attribution-probe.mjs
   * Fix-Empfehlung 3) — alle registrierten Billboards je HeroId, NUR lesend;
   * die private Map bleibt intern schreibbar. attach()/setHero() bleiben die
   * einzigen schreibenden Pfade.
   */
  get heroes(): ReadonlyMap<HeroId, HeroBillboard> {
    return this.heroesById;
  }

  /** ID des aktiven Helden (Probe-Abgleich Kael/Mira). */
  get id(): HeroId | null {
    return this.activeId;
  }

  /** Welt-Höhe des aktiven Helden (null ohne Held). */
  get heightM(): number | null {
    return this.active?.heightM ?? null;
  }

  /** Aktiven Held wechseln (Probe-API). Unbekannt/ungenaden → false, kein
   *  Zustandswechsel (kein stiller Fallback auf ein anderes Rezept). Der
   *  BISHERIGE Billboard wird versteckt — Reviewer-Befund (Lane-Doku):
   *  sonst blieb der alte Held als Ghost an seiner letzten Position stehen. */
  setHero(id: HeroId): boolean {
    if (!this.heroesById.has(id)) return false;
    if (this.activeId !== id) {
      const prev = this.active;
      if (prev) {
        prev.mesh.visible = false;
        prev.shadow.visible = false;
      }
      this.activeId = id;
    }
    return true;
  }

  /** Test-/Injektions-Hook: registriert einen bereits gebauten Billboard
   *  (node-Tests können keine Sheets laden — createImageBitmap fehlt). Gleicher
   *  Vertrag wie der Lade-Pfad: unsichtbar bis zur ersten Bindung, erster
   *  registrierter Held wird aktiv. */
  attach(id: HeroId, bb: HeroBillboard): void {
    bb.mesh.visible = false;
    bb.shadow.visible = false;
    this.heroesById.set(id, bb);
    if (this.activeId === null) this.activeId = id;
  }

  /** v3-Figur: Trefferblitz / Tod auslösen (Render-Anim, keine Sim-Regel). */
  triggerHit(): void {
    const hb = this.active;
    if (hb) hb.hitTimer = 0.16;
  }

  triggerDeath(): void {
    const hb = this.active;
    if (hb) hb.deathTimer = 0.45;
  }

  resetFx(): void {
    const hb = this.active;
    if (hb) { hb.hitTimer = 0; hb.deathTimer = 0; }
  }

  /** Je Frame: aktiven Helden aus der Sim-Sicht binden (No-Op ohne Held). */
  update(view: HeroLayerSimView, lantern: THREE.Vector3): void {
    const hb = this.active;
    if (!hb) return;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, view.time - this.lastTime));
    this.lastTime = view.time;
    if (hb.hitTimer > 0) hb.hitTimer = Math.max(0, hb.hitTimer - dt);
    if (hb.deathTimer > 0) hb.deathTimer = Math.max(0, hb.deathTimer - dt);
    bindHeroFromView(view, this.bind);
    hb.applyBind(this.bind, lantern);
    hb.mesh.visible = true;
    hb.shadow.visible = true;
  }
}

// ---------------------------------------------------------------------------
// Probe-Entry (nur für scripts/m11-render3d-hero-probe.mjs, kein main.ts-Edit)
// ---------------------------------------------------------------------------

export interface HeroProbeHook {
  rendererString: string;
  info: THREE.WebGLRenderer["info"];
  heroReady: Promise<{ loaded: HeroId[]; failed: string[] }>;
  setHero: (id: HeroId) => void;
  /** Aktiver Held + alle Instanzen (Debug/Probe: mesh/shadow reachable). */
  activeHero: () => HeroBillboard | null;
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
  // Post-Pipeline wie main.ts (Bloom/DoF + die EINE 1/2.2-Gammastufe) — ohne
  // sie bleibt die Szene dunkel (Shader arbeiten in linear, siehe billboards.ts).
  const post = new PostPipeline(renderer, window.innerWidth, window.innerHeight);
  window.addEventListener("resize", () => post.resize(window.innerWidth, window.innerHeight));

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
        // SSOT (billboards.ts, K2 der Mira-Bind-Lane): gebundene Sheet-Quelle je
        // Held — der alte Probe-Route-Hardcode ist aus dem Lade-Pfad entfernt.
        const sheet = await loadHeroSheetFromUrl(id, FIGURE_SHEET_SOURCES[id].albedoUrl);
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
    // Welt-Mood je Frame (wie main.ts): Lantern/Mond-Uniforms + Chunk-Streaming
    world.update(camera.position, lights.lantern.position, t);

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
    post.render(scene, camera); // Post inkl. Gamma-Ausgabe (main.ts-Pfad)
    window.requestAnimationFrame(tick);
  }
  window.requestAnimationFrame(tick);
  resize();

  const hook: HeroProbeHook = {
    rendererString: (() => {
      // Pflicht (Team 28.11.): entmaskierter Renderer-String — SwiftShader/
      // llvmpipe = ungültiger Beleg. "WebKit WebGL" (maskiert) reicht nicht.
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
    })(),
    info: renderer.info,
    heroReady,
    setHero: (id) => {
      if (heroes.has(id)) active = id;
    },
    activeHero: () => (active ? heroes.get(active) ?? null : null),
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
