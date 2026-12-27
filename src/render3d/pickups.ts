/**
 * Lane m11-render3d-pickups-gems-bind (K2/K3/K4): Pickup-Layer — Gem-XP +
 * Heiltrank-Flasche (K72, ersetzt das Lanternen-Herz) als instanzierte Billboard-Ebene
 * an der ECHTEN Sim.
 *
 * Bindung (Befund K1, docs/lanes/m11-render3d-pickups-gems-bind.md):
 * - SimView exponiert KEINE Pickups; der komplette Drop-/Merge-/Magnet-/
 *   Sammel-Kern liegt aber als Export vor: `GemDirectorSoA` + `step` +
 *   `gemSizesForDeath` (src/sim/systems-chest.ts, op-für-op zum v1
 *   PickupSystem). Diese Ebene BESITZT eine eigene Director-Instanz und
 *   spielt damit den echten Sim-Kern — keine duplizierte Semantik.
 * - Todes-Feed über den bestehenden Ereignisvertrag: DEATH-Ereignisse aus
 *   einem `SimEventRing` (src/sim/events.ts, Produzent: SimEventsBridge)
 *   werden in Drops an der Todesposition übersetzt (Muster simSource.ts:
 *   Mirror renderer-seitig, kein Claim-Zugriff auf src/sim/**).
 * - Magnet/Sammel-Verhalten kommt kostenlos aus dem Sim-Kern: `step` wird je
 *   Sim-Tick mit der ECHTEN Spielerposition (Meter → v1-Pixel) und dem
 *   v1-Pickup-Radius aufgerufen — Annäherung, Sammlung und Verschwinden sind
 *   bitgleich zur Referenz (Test: tests/render3d-pickups-bind.test.ts).
 * - Keine Leichen-Instanzen: ungenutzte Slots werden wie im Sim-Bind-Muster
 *   geparkt (PARK_M weit außerhalb des Felds) und `mesh.count` = aktive
 *   Pickups (Fix-Muster aus billboards.ts K2, hier von Anfang an korrekt).
 *
 * Rezept-Bindung: assets/recipes/pickups/gem-xp.json (Stufen klein/medium/
 * large, scaleM 0.78/1.0/1.45) + lantern-heart.json (K72 Heiltrank, 0.18 m
 * real / 0.85 m Renderhoehe, am Boden liegend) — ?raw wie
 * in billboards.ts. Sprite-Farben ausschließlich Palette (src/palette.ts),
 * 32 Texel/m → Zellen 32² (0.55 m · 1.45 ≈ 25 Texel Körperhöhe).
 *
 * Interimslösung (dokumentiert): der prozedurale 8-Richtungs-Spin der Rezepte
 * wird noch NICHT gebacken — der Octahedron/Herz-Umriss ist über alle
 * Richtungen stabil, daher rendert die Ebene eine Zelle je Stufe + Bob
 * (bodyBobM, 8 Frames à 8 fps aus dem Rezept). Spin-UVs folgen mit dem
 * gebackenen Pickup-Sheet (m11-port-handbook).
 *
 * Diese Datei importiert NIE phaser (Render-Ebene wie billboards.ts).
 */
import * as THREE from "three";
import {
  GemDirectorSoA,
  GemSim,
  MAX_VISIBLE_GEMS,
  gemSizesForDeath,
  GEM_COLLECT_DIST_PX,
  GEM_MAGNET_DURATION_S,
  magnetRadiusFor,
  mergeGemValues,
  type GemSize,
} from "../sim/systems-chest";
import { SIM_EVENT, type SimEvent, type SimEventHandler, type SimEventRing } from "../sim/events";
import { SeededRng } from "../logic/rng";
import { PLAYER_BASE_PICKUP_RADIUS } from "../config";
import { mToPx, pxToM } from "../sim/units";
import { heightNearest } from "./worldfield";
import { C, css, FX_LIGHT, type FxLightIndex } from "../palette";

// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import gemRecipeRaw from "../../assets/recipes/pickups/gem-xp.json?raw";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import heartRecipeRaw from "../../assets/recipes/pickups/lantern-heart.json?raw";

/**
 * FX-Licht über die SSOT-Gruppe `FX_LIGHT` (src/palette.ts) — K1 der Lane
 * m11-fx-light-pickups-chest.
 *
 * Rückgabe ist der **PAL-Index** des Tons (12…22), also genau das, was
 * `css(i)` erwartet. Der Wert wird aus `FX_LIGHT[slot]` gelesen (nicht aus
 * `PAL[C.x]`); ein Ton außerhalb der Gruppe ist bereits ein Typfehler
 * (`FxLightIndex`), die Umstellung kann also nicht auf Albedo-Farben ausweiten.
 * Zahlenwerte bitgleich zu vorher (`C.glow` → 22 usw.), gepinnt in
 * tests/fx-light-pickups-chest.test.ts.
 *
 * `palette.ts` ist in dieser Lane tabu und exportiert (noch) keine Namenssicht
 * auf die Gruppe; derselbe Helfer steht deshalb identisch in
 * src/systems/ChestSystem.ts (Folgeauftrag: Namenssicht in palette.ts, dann
 * beide Helfer löschen).
 */
type FxLightName = {
  [K in keyof typeof C]: (typeof C)[K] extends FxLightIndex ? K : never;
}[keyof typeof C];

function fxLightIndex(name: FxLightName): FxLightIndex {
  const slot = (FX_LIGHT as readonly number[]).indexOf(C[name]);
  if (slot < 0) throw new Error(`FX_LIGHT: "${name}" ist kein FX-Licht-Ton`);
  return FX_LIGHT[slot];
}

/** Rezept-Skalen (gem-xp.json stages: small/medium/large). */
const GEM_RECIPE = JSON.parse(gemRecipeRaw) as {
  stages: { id: string; scaleM: number }[];
  animation: { bodyBobM: number[]; fps: number; hoverBaseM: number };
};
const HEAL_RECIPE = JSON.parse(heartRecipeRaw) as {
  heightM: number;
  animation: { bodyBobM: number[]; fps: number; hoverBaseM: number };
};

/** Instanz-Kapazität: der Sim-Kern verwaltet nie mehr als MAX_VISIBLE_GEMS. */
export const PICKUP_INSTANCE_CAPACITY = MAX_VISIBLE_GEMS;

/** Fixer Seed der Pickup-Bindung (Determinismus-Tor, Test + Probe). */
export const PICKUP_BIND_SEED = 0x67e11;

/** Park-Position (Meter) für ungenutzte Slots — Muster simSource.ts. */
export const PARK_M = -1000;

/** Atlas-Zellen: 1 Reihe, 5 Zellen (klein/medium/large/Herz/Elite), je 32². */
export const PICKUP_CELL = 32;
export const PICKUP_CELLS = 5;

/** Atlas-Zelle je Pickup (Index = Reihenfolge im Atlas). */
export const PICKUP_CELL_GEM: Record<GemSize, number> = { small: 0, medium: 1, large: 2 };
export const PICKUP_CELL_HEART = 3;

/**
 * Elite-Bonus-Kristall (K2, Lane m11-render3d-pickups-elite-bonus): eigene
 * Atlas-Zelle + eigener Farb-/Glow-Akzent (Lantern-Gold + Glow-Halo) — klar
 * vom karmesinen großen Standard-Gem trennbar (Lesbarkeits-Muss wie beim Herz).
 */
export const PICKUP_CELL_ELITE = 4;

/**
 * K510: Sammelstuecke klein und wertig im gleichen Massstab (PC + Tablet).
 * Sichtbare Hoehe = Zellhoehe (Zeichnung fuellt die 32er-Zelle senkrecht).
 * Erfahrung 0,18-0,30 m je Wert; Trank 0,30-0,38 m.
 */
const GEM_HEIGHT_M = [0.18, 0.24, 0.30];
/** Elite-Bonus (hoechster Wert): gleiche Obergrenze 0,30 m, nur goldener Look. */
export const ELITE_GEM_HEIGHT_M = 0.30;
/** K510: schmale Glasflasche mit dunkelrotem Inhalt und Wachssiegel, 0,34 m. */
export const HEAL_HEIGHT_M = 0.34;
/** Schwacher Bodenschein (Radius hoechstens 0,5 m) — fuer alle Pickups. */
export const HEAL_GLOW_RADIUS_M = 0.4;
export const PICKUP_GLOW_RADIUS_M = HEAL_GLOW_RADIUS_M;
/** K510: Schweben 5 cm auf und ab (Spitze-Spitze), langsames Drehen. */
export const PICKUP_BOB_RANGE_M = 0.05;
export const PICKUP_HOVER_BASE_M = 0.04;
export const PICKUP_SPIN_RAD_S = 0.45;
/** K510: nie heller als 60 % der Laterne (lineare Ausgabekappe im Shader). */
export const PICKUP_MAX_BRIGHTNESS = 0.17;
/** K510: Aufheben — Splitter fliegt im Bogen zur Figur, 0,25-0,35 s. */
export const PICKUP_FLIGHT_DURATION_S = 0.30;
export const PICKUP_FLIGHT_ARC_M = 0.45;
/** K510: ab 12 Splittern in 1,5 m zu einem groesseren zusammenfassen. */
export const PILE_MERGE_COUNT = 12;
export const PILE_MERGE_RADIUS_M = 1.5;
/** Hoechstens 6 Heil-Objekte gleichzeitig im Feld (K72); Sog/Heilmenge bleiben unberuehrt. */
export const MAX_VISIBLE_HEARTS = 6;
export function pickupHeightM(cell: number): number {
  if (cell <= PICKUP_CELL_GEM.large) return GEM_HEIGHT_M[cell];
  if (cell === PICKUP_CELL_ELITE) return ELITE_GEM_HEIGHT_M;
  return HEAL_HEIGHT_M;
}
/** K510: Tablet nutzt denselben Massstab (Truhe, Magnet und Rest gleich). */
export function tabletPickupHeightM(cell: number): number {
  return pickupHeightM(cell);
}

/** Herz-Pickup (einfacher Zustand — Sog über dieselbe Logik wie Gems, K3). */
export interface HeartSim {
  x: number;
  y: number;
  age: number;
}

// ── Sprite-Atlas (prozedural, Palette) ─────────────────────────────────────

/**
 * Pixel-Kurve einer Octahedron-Silhouette (Rezept „octahedron“: Doppel-
 * Pyramide) als Zeilenbreiten — 11 Texel Körperhöhe (0.34 m · 32 Texel/m).
 * 3 Toon-Stufen: linke Facette hell, Körper, untere Spitze Schatten.
 */
function drawGem(
  ctx: CanvasRenderingContext2D,
  ox: number,
  body: number,
  light: number,
  shade: number,
  sparkle: number,
): void {
  const P = (x: number, y: number, c: number, w = 1) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(ox + x, y, w, 1);
  };
  // K510: kleine Seelenflamme/Splitter, fuellt die 32er-Zelle senkrecht
  // (sichtbare Hoehe = Zellhoehe 0,18/0,24/0,30 m), schmal und gedeckt.
  const widths = [
    2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
    17, 18, 18, 18, 17, 17, 16, 15, 14, 13, 12, 11, 9, 7, 5, 3,
  ];
  for (let y = 0; y < widths.length; y++) {
    const w = widths[y];
    const x0 = Math.floor((32 - w) / 2);
    const mid = y >= 4 && y <= 18;
    for (let x = 0; x < w; x++) {
      let c = body;
      if (mid && x <= w * 0.5) c = light;
      if (y > 18 && x >= w * 0.5) c = shade;
      if (y >= widths.length - 2) c = shade;
      P(x0 + x, y, c);
    }
  }
  // Heller Kern (lesbar, kein weisser Block).
  P(14, 12, light, 3);
  // Sparkle: GENAU 1 px nahe der Achse; Blinken steuert der Shader.
  P(15, 3, sparkle);
}

/**
 * Elite-Bonus-Kristall (K2): dieselbe Octahedron-Silhouette wie drawGem, aber
 * ~2× Körperhöhe im 32²-Fenster (21 Texel, doppelt so viel Pixeldetail) und
 * EIGENE Farbwelt — Lantern-Gold-Körper (vom karmesinen Standard-Gem trennbar),
 * Glow-Licht, Flame-Schatten. Glow-Halo (glow aus `FX_LIGHT`, emissive → im
 * Shader ungedimmt) als eigener Glow-Akzent, Sparkle candleWhite (blinkt phase-
 * versetzt wie bei den Standard-Gems).
 */
function drawEliteGem(ctx: CanvasRenderingContext2D, ox: number): void {
  const body = C.lantern; // Lantern-Gold (0xffd77a) — Elite-Akzent (Albedo)
  const halo = fxLightIndex("glow"); // Glow/Halo (0xffeeb0, emissive) — FX_LIGHT
  const light = halo; // Lichtfacette oben links = derselbe Glow-Ton
  const shade = C.flame; // Flamme (0xcf6b26) — nur untere rechte Kante
  const deep = C.emberOrange; // untere Spitze (0xa84a21)
  const sparkle = fxLightIndex("candleWhite"); // blinkender Glanz (Shader-Duty) — FX_LIGHT
  const P = (x: number, y: number, c: number, w = 1) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(ox + x, y, w, 1);
  };
  // K510: goldene Seelenflamme, gleiche 32-Zeilen-Hoehe wie die Standard-
  // Splitter (0,30 m), nur mit Gold-Akzent und schmalem Halo.
  const widths = [
    2, 3, 4, 6, 7, 9, 10, 12, 13, 15, 16, 18, 19, 20, 21, 22,
    22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 10, 8, 6, 4, 2,
  ];
  for (let y = 0; y < widths.length; y++) {
    const w = widths[y];
    const x0 = Math.floor((32 - w) / 2);
    const mid = y <= 15;
    for (let x = 0; x < w; x++) {
      let c: number = body;
      if (mid && x < w * 0.35) c = light;
      if (!mid && x >= w * 0.65) c = shade;
      if (y >= widths.length - 2) c = deep;
      P(x0 + x, y, c);
    }
  }
  // Sparkle: genau 1 px nahe der Achse (Blinken im Shader, ~30 % duty).
  P(15, 12, sparkle);
  // Glow-Halo: ENGER Ring anliegend am Kern (keine losgeloesten Bloecke).
  P(15, 1, halo);
  P(14, 2, halo, 3);
  P(4, 16, halo);
  P(27, 16, halo);
  P(8, 24, halo);
  P(23, 24, halo);
  P(14, 30, halo, 3);
}

/**
 * Heil-Objekt K447: kleine bauchige Phiole aus dunklem Glas, aufrecht auf dem
 * Boden stehend. Dunkles, neutrales Glas (Nachtblau/Schiefer, mattes
 * Mond-Randlicht), darin dunkelrot glimmende Fluessigkeit (bloodNight/blood/
 * crimson + 2 warme Glimmpunkte), Wachsverschluss oben (bloodNight/blood/
 * crimson mit kleinem Glanz), KEIN Etikett, KEIN Zeichen, KEIN Gruen.
 * Kontaktschatten (ink) am Boden. Zellinhalt y5..28 (24 von 32 Zeilen) ->
 * bei HEAL_HEIGHT_M 0,85 m und 720 Zeilen ~32 px sichtbare Hoehe.
 */
function drawHealFlask(ctx: CanvasRenderingContext2D, ox: number): void {
  const P = (x: number, y: number, c: number, w = 1) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(ox + x, y, w, 1);
  };
  // K510: schmale Glasflasche (0,34 m), dunkelrote Fluessigkeit, Wachssiegel
  // oben, KEIN schwarzer Balken/Kontaktschatten darunter.
  const glassDeep = C.nightDeep;
  const glassDark = C.night;
  const glass = C.nightMid;
  const glassMid = C.nightSlate;
  const rim = C.fogBlue;
  const rimMid = C.mist;
  const liquidDark = C.bloodNight;
  const liquid = C.blood;
  const liquidLight = C.crimson;
  const glintHi = fxLightIndex("flameBright");
  const glintLow = fxLightIndex("emberOrange");
  const waxDark = C.bloodNight;
  const wax = C.blood;
  const waxHi = C.crimson;

  // Wachssiegel (y0..5), unregelmaessiger dunkelroter Tropfen.
  const waxRows: [number, number][] = [[14, 4], [13, 6], [13, 6], [13, 6], [14, 4], [14, 4]];
  for (let y = 0; y < waxRows.length; y++) {
    const [x0, w] = waxRows[y];
    P(x0, y, waxDark, 1);
    P(x0 + 1, y, y === 1 ? waxHi : wax, w - 2);
    P(x0 + w - 1, y, waxDark, 1);
  }
  // Schmaler Hals (y6..11), dunkles Glas mit Randlicht links.
  for (let y = 6; y <= 11; y++) {
    P(14, y, y < 9 ? rimMid : rim);
    P(15, y, glassMid);
    P(16, y, glass);
    P(17, y, glassDark);
  }
  // Schulter (y12..14).
  P(12, 12, glassDark); P(13, 12, glassMid); P(14, 12, glass, 4); P(18, 12, glassMid); P(19, 12, glassDark);
  P(11, 13, glassDark); P(12, 13, rim); P(13, 13, glassMid); P(14, 13, glass, 4); P(18, 13, glassDark, 3);
  P(10, 14, glassDark); P(11, 14, rim); P(12, 14, glassMid); P(13, 14, liquidDark, 6); P(19, 14, glassMid); P(20, 14, glass); P(21, 14, glassDark);
  // Schmaler Koerper (y15..29), 12 px breit, 8 px dunkelrote Fluessigkeit.
  for (let y = 15; y <= 29; y++) {
    P(10, y, y < 18 ? rimMid : rim);
    P(11, y, glassMid);
    if (y === 15 || y === 16 || y === 29) {
      P(12, y, liquidDark, 8);
    } else if (y === 17) {
      P(12, y, liquidDark); P(13, y, liquid, 6); P(19, y, liquidDark);
    } else {
      P(12, y, liquidDark);
      P(13, y, (y === 21 || y === 22) ? liquidLight : liquid, 2);
      P(15, y, liquid, 3);
      P(18, y, liquid);
      P(19, y, liquidDark);
    }
    P(20, y, y < 18 ? glass : liquidDark);
    P(21, y, glassDark);
  }
  // Zwei warme Glimmpunkte in der Fluessigkeit.
  P(13, 23, glintHi);
  P(14, 23, glintLow);
  // Glasboden (y30..31), kein Schattenbalken.
  P(11, 30, glassMid, 2); P(13, 30, glassDark, 7); P(20, 30, glassDark);
  P(12, 31, glassDeep, 8);
}

/**
 * Pickup-Atlas: 1 Reihe × 5 Zellen (klein/medium/large/Heiltrank/Elite), 32² je
 * Zelle, Palette ausschließlich aus src/palette.ts (Rezept-Farbenrollen gem-xp/
 * lantern-heart). Browser-Pfad (Probe/Entry) — im Node-Test wird stattdessen
 * eine neutrale Textur injiziert (Konstruktor-Option `texture`).
 */
export function makePickupAtlasTexture(tablet = false): THREE.Texture {
  const canvas = document.createElement("canvas");
  const cell = tablet ? 64 : PICKUP_CELL;
  canvas.width = cell * PICKUP_CELLS;
  canvas.height = cell;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  if (tablet) { ctx.save?.(); ctx.scale?.(2, 2); }
  // klein: bone/boneLight + candleWhite-Sparkle (Rezept Stufe 1)
  // K300: Seelenfunken-Farben (kuehl blau-weiss) statt weisser Rauten.
  drawGem(ctx, 0, C.mist, C.paleMist, C.fogBlue, fxLightIndex("candleWhite"));
  drawGem(ctx, 32, C.paleMist, fxLightIndex("candleWhite"), C.fogBlue, fxLightIndex("lanternWhite"));
  drawGem(ctx, 64, C.paleMist, fxLightIndex("candleWhite"), C.mist, fxLightIndex("candleWhite"));
  drawHealFlask(ctx, 96);
  // Elite-Bonus (K2): Lantern-Gold + Glow-Halo, ~2× Körperdetail der Gems.
  drawEliteGem(ctx, 128);
  if (tablet) ctx.restore?.();
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.flipY = false; // wie Billboard-Atlas: Canvas-Zeile 0 ist v=0
  if (tablet && typeof Image !== "undefined") {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, cell * PICKUP_CELLS, cell);
      // K447: Heiltrank-Zelle immer aus der aktuellen Zeichenfunktion (kein
      // altes Etikett/Kreuz aus einem aelteren Tablet-Atlas durchschlagen).
      ctx.save();
      ctx.scale(2, 2);
      drawHealFlask(ctx, 96);
      ctx.restore();
      tex.needsUpdate = true;
    };
    img.src = "/v2/pickups/atlas_tablet.png";
  }
  return tex;
}

// ── Shader (Muster billboards.ts: Toon 3 Stufen + Laterne) ─────────────────

const PICKUP_VERT = /* glsl */ `
attribute vec3 aData; // cell, 0, 0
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

const PICKUP_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uLantern;
uniform float uTime;
uniform float uTablet;
varying vec2 vUv;
varying vec3 vData;
varying vec3 vWorld;

void main() {
  float cell = vData.x;
  // flipY=false → Canvas-Zeile 0 ist v=0; Plane-v=0 ist UNTEN → v kippen.
  vec4 c = texture2D(uAtlas, vec2((cell + vUv.x) / ${PICKUP_CELLS}.0, 1.0 - vUv.y));
  // Sparkle-Disziplin: Weiss-Sparkles blinken phase-versetzt, ~30 % duty.
  float sparkle = step(0.94, c.r) * step(0.8, c.b);
  float blink = step(0.7, fract(uTime * 1.5 + vWorld.x * 3.7 + vWorld.z * 2.9));
  if (cell != ${PICKUP_CELL_HEART}.0 && sparkle > 0.5 && blink < 0.5) discard;
  float pickupCov = smoothstep(0.5, 0.5 + max(fwidth(c.a), 1e-4), c.a);
  if (pickupCov <= 0.0) discard;

  // K510: gedecktes Toon-Licht; emissive Anteile bleiben unter 60 % der
  // Laterne (Ausgabekappe PICKUP_MAX_BRIGHTNESS), kein Leuchtturm.
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  float emis = step(0.9, max(c.r, max(c.g, c.b)));
  float light;
  vec3 tint;
  if (uTablet > 0.5) {
    float nearHero = 1.0 - smoothstep(1.8, 6.0, dist);
    light = mix(0.24, 0.86, nearHero);
    light = floor(light * 3.0 + 0.5) / 3.0;
    light = max(light, emis * (0.14 + 0.38 * nearHero));
    tint = mix(vec3(0.78, 0.84, 0.95), vec3(1.08, 0.98, 0.82), nearHero);
  } else {
    light = 0.50 + lantern * 0.55;
    light = floor(light * 3.0 + 0.5) / 3.0;
    tint = mix(vec3(0.86, 0.94, 1.06), vec3(1.12, 1.0, 0.84), clamp(lantern * 1.4, 0.0, 1.0));
    light = max(light, emis * 0.52);
  }
  vec3 col = pow(c.rgb, vec3(2.2)) * light * tint;
  // K510: nie heller als 60 % der Laterne; im Nebel bleibt der Umriss zu ahnen.
  col = min(col, vec3(${PICKUP_MAX_BRIGHTNESS.toFixed(2)}));
  gl_FragColor = vec4(col, pickupCov);
}
`;

const HEAL_GLOW_VERT = /* glsl */ `
attribute vec3 aColor;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv;
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const HEAL_GLOW_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = smoothstep(1.0, 0.0, r);
  a = a * a * 0.30;
  // K510: gedeckter Farbtupfer auf dem Boden (Normal-Blending, kein
  // Aufsummieren ueber helle Laternenflaechen; nie heller als 60 % Laterne).
  gl_FragColor = vec4(min(vColor, vec3(0.34)), a);
}
`;

const FLASH_VERT = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const FLASH_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = smoothstep(1.0, 0.0, r);
  a = a * a * vAlpha * 0.50;
  vec3 col = vec3(0.95, 0.78, 0.42) * min(1.0, ${PICKUP_MAX_BRIGHTNESS.toFixed(2)});
  gl_FragColor = vec4(col * a, a);
}
`;

/** Allokationsfreier No-Op-Handler (Ring leeren ohne Verbrauch). */
const NOOP_HANDLER = { onSimEvent: () => {} };

/**
 * Minimale Ereignis-Quelle (K1, Lane m11-render3d-pickups-elite-bonus): die
 * Leseseite des SimEventRing-Vertrags (src/sim/events.ts) — count/peek/drain.
 * `SimEventRing` erfüllt sie strukturell; Tests/Probe können DEATH-aux-Szenarien
 * (Elite-Bit, Merge von m11-render3d-elite-death-aux) direkt über den Vertrag
 * füttern, ohne `pushDeath` (Fremd-Claim) zu erweitern. NUR LESEN: diese Ebene
 * schreibt nie in die Sim.
 */
export interface PickupEventSource {
  readonly count: number;
  peek(i: number): Readonly<SimEvent>;
  drain(handler: SimEventHandler): void;
}

// ── Layer ──────────────────────────────────────────────────────────────────

export interface PickupsLayerOptions {
  /** Seed der Pickup-Bindung (Default: PICKUP_BIND_SEED). */
  seed?: number;
  /** Tablet: realistische Atlas-Zellen (64 px) statt Pixel-Gems. */
  tablet?: boolean;
  /** Atlas-Textur (Node-Test injiziert hier eine neutrale Textur). */
  texture?: THREE.Texture;
  /** Boden-Höhe (Meter) — Default heightNearest (worldfield). */
  heightAt?: (x: number, z: number) => number;
}

/**
 * Pickup-Ebene: besitzt den echten Gem-Kern (`GemDirectorSoA`) und spiegelt
 * ihn in EIN InstancedMesh (1 Draw Call). Update-Pfad:
 * 1. `drainEvents(ring)` — DEATH → Drops (Reihenfolge/RNG wie Sim-Referenz),
 * 2. `stepSim(dt, playerXM, playerZM)` — Magnet/Sammel im Sim-Kern,
 * 3. `render(lantern, time)` — Mirror in Instanzen, `mesh.count` = aktiv.
 */
/** K510: Aufhebe-Flug (Splitter -> Figur) und Hand-Aufleuchten. */
export interface PickupFlight {
  x0: number; z0: number;
  x1: number; z1: number;
  t: number; dur: number;
  cell: number;
}
export interface PickupFlash {
  x: number; z: number;
  t: number; dur: number;
}
export const PICKUP_FLIGHT_CAPACITY = 32;
export const PICKUP_FLASH_CAPACITY = 16;
export const PICKUP_FLASH_DURATION_S = 0.18;
/** Handhoehe der Figur (Meter ueber Grund) fuer das Aufleuchten. */
export const PICKUP_HAND_HEIGHT_M = 1.0;

function pickupPhase(wx: number, wz: number): number {
  const h = Math.sin(wx * 12.9898 + wz * 78.233) * 43758.5453;
  return (h - Math.floor(h)) * Math.PI * 2;
}

/**
 * Pickup-Ebene: besitzt den echten Gem-Kern (`GemDirectorSoA`) und spiegelt
 * ihn in InstancedMeshes. Update-Pfad:
 * 1. `drainEvents(ring)` — DEATH → Drops, Haufen ab 12 Splittern zusammenfassen,
 * 2. `stepSim(dt, playerXM, playerZM)` — Magnet/Sammel im Sim-Kern + Flug,
 * 3. `render(lantern, time)` — Mirror in Instanzen, `mesh.count` = aktiv.
 */
export class PickupsLayer {
  /** Echter Sim-Kern (Drop/Merge/Magnet/Collect) — die Wahrheit dieser Ebene. */
  readonly director = new GemDirectorSoA();
  readonly mesh: THREE.InstancedMesh;
  /** K510: schwacher Bodenschein unter jedem Pickup (Radius 0,4 m). */
  readonly healGlowMesh: THREE.InstancedMesh;
  /** K510: Aufhebe-Flug (Bogen zur Figur) und kleines Hand-Aufleuchten. */
  readonly flightMesh: THREE.InstancedMesh;
  readonly flashMesh: THREE.InstancedMesh;
  /** Heiltrank-Pickups (K72; Sog/Sammeln über dieselbe Logik wie Gems). */
  readonly hearts: HeartSim[] = [];
  readonly flights: PickupFlight[] = [];
  readonly flashes: PickupFlash[] = [];

  private readonly eliteGems = new WeakSet<GemSim>();
  private readonly rng: SeededRng;
  private readonly tablet: boolean;
  private readonly heightAt: (x: number, z: number) => number;
  private readonly data: THREE.InstancedBufferAttribute;
  private readonly flightData: THREE.InstancedBufferAttribute;
  private readonly flashData: THREE.InstancedBufferAttribute;
  private readonly glowColors: THREE.InstancedBufferAttribute;
  private readonly collects: { value: number; size: GemSize }[] = [];
  private readonly preGems: GemSim[] = [];
  private readonly mat4 = new THREE.Matrix4();
  private readonly glowMat = new THREE.Matrix4();
  private readonly glowPos = new THREE.Vector3();
  private readonly glowScale = new THREE.Vector3();
  private readonly glowQ = new THREE.Quaternion();
  private readonly flashQ = new THREE.Quaternion();
  private readonly q = new THREE.Quaternion();
  private readonly faceQ = new THREE.Quaternion();
  private readonly spinQ = new THREE.Quaternion();
  private readonly instQ = new THREE.Quaternion();
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly flightQ = new THREE.Quaternion();
  private lastCamera: THREE.Camera | null = null;
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  /** Herz-Sammelkontingent (Telemetrie/Probe). */
  heartsCollected = 0;
  /** Anzahl in diesem Sim-Schritt gesammelter Gems+Herzen (Sammel-Ring). */
  lastCollectedCount = 0;
  /** Sog-Telemetrie (Probe/tests): Magnetradius in v1-Pixel. */
  lastMagnetRadiusPx = 0;
  /** Elite-Telemetrie (Probe/Tests): Elite-Kristalle im letzten render(). */
  lastEliteRendered = 0;
  /** Letzte Spielerposition in Metern (Ziel des Aufhebe-Bogens). */
  lastPlayerXM = 0;
  lastPlayerZM = 0;

  constructor(scene: THREE.Scene, opts: PickupsLayerOptions = {}) {
    this.rng = new SeededRng(opts.seed ?? PICKUP_BIND_SEED);
    this.tablet = opts.tablet === true;
    this.heightAt = opts.heightAt ?? heightNearest;

    const texture = opts.texture ?? (typeof document !== "undefined" ? makePickupAtlasTexture(opts.tablet === true) : new THREE.Texture());
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0); // Ursprung an der Basis (wie BillboardLayer)
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(PICKUP_INSTANCE_CAPACITY * 3), 3);
    geo.setAttribute("aData", this.data);

    const material = new THREE.ShaderMaterial({
      vertexShader: PICKUP_VERT,
      fragmentShader: PICKUP_FRAG,
      alphaToCoverage: true,
      uniforms: {
        uAtlas: { value: texture },
        uLantern: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        ...(this.tablet ? { uTablet: { value: 1 } } : {}),
      },
    });

    this.mesh = new THREE.InstancedMesh(geo, material, PICKUP_INSTANCE_CAPACITY);
    this.mesh.count = 0;
    this.mesh.name = "pickups";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);

    // K510: Bodenschein fuer ALLE Pickups (flach, additiv, schwach, 0,4 m).
    const glowGeo = new THREE.PlaneGeometry(PICKUP_GLOW_RADIUS_M * 2, PICKUP_GLOW_RADIUS_M * 2);
    glowGeo.rotateX(-Math.PI / 2);
    this.glowColors = new THREE.InstancedBufferAttribute(new Float32Array(PICKUP_INSTANCE_CAPACITY * 3), 3);
    glowGeo.setAttribute("aColor", this.glowColors);
    const glowMat = new THREE.ShaderMaterial({
      vertexShader: HEAL_GLOW_VERT,
      fragmentShader: HEAL_GLOW_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.healGlowMesh = new THREE.InstancedMesh(glowGeo, glowMat, PICKUP_INSTANCE_CAPACITY);
    this.healGlowMesh.name = "pickup-heal-glow";
    this.healGlowMesh.renderOrder = 1;
    this.healGlowMesh.frustumCulled = false;
    this.healGlowMesh.count = 0;
    scene.add(this.healGlowMesh);

    // K510: Aufhebe-Flug (gleicher Atlas/Shader wie die Pickups, eigener Puffer).
    const flightGeo = new THREE.PlaneGeometry(1, 1);
    flightGeo.translate(0, 0.5, 0);
    this.flightData = new THREE.InstancedBufferAttribute(new Float32Array(PICKUP_FLIGHT_CAPACITY * 3), 3);
    flightGeo.setAttribute("aData", this.flightData);
    this.flightMesh = new THREE.InstancedMesh(flightGeo, material, PICKUP_FLIGHT_CAPACITY);
    this.flightMesh.count = 0;
    this.flightMesh.name = "pickup-flights";
    this.flightMesh.frustumCulled = false;
    this.flightMesh.renderOrder = 3;
    scene.add(this.flightMesh);

    // K510: kleines Aufleuchten an der Hand.
    const flashGeo = new THREE.PlaneGeometry(1, 1);
    flashGeo.translate(0, 0.5, 0);
    this.flashData = new THREE.InstancedBufferAttribute(new Float32Array(PICKUP_FLASH_CAPACITY), 1);
    flashGeo.setAttribute("aAlpha", this.flashData);
    const flashMat = new THREE.ShaderMaterial({
      vertexShader: FLASH_VERT,
      fragmentShader: FLASH_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.flashMesh = new THREE.InstancedMesh(flashGeo, flashMat, PICKUP_FLASH_CAPACITY);
    this.flashMesh.count = 0;
    this.flashMesh.name = "pickup-flash";
    this.flashMesh.frustumCulled = false;
    this.flashMesh.renderOrder = 4;
    scene.add(this.flashMesh);

    const capture = (_r: unknown, _s: unknown, camera: THREE.Camera) => {
      this.lastCamera = camera;
    };
    this.mesh.onBeforeRender = capture as THREE.InstancedMesh["onBeforeRender"];
    this.flightMesh.onBeforeRender = capture as THREE.InstancedMesh["onBeforeRender"];
    this.flashMesh.onBeforeRender = capture as THREE.InstancedMesh["onBeforeRender"];

    this.pos.set(PARK_M, PARK_M, PARK_M);
    this.mat4.compose(this.pos, this.q, this.scale.set(0.001, 0.001, 0.001));
    for (let i = 0; i < PICKUP_INSTANCE_CAPACITY; i++) this.mesh.setMatrixAt(i, this.mat4);
    for (let i = 0; i < PICKUP_FLIGHT_CAPACITY; i++) this.flightMesh.setMatrixAt(i, this.mat4);
    for (let i = 0; i < PICKUP_FLASH_CAPACITY; i++) this.flashMesh.setMatrixAt(i, this.mat4);
    this.mesh.instanceMatrix.needsUpdate = true;

    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__lf3dPickups = {
        mesh: this.mesh,
        flightMesh: this.flightMesh,
        flashMesh: this.flashMesh,
        layer: this,
      };
    }
  }

  /** STRUKTUR L6: Pickups fuer einen Neustart leeren. */
  resetRun(): void {
    this.director.gems.length = 0;
    this.hearts.length = 0;
    this.flights.length = 0;
    this.flashes.length = 0;
    this.director.pendingXp = 0;
    for (const k of Object.keys(this.director.stats)) {
      (this.director.stats as unknown as Record<string, number>)[k] = 0;
    }
    this.heartsCollected = 0;
    this.lastCollectedCount = 0;
    this.healGlowMesh.count = 0;
    this.flightMesh.count = 0;
    this.flashMesh.count = 0;
  }

  /** Anzahl aktiver Pickups (Gems + Herzen) — = mesh.count nach render(). */
  get activeCount(): number {
    return this.director.gems.length + this.hearts.length;
  }

  /**
   * Ereignisse → Pickups an der Ereignis-SSOT (v1-Pixel). Danach werden
   * Haufen ab 12 Splittern in 1,5 m zu einem groesseren zusammengefasst.
   */
  drainEvents(ring: PickupEventSource): void {
    const n = ring.count;
    for (let i = 0; i < n; i++) {
      const e = ring.peek(i);
      if (e.kind === SIM_EVENT.DEATH) {
        const elite = e.aux === 1;
        const sizes = gemSizesForDeath(this.rng, elite);
        for (let s = 0; s < sizes.length; s++) {
          this.dropGem(e.x, e.y, sizes[s], elite && s > 0);
        }
      } else if (e.kind === SIM_EVENT.CHEST || e.kind === SIM_EVENT.BOSS) {
        this.dropHeart(e.x, e.y);
      }
    }
    ring.drain(NOOP_HANDLER);
    this.consolidatePiles();
  }

  /**
   * K510: ab 12 Splittern innerhalb 1,5 m wird ein Haufen zu EINEM groesseren
   * zusammengefasst; die XP-Summe bleibt exakt gleich (mergeGemValues, Rest in
   * pendingXp). Drop-/Sammel-Semantik des Sim-Kerns bleibt unberuehrt.
   */
  consolidatePiles(): number {
    const gems = this.director.gems;
    if (gems.length < PILE_MERGE_COUNT) return 0;
    const rPx = mToPx(PILE_MERGE_RADIUS_M);
    const r2 = rPx * rPx;
    let mergedGroups = 0;
    let changed = true;
    while (changed && gems.length >= PILE_MERGE_COUNT) {
      changed = false;
      for (let i = 0; i < gems.length && !changed; i++) {
        if (!gems[i].active) continue;
        const near: number[] = [i];
        for (let j = i + 1; j < gems.length && near.length < PILE_MERGE_COUNT; j++) {
          if (!gems[j].active) continue;
          const dx = gems[j].x - gems[i].x;
          const dy = gems[j].y - gems[i].y;
          if (dx * dx + dy * dy <= r2) near.push(j);
        }
        if (near.length < PILE_MERGE_COUNT) continue;
        const base = gems[i];
        let cx = base.x, cy = base.y;
        let sum = base.value;
        for (let k = 1; k < near.length; k++) {
          const g = gems[near[k]];
          cx += g.x;
          cy += g.y;
          sum += g.value;
        }
        // Summe kanonisch auf eine groessere Stufe (Rest-XP bleibt erhalten).
        const m = mergeGemValues(sum, 0);
        this.director.pendingXp += m.credited;
        this.director.stats.mergedGems += near.length - 1;
        this.director.stats.mergedXp += m.credited;
        base.x = cx / near.length;
        base.y = cy / near.length;
        base.value = m.value;
        base.size = m.size;
        base.vx = 0;
        base.vy = 0;
        base.age = 0;
        base.active = true;
        for (let k = near.length - 1; k >= 1; k--) {
          const idx = near[k];
          this.eliteGems.delete(gems[idx]);
          gems.splice(idx, 1);
        }
        mergedGroups++;
        changed = true;
      }
    }
    return mergedGroups;
  }

  private dropGem(x: number, y: number, size: GemSize, elite: boolean): void {
    const gems = this.director.gems;
    const before = gems.length;
    this.director.drop(x, y, size, this.rng);
    if (gems.length > before) {
      if (elite) this.eliteGems.add(gems[gems.length - 1]);
    } else if (gems.length > 0) {
      this.eliteGems.delete(gems[gems.length - 1]);
    }
  }

  /**
   * Heil-Objekt ablegen (v1-Pixel). K72: hoechstens MAX_VISIBLE_HEARTS (6)
   * gleichzeitig; darueber wird der aelteste Slot verdraengt.
   */
  dropHeart(x: number, y: number): void {
    if (this.director.gems.length + this.hearts.length >= PICKUP_INSTANCE_CAPACITY) return;
    if (this.hearts.length >= MAX_VISIBLE_HEARTS) this.hearts.shift();
    this.hearts.push({ x, y, age: 0 });
  }

  private spawnFlight(xpx: number, ypx: number, cell: number): void {
    if (this.flights.length >= PICKUP_FLIGHT_CAPACITY) this.flights.shift();
    this.flights.push({
      x0: pxToM(xpx),
      z0: pxToM(ypx),
      x1: this.lastPlayerXM,
      z1: this.lastPlayerZM,
      t: 0,
      dur: PICKUP_FLIGHT_DURATION_S,
      cell,
    });
  }

  private spawnFlash(x: number, z: number): void {
    if (this.flashes.length >= PICKUP_FLASH_CAPACITY) this.flashes.shift();
    this.flashes.push({ x, z, t: 0, dur: PICKUP_FLASH_DURATION_S });
  }

  /**
   * EIN Sim-Schritt (60 Hz): Herz-Alter + Sog + Sammel, dann der echte
   * `GemDirectorSoA.step`. Gesammelte Splitter fliegen im Bogen zur Figur
   * (0,25-0,35 s), am Ende leuchtet es kurz an der Hand auf.
   */
  stepSim(dt: number, playerXM: number, playerZM: number): void {
    const px = mToPx(playerXM);
    const py = mToPx(playerZM);
    this.lastPlayerXM = playerXM;
    this.lastPlayerZM = playerZM;
    this.lastMagnetRadiusPx = magnetRadiusFor(PLAYER_BASE_PICKUP_RADIUS, this.director.gems.length);
    const magnetRadius = this.lastMagnetRadiusPx;
    const magnetStep = magnetRadius > 0 ? (magnetRadius / GEM_MAGNET_DURATION_S) * dt : 0;
    let heartsThisStep = 0;
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.age += dt;
      const dx = px - h.x;
      const dy = py - h.y;
      const dist = Math.hypot(dx, dy);
      if (magnetStep > 0 && dist > 0 && dist <= magnetRadius + 1e-6) {
        const move = Math.min(dist, magnetStep);
        h.x += (dx / dist) * move;
        h.y += (dy / dist) * move;
      }
      if (dist < GEM_COLLECT_DIST_PX) {
        this.hearts.splice(i, 1);
        this.heartsCollected += 1;
        heartsThisStep += 1;
        this.spawnFlight(h.x, h.y, PICKUP_CELL_HEART);
      }
    }
    this.collects.length = 0;
    this.preGems.length = 0;
    for (const g of this.director.gems) this.preGems.push(g);
    this.director.step(dt, px, py, PLAYER_BASE_PICKUP_RADIUS, this.collects);
    for (const g of this.preGems) {
      if (this.director.gems.indexOf(g) < 0 && g.age < 89) {
        const cell = this.eliteGems.has(g) ? PICKUP_CELL_ELITE : PICKUP_CELL_GEM[g.size];
        this.spawnFlight(g.x, g.y, cell);
      }
    }
    this.lastCollectedCount = this.collects.length + heartsThisStep;

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t >= f.dur) this.flashes.splice(i, 1);
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.t += dt;
      if (f.t >= f.dur) {
        this.spawnFlash(f.x1, f.z1);
        this.flights.splice(i, 1);
      }
    }
  }

  /**
   * Pro Frame: Pickups (Basis + Bob 5 cm + langsames Drehen), Bodenschein,
   * Aufhebe-Flug und Hand-Aufleuchten in Instanzen spiegeln.
   */
  render(lantern: THREE.Vector3, time: number, camera?: THREE.Camera): void {
    const cam = camera ?? this.lastCamera;
    const face = cam ? this.faceQ.copy(cam.quaternion) : this.q;
    const mat = this.mesh.material as THREE.ShaderMaterial;
    (mat.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
    mat.uniforms.uTime.value = time;

    const gems: readonly GemSim[] = this.director.gems;
    const hearts = this.hearts;
    const total = Math.min(gems.length + hearts.length, PICKUP_INSTANCE_CAPACITY);
    const d = this.data.array as Float32Array;
    const gcol = this.glowColors.array as Float32Array;
    let eliteRendered = 0;

    for (let i = 0; i < total; i++) {
      const heart = i < hearts.length;
      const gemIdx = i - hearts.length;
      const gx = heart ? hearts[i].x : gems[gemIdx].x;
      const gy = heart ? hearts[i].y : gems[gemIdx].y;
      const elite = !heart && this.eliteGems.has(gems[gemIdx]);
      if (elite) eliteRendered++;
      const cell = heart
        ? PICKUP_CELL_HEART
        : elite
          ? PICKUP_CELL_ELITE
          : PICKUP_CELL_GEM[gems[gemIdx].size];
      const wx = pxToM(gx);
      const wz = pxToM(gy);
      const gy0 = this.heightAt(wx, wz);
      const phase = pickupPhase(wx, wz);
      const bob = Math.sin(time * 2.0 + phase) * (PICKUP_BOB_RANGE_M * 0.5);
      const spin = time * PICKUP_SPIN_RAD_S;
      this.instQ.copy(face).multiply(this.spinQ.setFromAxisAngle(this.zAxis, spin));
      const h = pickupHeightM(cell);
      this.pos.set(wx, gy0 + PICKUP_HOVER_BASE_M + bob, wz);
      this.scale.set(h, h, h);
      this.mat4.compose(this.pos, this.instQ, this.scale);
      this.mesh.setMatrixAt(i, this.mat4);
      d[i * 3] = cell;
      d[i * 3 + 1] = 0;
      d[i * 3 + 2] = 0;

      // Bodenschein: Radius 0,4 m, gedeckte Farbe je Art.
      this.glowPos.set(wx, gy0 + 0.02, wz);
      this.glowScale.set(1, 1, 1);
      this.glowMat.compose(this.glowPos, this.glowQ, this.glowScale);
      this.healGlowMesh.setMatrixAt(i, this.glowMat);
      if (cell === PICKUP_CELL_HEART) {
        gcol[i * 3] = 0.55; gcol[i * 3 + 1] = 0.08; gcol[i * 3 + 2] = 0.06;
      } else if (cell === PICKUP_CELL_ELITE) {
        gcol[i * 3] = 0.42; gcol[i * 3 + 1] = 0.32; gcol[i * 3 + 2] = 0.14;
      } else {
        const k = cell === 2 ? 1.0 : cell === 1 ? 0.82 : 0.66;
        gcol[i * 3] = 0.16 * k; gcol[i * 3 + 1] = 0.22 * k; gcol[i * 3 + 2] = 0.30 * k;
      }
    }
    this.lastEliteRendered = eliteRendered;

    this.pos.set(PARK_M, PARK_M, PARK_M);
    this.mat4.compose(this.pos, this.q, this.scale.set(0.001, 0.001, 0.001));
    for (let i = total; i < PICKUP_INSTANCE_CAPACITY; i++) this.mesh.setMatrixAt(i, this.mat4);
    this.mesh.count = total;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;

    this.healGlowMesh.count = total;
    this.healGlowMesh.instanceMatrix.needsUpdate = true;
    this.glowColors.needsUpdate = true;

    // K510: Aufhebe-Flug im Bogen zur Figur.
    const fd = this.flightData.array as Float32Array;
    for (let i = 0; i < this.flights.length; i++) {
      const f = this.flights[i];
      const u = Math.min(1, Math.max(0, f.t / f.dur));
      const x = f.x0 + (f.x1 - f.x0) * u;
      const z = f.z0 + (f.z1 - f.z0) * u;
      const y0 = this.heightAt(f.x0, f.z0) + PICKUP_HOVER_BASE_M;
      const y1 = this.heightAt(f.x1, f.z1) + PICKUP_HAND_HEIGHT_M;
      const y = y0 + (y1 - y0) * u + 4 * PICKUP_FLIGHT_ARC_M * u * (1 - u);
      const h = pickupHeightM(f.cell) * (1 - 0.25 * u);
      this.instQ.copy(face).multiply(this.spinQ.setFromAxisAngle(this.zAxis, time * 3.0 + u * 6.0));
      this.pos.set(x, y, z);
      this.scale.set(h, h, h);
      this.mat4.compose(this.pos, this.instQ, this.scale);
      this.flightMesh.setMatrixAt(i, this.mat4);
      fd[i * 3] = f.cell;
      fd[i * 3 + 1] = 0;
      fd[i * 3 + 2] = 0;
    }
    for (let i = this.flights.length; i < PICKUP_FLIGHT_CAPACITY; i++) this.flightMesh.setMatrixAt(i, this.mat4);
    this.flightMesh.count = this.flights.length;
    this.flightMesh.instanceMatrix.needsUpdate = true;
    this.flightData.needsUpdate = true;

    // K510: kleines Aufleuchten an der Hand.
    const fla = this.flashData.array as Float32Array;
    for (let i = 0; i < this.flashes.length; i++) {
      const fl = this.flashes[i];
      const u = Math.min(1, Math.max(0, fl.t / fl.dur));
      const s = 0.16 + 0.22 * u;
      this.flashQ.copy(face);
      this.pos.set(fl.x, this.heightAt(fl.x, fl.z) + PICKUP_HAND_HEIGHT_M, fl.z);
      this.scale.set(s, s, s);
      this.mat4.compose(this.pos, this.flashQ, this.scale);
      this.flashMesh.setMatrixAt(i, this.mat4);
      fla[i] = Math.max(0, 1 - u);
    }
    for (let i = this.flashes.length; i < PICKUP_FLASH_CAPACITY; i++) this.flashMesh.setMatrixAt(i, this.mat4);
    this.flashMesh.count = this.flashes.length;
    this.flashMesh.instanceMatrix.needsUpdate = true;
    this.flashData.needsUpdate = true;
  }
}
