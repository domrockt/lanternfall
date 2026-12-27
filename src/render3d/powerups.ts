/**
 * Powerup-Ebene für den HD-2D-Renderer (Lane m11-render3d-powerups-bind K2–K4).
 *
 * K1-Befund (docs/lanes/m11-render3d-powerups-bind.md): SimBindSource/
 * simEventsBridge exponieren KEINE Powerup-Zustände, und der ?sim=bind-Lauf
 * sammelt kein XP — Powerups sind dort inaktiv. Die ECHTE Quelle ist der
 * Progressions-Kern als Sim-Export: `ProgressionBuild` + `addPowerupSlot` +
 * `applyOfferToBuild` (src/sim/systems-progression.ts, op-für-op zum v1
 * LevelUpSystem) und `PASSIVES` (src/data/passives.ts, 6 Typen mit iconColor).
 *
 * Bindungsform (Mirror-Muster wie pickups.ts): Diese Ebene BESITZT einen
 * eigenen `ProgressionBuild` und ändert ihn NUR über die echten Funktionen —
 * keine duplizierte Semantik, kein Claim-Zugriff auf `src/sim/**`. Je
 * gespeichertem Powerup rendert die Ebene EIN Billboard im langsamen Orbit
 * um den Spieler (6 unterscheidbare Silhouetten, Basisfarbe = `iconColor`
 * der v1-UI-Icons — SSOT wie die Waffen-Signaturen in weaponsVfx.ts).
 *
 * Optik (K2): Pixel-gebänderter prozeduraler Atlas (1 Reihe × 7 Zellen à 32²,
 * Nearest, Palette ausschließlich aus src/palette.ts) — konsistent zur
 * Pickups-Ebene (gleicher Toon-3-Stufen-Shader-Muster, Alpha-Test, Bob).
 *
 * Aufnahme-Feedback (K4): kurzer Expanding-Ring (Zelle 6) am Aufnahmeort im
 * EIGENEN Layer — 3 Toon-Stufen (Verlöschen quantisiert), keine fremde
 * Datei, keine Allokation im Hot Path.
 *
 * Diese Datei importiert NIE phaser (Render-Ebene wie billboards.ts).
 */
import * as THREE from "three";
import {
  addPowerupSlot,
  applyOfferToBuild,
  type Offer,
  type ProgressionBuild,
} from "../sim/systems-progression";
import { generateOffers } from "../logic/levelup";
import { SeededRng } from "../logic/rng";
import { SIM_EVENT, type SimEvent, type SimEventHandler } from "../sim/events";
import { PASSIVES } from "../data/passives";
import type { PassiveId } from "../data/types";
import { heightNearest } from "./worldfield";
import { C, css } from "../palette";

/**
 * Seed des Angebots-RNG für ereignis-getriebene Grants (K2
 * m11-render3d-simsource-levelup): Default des Layers, injizierbar über
 * `PowerupsLayerOptions.offerSeed`. Gleicher Seed + gleiche Event-Folge =
 * bitgleiche Grants wie der bisherige direkte Pfad (applyOneLevelUp).
 */
export const POWERUP_OFFER_SEED = 4711;

/** Instanz-Kapazität: 6 Powerup-Slots + Pop-Ring-Puffer. */
export const POWERUP_SLOT_CAPACITY = 6;
export const POWERUP_POP_CAPACITY = 8;
export const POWERUP_INSTANCE_CAPACITY = POWERUP_SLOT_CAPACITY + POWERUP_POP_CAPACITY;

/** Atlas-Zelle je Powerup (Index = Reihenfolge im Atlas). */
export const POWERUP_CELL_FOR_ID: Record<PassiveId, number> = {
  boots: 0,
  tome: 1,
  heart: 2,
  charm: 3,
  whetstone: 4,
  hourglass: 5,
};
/** Ring-Zelle des Aufnahme-Pops (K4). */
export const POWERUP_CELL_RING = 6;

export const POWERUP_CELL = 32;
export const POWERUP_CELLS = 7;

/** Welthöhe (Meter) der Powerup-Billboards (Pickups: 0.55 m · 1.0). */
export const POWERUP_HEIGHT_M = 0.55;
/** Orbit-Radius um den Spieler (Meter) — außerhalb des Sammelblicks, klar getrennt. */
export const POWERUP_ORBIT_RADIUS_M = 1.1;
/** Orbit-Umlauf (rad/s) — langsam, lesbar, deterministisch. */
export const POWERUP_ORBIT_RAD_S = 0.5;
/** Pop-Lebenszeit (s) und Ring-Ausgangsgröße (K4). */
export const POWERUP_POP_LIFETIME_S = 0.4;
export const POWERUP_POP_RADIUS_M = 0.9;

/** Park-Position (Meter) für ungenutzte Slots — Muster simSource.ts. */
export const PARK_M = -1000;

// ── Sprite-Atlas (prozedural, Palette; Muster pickups.ts) ──────────────────

/** Toon-3-Stufen-Tripel. */
interface Toon3 {
  body: number;
  light: number;
  shade: number;
}

/**
 * Toon-3-Stufen je Typ. WICHTIG (Befund K5, diag-Beleg): die
 * rohe `PASSIVES.iconColor`-Töne boots/tome/whetstone liegen in der dunklen
 * Fog-Familie (blueGrey 0x2a3547 … fogBlue 0x3a4a5c) — `pow(c.rgb, 2.2)` im
 * Toon-Shader (Muster billboards/pickups) kollabiert diese zu Near-Black, das
 * Billboard verschwindet vor dem Nachthimmel. Die Welt-Billboards nutzen
 * daher je Typ die nächsthellere Palette-Rampe mit derselben Farbidentität
 * (hue-Familie erhalten, Silhouette trägt die Unterscheidung); `iconColor`
 * bleibt die SSOT des HUD-Icons (fremder Claim, unverändert).
 */
const TOON_FOR_ID: Record<PassiveId, Toon3> = {
  boots: { body: C.paleMist, light: C.candleWhite, shade: C.fog },
  tome: { body: C.bone, light: C.boneLight, shade: C.nightSlate },
  heart: { body: PASSIVES.heart.iconColor, light: C.hotRed, shade: C.blood },
  charm: { body: PASSIVES.charm.iconColor, light: C.lantern, shade: C.flame },
  whetstone: { body: C.marshLight, light: C.paleMist, shade: C.mossDark },
  hourglass: { body: C.glow, light: C.lanternWhite, shade: C.amber },
};

function P(ctx: CanvasRenderingContext2D, ox: number, x: number, y: number, c: number, w = 1): void {
  ctx.fillStyle = css(c);
  ctx.fillRect(ox + x, y, w, 1);
}

/** Windstiefel (boots): ZWEI klare Stiefel mit Schaft, Schaftrand und Sohle —
 * Trennlücke zwischen den Schuhen, damit die Silhouette nicht zum Klumpen
 * verschmilzt (art-director Runde 1). */
function drawBoots(ctx: CanvasRenderingContext2D, ox: number, t: Toon3): void {
  const dark = C.ink; // Sohle/Kontur (Palette-Konturfarbe)
  // Stiefel 1 (links, groß): Schaft x 3..6, Schaftrand, Fuß mit Spitze, Sohle.
  for (let y = 5; y < 16; y++) {
    const shaft = y < 10;
    const w = shaft ? 4 : 6; // Fuß tritt nach links aus (Spitze x 2)
    const x0 = shaft ? 4 : 3;
    for (let x = 0; x < w; x++) {
      let c = t.body;
      if (y === 5 || (shaft && x === 0)) c = t.light; // Lichtkante oben/links
      if (y === 10) c = dark; // Schaftrand (klare Kauf-Silhouette)
      if (y >= 14) c = dark; // Sohle
      if (shaft && x === w - 1) c = t.shade;
      P(ctx, ox, x0 + x, y, c);
    }
  }
  // Trennlücke x 8..9 (leer) — zweiter Stiefel klar getrennt.
  // Stiefel 2 (rechts, kleiner, leicht versetzt): gleiche Formensprache.
  for (let y = 8; y < 16; y++) {
    const shaft = y < 12;
    const w = shaft ? 3 : 4;
    const x0 = shaft ? 10 : 10;
    for (let x = 0; x < w; x++) {
      let c = t.body;
      if (y === 8 || (shaft && x === 0)) c = t.light;
      if (y === 12) c = dark; // Schaftrand
      if (y >= 14) c = dark; // Sohle
      if (shaft && x === w - 1) c = t.shade;
      P(ctx, ox, x0 + x, y, c);
    }
  }
}

/** Arkanes Buch (tome): Deckel mit Rücken, Schließe + Seitenkante. */
function drawTome(ctx: CanvasRenderingContext2D, ox: number, t: Toon3): void {
  for (let y = 5; y < 16; y++) {
    for (let x = 4; x < 13; x++) {
      let c = t.body;
      if (x === 4 || x === 5) c = y === 5 ? t.light : t.shade; // Rücken
      if (y === 5) c = t.light; // Deckel-Oberkante
      if (y === 15 || x === 12) c = t.shade; // Seitenkante/Unterkante
      P(ctx, ox, x, y, c);
    }
  }
  P(ctx, ox, 8, 9, t.light, 4); // Runenband
  P(ctx, ox, 9, 11, t.light); // Schließe-Kern
  P(ctx, ox, 8, 12, t.shade, 3); // Schließe-Fuß
}

/** Eisenherz (heart): Herz-Silhouette mit Eisen-Rand (Knochenfarbe) — klar
 * getrennt vom leuchtenden Laternen-Herz-Pickup (kein Glow-Ring, matt). */
function drawHeart(ctx: CanvasRenderingContext2D, ox: number, t: Toon3): void {
  const iron = C.boneLight;
  const widths = [4, 8, 10, 10, 8, 6, 4, 2]; // Lappen + Spitze
  const top = 5;
  for (let y = 0; y < widths.length; y++) {
    const w = widths[y];
    const x0 = Math.floor((16 - w) / 2);
    for (let x = 0; x < w; x++) {
      let c = t.body;
      if (y === 0 || (y < 4 && x < w * 0.3)) c = t.light;
      if (y >= 5 || x >= w - 1) c = t.shade;
      // Eisen-Rand: äußerste 1 px in Knochenfarbe (2. Reihe abwärts).
      if ((x === 0 || x === w - 1) && y > 0 && y < 6) c = iron;
      if (y === 6) c = iron; // Brust-Riemen
      P(ctx, ox, x0 + x, top + y, c);
    }
  }
  P(ctx, ox, 7, top + 2, t.light, 2); // Glanz
}

/** Magnetamulett (charm): Kette + runder Amulett-Anhänger mit Loch. */
function drawCharm(ctx: CanvasRenderingContext2D, ox: number, t: Toon3): void {
  const chain = C.bone;
  // Kette: Bogen von (4,4) zu (11,4) über y 3..5.
  P(ctx, ox, 4, 4, chain);
  P(ctx, ox, 11, 4, chain);
  P(ctx, ox, 3, 5, chain, 2);
  P(ctx, ox, 11, 5, chain, 2);
  // Anhänger: Ring x 5..10, y 6..12 (Kreis).
  for (let y = 6; y <= 12; y++) {
    for (let x = 5; x <= 10; x++) {
      const dx = (x - 7.5) / 3;
      const dy = (y - 9) / 3.5;
      const r = dx * dx + dy * dy;
      if (r > 1) continue;
      let c = t.body;
      if (r < 0.35) continue; // Loch (transparent)
      if (y <= 7 || x <= 5) c = t.light;
      if (y >= 11 || x >= 10) c = t.shade;
      P(ctx, ox, x, y, c);
    }
  }
  P(ctx, ox, 7, 6, t.light, 2); // Öse
}

/** Wetzstein (whetstone): klarer Schleifstein auf Ständer mit GRIFF — Stein
 * (hell) klar vom Ständer (dunkel) getrennt, Funke oben rechts
 * (art-director Runde 1: kein Klumpen). */
function drawWhetstone(ctx: CanvasRenderingContext2D, ox: number, t: Toon3): void {
  const dark = C.ink;
  // Ständer: zwei dunkle Beine y 12..15.
  P(ctx, ox, 4, 12, dark, 2);
  P(ctx, ox, 10, 12, dark, 2);
  P(ctx, ox, 4, 15, dark, 2);
  P(ctx, ox, 10, 15, dark, 2);
  // Stein: liegender Klotz y 8..12, klar umrandet (Licht oben, Schatten unten).
  for (let y = 8; y <= 12; y++) {
    for (let x = 3; x <= 13; x++) {
      let c = t.body;
      if (y === 8) c = t.light; // Schleiffläche
      if (y === 12 || x === 13) c = t.shade;
      P(ctx, ox, x, y, c);
    }
  }
  // Griff: rechts hochgezogen (x 12..14, y 5..8) — Silhouette "Werkzeug".
  P(ctx, ox, 12, 5, t.body, 3);
  P(ctx, ox, 12, 6, dark, 3);
  P(ctx, ox, 12, 7, t.shade, 3);
  // Funken (Schleifgebiet): 2 px candleWhite an der Kante.
  P(ctx, ox, 5, 7, C.candleWhite);
  P(ctx, ox, 6, 6, C.candleWhite);
}

/** Sanduhr (hourglass): Rahmen + zwei Glaskörper + Sandkern. Glasfolie
 * glow/candleWhite-hell (Farbtrennung charm vs. hourglass, art-director
 * Runde 1: charm bleibt orange-gold, hourglass wird helle Glasfolie mit
 * karmesinem Sand). */
function drawHourglass(ctx: CanvasRenderingContext2D, ox: number, t: Toon3): void {
  const sand = C.crimson; // karmesiner Sand — klar getrennt vom gold-charm
  const frame = C.nightSlate;
  // Rahmen oben/unten + Pfosten.
  P(ctx, ox, 4, 4, frame, 8);
  P(ctx, ox, 4, 15, frame, 8);
  P(ctx, ox, 4, 5, frame);
  P(ctx, ox, 11, 5, frame);
  P(ctx, ox, 4, 14, frame);
  P(ctx, ox, 11, 14, frame);
  // Glaskörper: oben breit (y 5..9), Taille y 9..10, unten breit (y 10..15).
  for (let y = 5; y <= 14; y++) {
    const dy = y < 10 ? y - 5 : 14 - y;
    const w = 2 + dy * 1.5;
    const x0 = Math.floor(8 - w / 2);
    for (let x = 0; x < w; x++) {
      const px = x0 + x;
      if (px < 5 || px > 10) continue;
      let c = t.body;
      if (px <= 6) c = t.light;
      if (px >= 9) c = t.shade;
      P(ctx, ox, px, y, c);
    }
  }
  P(ctx, ox, 6, 6, sand, 4); // Oberer Sand
  P(ctx, ox, 7, 13, sand, 2); // Unterer Sand
  P(ctx, ox, 7, 10, sand); // Sandstrom
}

/** Aufnahme-Ring (K4, Zelle 6): 1-px-Ring, gepunktet (40 Samples je Winkel —
 * sichtbare Lücken sind Atlas-Design, art-director K4 bestätigt). */
function drawRing(ctx: CanvasRenderingContext2D, ox: number): void {
  const r = 7.5;
  const cy = 15.5;
  // Einfacher Kreis: je Winkel ein Pixel (deterministisch, geschlossen).
  const N = 40;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const x = Math.round(7.5 + Math.cos(a) * r);
    const y = Math.round(cy + Math.sin(a) * r);
    P(ctx, ox, x, y, C.candleWhite);
  }
}

/**
 * Powerup-Atlas: 1 Reihe × 7 Zellen (6 Typen + Ring), 32² je Zelle, Palette
 * ausschließlich aus src/palette.ts. Browser-Pfad (Probe/Entry) — im Node-Test
 * wird stattdessen eine neutrale Textur injiziert (Konstruktor-Option `texture`).
 */
export function makePowerupAtlasTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = POWERUP_CELL * POWERUP_CELLS;
  canvas.height = POWERUP_CELL;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  drawBoots(ctx, 0, TOON_FOR_ID.boots);
  drawTome(ctx, 32, TOON_FOR_ID.tome);
  drawHeart(ctx, 64, TOON_FOR_ID.heart);
  drawCharm(ctx, 96, TOON_FOR_ID.charm);
  drawWhetstone(ctx, 128, TOON_FOR_ID.whetstone);
  drawHourglass(ctx, 160, TOON_FOR_ID.hourglass);
  drawRing(ctx, 192);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.flipY = false; // wie Pickups/Billboard-Atlas: Canvas-Zeile 0 ist v=0
  return tex;
}

// ── Shader (Muster pickups.ts: Toon 3 Stufen + Alpha-Test) ─────────────────

const POWERUP_VERT = /* glsl */ `
attribute vec3 aData; // cell, alpha, 0
varying vec2 vUv;
varying vec3 vData;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vData = aData;
  vec4 world = instanceMatrix * vec4(position, 1.0);
  vWorld = (modelMatrix * world).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * world;
}
`;

const POWERUP_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uLantern;
uniform float uTime;
varying vec2 vUv;
varying vec3 vData;
varying vec3 vWorld;

void main() {
  float cell = vData.x;
  float instAlpha = vData.y;
  // flipY=false → Canvas-Zeile 0 ist v=0; Plane-v=0 ist UNTEN → v kippen.
  vec4 c = texture2D(uAtlas, vec2((cell + vUv.x) / ${POWERUP_CELLS}.0, 1.0 - vUv.y));
  float powerCov = smoothstep(0.5, 0.5 + max(fwidth(c.a), 1e-4), c.a);
  if (powerCov <= 0.0) discard;
  // Pop-Verlöschen quantisiert (3 Toon-Stufen, kein fraktales Alpha).
  if (instAlpha < 0.34) discard;

  // Toon-Licht 3 Stufen aus Mond-Basis + Laterne-Distanz. Basis 0.8 (Abweichung
  // zu billboards/pickups 0.55, Beleg K5): die Powerup-Billboards sind kleine
  // Sammel-Objekte — mit 0.55 kollabiert pow(c.rgb, 2.2) auch die mittlere
  // Rampe (mist/bone) zu unlesbarem Near-Black vor dem Nachthimmel.
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  float light = 0.8 + lantern;
  light = floor(light * 3.0 + 0.5) / 3.0;
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));
  // Pop-Ring leuchtet (emissive, K4): candleWhite-Basis ungedimmt vom Toon-
  // Licht (min. 0.9); Gamma+Tint verschieben den Renderton leicht warm —
  // art-director K4: dokumentiert, nicht abnahmehemmend.
  if (cell > ${POWERUP_CELL_RING}.5) light = max(light, 0.9);
  light *= mix(0.66, 1.0, instAlpha); // Pop-Verlöschen: 3 Stufen über instAlpha
  gl_FragColor = vec4(pow(c.rgb, vec3(2.2)) * light * tint, powerCov);
}
`;

// ── Layer ──────────────────────────────────────────────────────────────────

export interface PowerupsLayerOptions {
  /** Atlas-Textur (Node-Test injiziert hier eine neutrale Textur). */
  texture?: THREE.Texture;
  /** Boden-Höhe (Meter) — Default heightNearest (worldfield). */
  heightAt?: (x: number, z: number) => number;
  /**
   * Seed des Angebots-RNG für ereignis-getriebene Grants (K2
   * m11-render3d-simsource-levelup) — Default POWERUP_OFFER_SEED. Determinismus:
   * gleicher Seed + gleiche LEVEL_UP-Event-Folge = bitgleiche Grants.
   */
  offerSeed?: number;
}

/** Ein Aufnahme-Pop (K4): Position (Meter) + Alter. */
export interface PowerupPop {
  x: number;
  z: number;
  age: number;
}

/**
 * Powerup-Ebene: besitzt den echten Build-Zustand (`ProgressionBuild`, geändert
 * NUR über die Progressions-API) und spiegelt ihn in EIN InstancedMesh
 * (1 Draw Call, 6 Slots + Pop-Puffer). Update-Pfad:
 * 1. `grantPowerup(id, level)` / `applyOffer(offer)` — echte API, Pop spawnt,
 * 2. `onSimEvent`/`consumeLevelUp()` (K2 m11-render3d-simsource-levelup) —
 *    ereignis-getriebener Pfad: LEVEL_UP-Ereignisse aus dem Quellen-Ring
 *    (`SimBindSource.events`) ziehen den Grant SELBST über die echte
 *    Progressions-Kette (generateOffers + erstes Angebot, op-für-op zu
 *    `applyOneLevelUp`) — Probe/Entry müssen keine Grants mehr aufrufen,
 * 2b. `grantLevelUp(offers, index)` (K1 m11-render3d-levelup-wahl-echt):
 *    Spielermodus — der Grant wendet das GEWÄHLTE Panel-Angebot an, ohne
 *    zweiten RNG-Zug (Bot-Pfad bleibt `consumeLevelUp` mit Angebot 0),
 * 3. `stepSim(dt)` — Pop-Alter (deterministisch, kein RNG),
 * 4. `render(playerXM, playerZM, lantern, time)` — Mirror in Instanzen,
 *    `mesh.count` = aktiv, Slots ≥ aktiv geparkt.
 */
export class PowerupsLayer implements SimEventHandler {
  /**
   * Echter Build-Zustand (die Wahrheit dieser Ebene) — NUR über
   * `grantPowerup`/`applyOffer` ändern; beide konsumieren die
   * Progressions-API (addPowerupSlot/applyOfferToBuild). Die API liefert neue
   * Kopien (immutable Datenmuster), daher wird die Referenz je Grant ersetzt.
   */
  build: ProgressionBuild = { weapons: [], passives: [] };
  readonly mesh: THREE.InstancedMesh;
  /** Aktive Aufnahme-Pops (K4, älteste zuerst). */
  readonly pops: PowerupPop[] = [];

  private readonly heightAt: (x: number, z: number) => number;
  private readonly data: THREE.InstancedBufferAttribute;
  private readonly mat4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  /** Kamera-Facing-Quaternion (m11-render3d-powerups-popring K2): Scratch,
   * je Frame EINMAL aus der übergebenen Kamera kopiert — keine Allokation. */
  private readonly faceQ = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  /** Letzte bekannte Spielerposition (Meter) — Pop-Spawnpunkt. */
  private playerXM = 0;
  private playerZM = 0;
  /** Aufnahmen-Telemetrie (Probe/tests). */
  grantsTotal = 0;
  /** Telemetrie: konsumierte LEVEL_UP-Ereignisse (K2, seit Konstruktion). */
  levelUpsConsumed = 0;
  /** Angebots-RNG der ereignis-getriebenen Grants (K2, Seed injizierbar). */
  private readonly rng: SeededRng;

  constructor(scene: THREE.Scene, opts: PowerupsLayerOptions = {}) {
    this.heightAt = opts.heightAt ?? heightNearest;
    this.rng = new SeededRng(opts.offerSeed ?? POWERUP_OFFER_SEED);

    const texture = opts.texture ?? (typeof document !== "undefined" ? makePowerupAtlasTexture() : new THREE.Texture());
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0); // Ursprung an der Basis (wie Pickups/BillboardLayer)
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(POWERUP_INSTANCE_CAPACITY * 3), 3);
    geo.setAttribute("aData", this.data);

    const material = new THREE.ShaderMaterial({
      vertexShader: POWERUP_VERT,
      fragmentShader: POWERUP_FRAG,
      alphaToCoverage: true,
      uniforms: {
        uAtlas: { value: texture },
        uLantern: { value: new THREE.Vector3() },
        uTime: { value: 0 },
      },
    });

    this.mesh = new THREE.InstancedMesh(geo, material, POWERUP_INSTANCE_CAPACITY);
    this.mesh.count = 0; // bis zum ersten render() nichts zeichnen
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);

    // Alle Slots initial parken (kein Geister-Render, Muster simSource.ts).
    this.pos.set(PARK_M, PARK_M, PARK_M);
    this.mat4.compose(this.pos, this.q, this.scale.set(0.001, 0.001, 0.001));
    for (let i = 0; i < POWERUP_INSTANCE_CAPACITY; i++) this.mesh.setMatrixAt(i, this.mat4);
    this.mesh.instanceMatrix.needsUpdate = true;

    // Probe-/Verify-Hook (Muster pickups.ts).
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__lf3dPowerups = {
        mesh: this.mesh,
        layer: this,
      };
    }
  }

  /** Anzahl aktiver Instanzen (Powerups + Pops) — = mesh.count nach render(). */
  get activeCount(): number {
    return this.build.passives.length + this.pops.length;
  }

  /**
   * Powerup aufnehmen (K3/K4): konsumiert die ECHTE `addPowerupSlot`-API
   * (unbekannte Id wirft, Level 1..maxLevel geclampt, 6er-Satz stiller No-op)
   * und spawnt einen Aufnahme-Pop an der letzten Spielerposition.
   * Rückgabe: true, wenn der Slot tatsächlich stand (neues/erhöhtes Powerup).
   */
  grantPowerup(id: PassiveId, level = 1): boolean {
    const before = this.build.passives.find((p) => p.id === id);
    const beforeLevel = before?.level ?? 0;
    const next = addPowerupSlot(this.build.passives, id, level);
    const after = next.find((p) => p.id === id);
    this.build = { weapons: this.build.weapons, passives: next };
    const changed = (after?.level ?? 0) > beforeLevel;
    if (changed) {
      this.grantsTotal++;
      this.spawnPop();
    }
    return changed;
  }

  /**
   * Echtes Level-Up-Angebot anwenden (K3): konsumiert `applyOfferToBuild`
   * (Dispatch wie v1 `LevelUpSystem.applyOffer`); nur passive Angebote
   * erzeugen einen Aufnahme-Pop (Waffen haben kein Powerup-Billboard).
   */
  applyOffer(offer: Offer): boolean {
    const beforePassives = this.build.passives;
    this.build = applyOfferToBuild(this.build, offer);
    if (offer.kind === "passive") {
      const before = beforePassives.find((p) => p.id === offer.id);
      const after = this.build.passives.find((p) => p.id === offer.id);
      if ((after?.level ?? 0) > (before?.level ?? 0)) {
        this.grantsTotal++;
        this.spawnPop();
        return true;
      }
    }
    return false;
  }

  // ── Ereignis-getriebene Grants (K2 m11-render3d-simsource-levelup) ────────

  /**
   * SimEventHandler (Vertrag src/sim/events.ts) — wird von
   * `SimEventRing.drain` aufgerufen (Ring: oldest→newest, Consumer darf die
   * Slot-Objekte nur im Aufruf behalten). Nur LEVEL_UP zieht einen Grant;
   * alle anderen Arten (SPAWN/DEATH/HIT/CHEST/BOSS) werden ignoriert — die
   * Effekt-Ebene (fx.ts) ist der Consumer jener Ereignisse, keine Doppel-
   * Konsumierung: dieser Layer drainiert NUR den Quellen-Ring der
   * SimBindSource (`events`), nie den Fx-Ring.
   */
  onSimEvent(event: Readonly<SimEvent>): void {
    if (event.kind !== SIM_EVENT.LEVEL_UP) return;
    this.consumeLevelUp();
  }

  /**
   * Ein Level-Up → GENAU EIN Grant über die echte Progressions-Kette:
   * `generateOffers` (echte Angebotslogik, 3 Optionen) + das ERSTE Angebot
   * via `applyOffer` — op-für-op zu `applyOneLevelUp` (systems-progression,
   * Bot-/autoplay-Referenzpfad „wähle das erste Angebot“).
   *
   * KEIN DOPPEL-GRANT: je LEVEL_UP-Ereignis läuft genau EIN Grant-Versuch
   * (der Ring liefert jedes Event genau einmal, `drain` leert ihn); eine
   * leere Angebotsmenge (alles maxed) ist ein stiller No-op wie in
   * `applyOneLevelUp`. REIHENFOLGE STABIL: der Angebots-RNG zieht in
   * Event-Reihenfolge — gleicher Seed + gleiche Event-Folge = bitgleiche
   * Grants wie der bisherige direkte Pfad (Test: tests/simsource-levelup.test.ts).
   *
   * Rückgabe: true, wenn das Angebot einen Powerup-Grant stand (neues/
   * erhöhtes Powerup → Pop); Waffen-Angebote ändern nur den Build.
   */
  consumeLevelUp(): boolean {
    this.levelUpsConsumed++;
    const offers = generateOffers(this.build.weapons, this.build.passives, this.rng, 3);
    if (offers.length === 0) return false;
    return this.applyOffer(offers[0]);
  }

  /**
   * K1 (Lane m11-render3d-levelup-wahl-echt): Wendet das GEWÄHLTE Angebot an —
   * `offers[index]` über dieselbe `applyOffer`-Kette (Progressions-API), KEIN
   * RNG-Zug. Die Angebote kommen aus der Panel-SSOT (hud.ts LevelupPanelFeed,
   * dieselbe Liste, die der Spieler sieht) — damit gilt „gewählt == angewendet".
   *
   * Bounds-Check: Index nicht ganzzahlig/außerhalb oder leere Liste = stiller
   * No-op (false), wie `applyOneLevelUp` bei leerer Angebotsmenge. Waffen-
   * Angebote ändern nur den Build, Passive erzeugen einen Aufnahme-Pop.
   */
  grantLevelUp(offers: readonly Offer[], index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= offers.length) return false;
    this.levelUpsConsumed++;
    return this.applyOffer(offers[index]);
  }

  /** Genau EIN Sim-Schritt (60 Hz): Pop-Alter, älteste zuerst entfernen. */
  stepSim(dt: number): void {
    for (let i = this.pops.length - 1; i >= 0; i--) {
      this.pops[i].age += dt;
      if (this.pops[i].age >= POWERUP_POP_LIFETIME_S) this.pops.splice(i, 1);
    }
  }

  /**
   * Pro Frame: gespeicherte Powerups in den Orbit um den Spieler spiegeln
   * (Meter, Boden via heightAt, Bob 8 Frames à 8 fps wie Pickups) + Pops als
   * wachsende Ringe. `mesh.count` = Powerups + Pops; Slots ≥ aktiv werden
   * neu geparkt (keine Leichen-Matrizen). Keine Allokation im Hot Path.
   *
   * Kamera-Facing (m11-render3d-powerups-popring K2, Vorher-Befund: Seiten-
   * höhe 0 px bei 90°-Kamera): ist `camera` übergeben, richten sich ALLE
   * aktiven Instanzen (Powerup-Slots + Pop-Ring — beide hatten denselben
   * Defekt, Identitäts-Quaternion = feste Normale +z) quaternion-basiert zur
   * Kamera: Instanz-Quaternion = Kamera-Quaternion ⇒ die Plane-Normale
   * (lokal +z) zeigt entgegen der Kamera-Blickrichtung (Kamera blickt entlang
   * lokal −z) — das Billboard steht dem Betrachter frontal, aus JEDEM
   * Kamerawinkel (Probe-/Boss-Diagonalkameras, Overview). Ohne `camera`
   * (Legacy-Aufrufe bestehender Tests/Probes) bleibt der alte Stand
   * (Identität, Normale +z) bitgleich.
   */
  render(
    playerXM: number,
    playerZM: number,
    lantern: THREE.Vector3,
    time: number,
    camera?: THREE.Camera,
  ): void {
    this.playerXM = playerXM;
    this.playerZM = playerZM;
    const face = camera ? this.faceQ.copy(camera.quaternion) : this.q;
    const mat = this.mesh.material as THREE.ShaderMaterial;
    (mat.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
    mat.uniforms.uTime.value = time;

    const bob = [0, 0.02, 0.035, 0.045, 0.05, 0.045, 0.035, 0.02]; // 8 Frames à 8 fps (Muster Pickups-Rezept)
    const bobFrame = Math.floor(time * 8) % bob.length;
    const bobY = bob[bobFrame];
    const hover = 0.55;
    const passives = this.build.passives;
    const pu = Math.min(passives.length, POWERUP_SLOT_CAPACITY);
    const d = this.data.array as Float32Array;

    // 1) Powerups im Orbit: Slot-Reihenfolge = Build-Reihenfolge (v1-HUD-Slots).
    for (let i = 0; i < pu; i++) {
      const p = passives[i];
      const angle = (i / POWERUP_SLOT_CAPACITY) * Math.PI * 2 + time * POWERUP_ORBIT_RAD_S;
      const wx = playerXM + Math.cos(angle) * POWERUP_ORBIT_RADIUS_M;
      const wz = playerZM + Math.sin(angle) * POWERUP_ORBIT_RADIUS_M;
      const gy0 = this.heightAt(wx, wz);
      this.pos.set(wx, gy0 + hover + bobY, wz);
      this.scale.set(POWERUP_HEIGHT_M, POWERUP_HEIGHT_M, POWERUP_HEIGHT_M);
      this.mat4.compose(this.pos, face, this.scale);
      this.mesh.setMatrixAt(i, this.mat4);
      d[i * 3] = POWERUP_CELL_FOR_ID[p.id as PassiveId] ?? 0;
      d[i * 3 + 1] = 1;
      d[i * 3 + 2] = 0;
    }

    // 2) Pops (K4): wachsender Ring, Verlöschen über instAlpha (3 Stufen).
    const popCount = Math.min(this.pops.length, POWERUP_POP_CAPACITY);
    for (let k = 0; k < popCount; k++) {
      const pop = this.pops[k];
      const t01 = Math.min(1, pop.age / POWERUP_POP_LIFETIME_S);
      const gy0 = this.heightAt(pop.x, pop.z);
      const grow = 0.25 + t01 * POWERUP_POP_RADIUS_M;
      this.pos.set(pop.x, gy0 + 0.06, pop.z);
      this.scale.set(grow, grow, grow); // Billboard-Ring, wachsend
      this.mat4.compose(this.pos, face, this.scale);
      this.mesh.setMatrixAt(pu + k, this.mat4);
      d[(pu + k) * 3] = POWERUP_CELL_RING;
      d[(pu + k) * 3 + 1] = 1 - t01;
      d[(pu + k) * 3 + 2] = 0;
    }

    // 3) Slots ≥ aktiv neu parken (auch nach Schrumpfen: keine Leichen).
    this.pos.set(PARK_M, PARK_M, PARK_M);
    this.mat4.compose(this.pos, this.q, this.scale.set(0.001, 0.001, 0.001));
    const total = pu + popCount;
    for (let i = total; i < POWERUP_INSTANCE_CAPACITY; i++) this.mesh.setMatrixAt(i, this.mat4);

    this.mesh.count = total;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
  }

  /** Pop an der letzten Spielerposition spawnen (K4; Kapazitäts-Deckel). */
  private spawnPop(): void {
    if (this.pops.length >= POWERUP_POP_CAPACITY) this.pops.shift();
    this.pops.push({ x: this.playerXM, z: this.playerZM, age: 0 });
  }
}
