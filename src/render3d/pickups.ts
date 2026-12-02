/**
 * Lane m11-render3d-pickups-gems-bind (K2/K3/K4): Pickup-Layer — Gem-XP +
 * Lanternen-Herz als instanzierte Billboard-Ebene an der ECHTEN Sim.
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
 * large, scaleM 0.78/1.0/1.45) + lantern-heart.json (heightM 0.6) — ?raw wie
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
const HEART_RECIPE = JSON.parse(heartRecipeRaw) as {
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

/** Welthöhe (Meter) je Atlas-Zelle — Rezept heightM · scaleM. */
const GEM_HEIGHT_M = GEM_RECIPE.stages.map((s) => 0.55 * s.scaleM); // 0.429 / 0.55 / 0.7975
/**
 * Elite-Kristall: sichtbarer KÖRPER = 2× der Körper des großen Standard-Gems
 * (art-director-Abnahme K4: bei Zellhöhe 1.595 m las sich der Kristall
 * ~4–5× statt 2× — die Elite-Zelle enthält 21 Körper-Texelreihen gegenüber
 * 11 beim Standard-Gem, 2× Zellhöhe hätte den Körper 3,8× gemacht).
 * Zellhöhe so, dass gilt: h · 21/32 = 2 · (0.7975 · 11/32)
 * → h = 2 · 0.7975 · 11/21 ≈ 0.8355 m. Texel-Korn ≈ Standard-Gems
 * (0.0261 m vs. 0.0249 m Texelhöhe) — einheitliches Bildraster; der Glow-Halo
 * liegt in derselben Zelle.
 */
export const ELITE_GEM_HEIGHT_M = (2 * 0.7975 * 11) / 21; // ≈ 0.8355
/**
 * Herz: Rezept heightM 0.6, renderseitig auf 0.9 angehoben (art-director
 * Muss, Runde 2: Herz muss im Chaos-Feld 1,5× das große Gem erreichen bzw.
 * vom karmesinen Gem trennbar sein — Abweichung dokumentiert, Rezept-Anpassung
 * als Bedarf bei m11-pickups-recipes gemeldet).
 */
const HEART_HEIGHT_M = 0.9;
export function pickupHeightM(cell: number): number {
  if (cell <= PICKUP_CELL_GEM.large) return GEM_HEIGHT_M[cell];
  if (cell === PICKUP_CELL_ELITE) return ELITE_GEM_HEIGHT_M;
  return HEART_HEIGHT_M;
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
  const P = (x: number, y: number, c: number) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(ox + x, y, 1, 1);
  };
  // Breitenprofil der Doppel-Pyramide (y 0..10, Mitte y=5, Spitzen 1 px).
  const widths = [1, 3, 5, 7, 9, 11, 9, 7, 5, 3, 1];
  const top = 8; // Körper beginnt unter dem Sparkle-Freiraum (Zelle 32²)
  for (let y = 0; y < widths.length; y++) {
    const w = widths[y];
    const x0 = Math.floor((16 - w) / 2);
    const mid = y <= 5;
    for (let x = 0; x < w; x++) {
      // Toon 3 Stufen: obere linke Hälfte hell, unterer rechter Keil Schatten,
      // untere Spitze dunkel — kleine Stufe liest sich so dreistufig, nicht flach.
      let c = body;
      if (mid && x < w * 0.4) c = light;
      if (!mid && x >= w * 0.45) c = shade;
      if (y >= widths.length - 3 && x >= w * 0.2) c = shade;
      if (y === widths.length - 1) c = shade;
      P(x0 + x, top + y, c);
    }
  }
  // Sparkle (emissive Sliver on the front, Rezept Muss): GENAU 1 px nahe der
  // Achse; Blinken steuert der Shader (uTime, ~30 % duty, phase-versetzt).
  P(8, 5, sparkle);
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
  // Breitenprofil der Doppel-Pyramide, 21 Texel Körperhöhe (y 0..20, Mitte 10).
  const widths = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
  const top = 5;
  for (let y = 0; y < widths.length; y++) {
    const w = widths[y];
    const x0 = Math.floor((16 - w) / 2) + 8; // Zelle 32²: Mitte bei x=16
    const mid = y <= 10;
    for (let x = 0; x < w; x++) {
      // Gold-dominant (Sichtbefund 1. Runde: eine flächige Schattenhälfte
      // las den Kristall wie ZWEI Gems wirken): Glow-Facette oben links,
      // Flame nur als schmale untere rechte Kante, Spitze emberOrange.
      let c: number = body;
      if (mid && x < w * 0.35) c = light;
      if (!mid && x >= w * 0.65) c = shade;
      if (y >= widths.length - 2) c = deep;
      P(x0 + x, top + y, c);
    }
  }
  // Sparkle: genau 1 px nahe der Achse (Blinken im Shader, ~30 % duty).
  P(16, 9, sparkle);
  // Glow-Halo: ENGER Ring, 1-px-Elemente DIREKT anliegend am Kern
  // (art-director K4: losgelöste Blöcke wirkten klebrig/blockig) — Kappe über
  // der Spitze, seitliche Glints an der breitesten Stelle, Glut unter der
  // Spitze. Körperachse x=15, breiteste Reihe y=10 spannt 5..25.
  P(15, top - 2, halo, 1);
  P(14, top - 1, halo, 3);
  P(4, top + 10, halo, 1); // linke Kante, anliegend
  P(26, top + 10, halo, 1); // rechte Kante, anliegend
  P(9, top + 15, halo, 1); // anliegend (Körper 10..20)
  P(21, top + 15, halo, 1);
  P(14, top + 21, halo, 2); // Glut direkt unter der Spitze
}

/**
 * Herz-Laternchen (lantern-heart.json): **2 Lappen + Kerbe + Spitze** als
 * lesbare Herz-Silhouette, 1-px-Glow-Halo anliegend, kleine Laternen-Fassung.
 *
 * Umzeichnung (Lane m11-render3d-pickups-herz-optik, AD-Befund #34235 "liest
 * bei 3× als Zwiebel/Laterne"): der alte Körper war eine Breitenleiter
 * (6/8/10 px) mit einer 8-Texel-flameBright-Leiste quer über die Lappen und
 * einem 4-px-Bodenband — Deckel und Ring fraßen Lappen und Spitze. Jetzt:
 * - Silhouette als explizite Spans je Reihe (12 Texel breit, 14 hoch):
 *   Lappenspitzen y0 (Kerbe x5..6, 2 Texel breit), volle Breite y2..7,
 *   Taper y8..13 auf einen 2-Texel-Punkt → Umriss = Herz, nicht Zwiebel.
 * - 3 Toon-Stufen im Körper: hotRed oben links (Licht), crimson Grundton,
 *   blood rechts/unten (Schatten) + emberOrange als 1-Texel-Streiflicht auf
 *   der unteren linken Flanke (warmes Glas, kein Fleck in der Mitte).
 * - Deckel: EINE Zeile flameBright (2 Texel) als Laternenflamme IN der Kerbe
 *   (≤2,5 Texel, keine Leiste) — Boden bleibt ohne Flammenband, die Spitze
 *   ist der dunkelste Punkt (unterste Silhouetten-Zeile 2 Texel).
 * - Rim-Glint lanternWhite NUR auf dem Körper (1 Texel, oben links), Halo als
 *   generierter 1-px-Ring um die ECHTE Silhouette — Kerbe (Konkavität) wird
 *   nicht gefüllt, kein freistehender Halo-Block (AD-Befund 3: 5 Blöcke).
 * Zellgeometrie unverändert: Fenster x 0..15 (ox = 96 bei Cell 3), y 5..18.
 */
function drawHeart(ctx: CanvasRenderingContext2D, ox: number): void {
  const body = C.crimson; // Herz-Körper (Mittelstufe)
  const hot = C.hotRed; // heisse Kante/Highlight (Licht oben links)
  const mid = C.emberOrange; // warme Mittelstufe (Glas/Mittelkeil)
  const dark = C.blood; // Schattenstufe (rechts/unten)
  const glow = fxLightIndex("glow"); // Laternen-Kern/Glasring (emissive) — FX_LIGHT
  const flame = fxLightIndex("flameBright"); // Laternenflamme in der Kerbe — FX_LIGHT
  const white = fxLightIndex("lanternWhite"); // Rim-Glints — FX_LIGHT
  const P = (x: number, y: number, c: number, w = 1) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(ox + x, y, w, 1);
  };
  const top = 5;
  // Spans je Körperreihe (lokal x 0..11, y 0..13); Kerbe = Lücke x5..6 in y0..y2
  // (3 Texel tief, K1/AD-Befund 1), Schulterlinie = erste vollbreite Zeile y3.
  const shape: readonly (readonly (readonly [number, number])[])[] = [
    [[2, 4], [7, 9]], // y0  Lappenspitzen (gerundet, 3 Texel)
    [[1, 4], [7, 10]], // y1  Lappen breiter
    [[0, 4], [7, 11]], // y2  dritte Kerbenzeile (Lücke bleibt offen)
    [[0, 11]], // y3  Schulterlinie (Kerbe zu)
    [[0, 11]], // y4
    [[0, 11]], // y5
    [[0, 11]], // y6
    [[0, 11]], // y7
    [[1, 10]], // y8  Taper
    [[1, 10]], // y9
    [[2, 9]], // y10
    [[3, 8]], // y11
    [[4, 7]], // y12
    [[5, 6]], // y13 Spitze (2 Texel, dunkelster Punkt)
  ];
  const X0 = 2; // Zellfenster x 0..15: Körper x 2..13 (Halo 1..14), mittig
  const filled = new Set<string>();
  const bodyPx = new Set<string>();
  const minX = new Map<number, number>();
  const maxX = new Map<number, number>();
  for (let y = 0; y < shape.length; y++) {
    for (const [a, b] of shape[y]) {
      for (let x = a; x <= b; x++) {
        let c: number = body;
        // 3 Toon-Stufen (Licht / Grund / Schatten) + warme Mittelstufe unten.
        // Schattenkante folgt der SILHOUETTE (rowEnd-1), nicht einer geraden
        // Senkrechten (AD-R1: 3-Texel-Platte wirkte wie ein Fremdkörper).
        const rowEnd = Math.max(...shape[y].map((sp) => sp[1]));
        const rowStart = Math.min(...shape[y].map((sp) => sp[0]));
        // Warmes Streiflicht als 1-Texel-Kante auf der unteren LINKEN Flanke
        // (Glas von innen beleuchtet) — der frühere 2×2-Glasblock im Zentrum
        // las im 3D-Render als brauner Fleck/Fremdkoerper auf dem Herzen.
        if (y >= 9 && x === rowStart) c = mid;
        // Rechtes Schattenband: 2 Texel in der oberen Hälfte, ab y7 als
        // 1-Texel-Stufe (K3/AD-Befund 3: die gerade 2-Texel-Spalte las als
        // aufgeklebte Platte; die Stufe folgt der Lichtrichtung).
        const darkW = y <= 6 ? 2 : 1;
        if (x > rowEnd - darkW || y >= 12) c = dark;
        // Lichtkante oben links, mit 1-Texel-Stufe in die Schulterzeile y3
        // hinein (K3/AD-Befund 3: hotRed-Bereich 1–2 Texel größer).
        if ((y <= 2 && x <= rowStart + 2) || (y === 3 && x <= rowStart + 1)) c = hot;
        // Schattenkante INNERHALB des Körpers (K2 + AD-Restpunkt 1): das letzte
        // Körper-Texel der unteren Schattenzeilen wird `emberShadow`, der
        // Halo-Ring bleibt rundum `glow`. Vorher lag `emberShadow` im Ring und
        // renderte mit #080101 dunkler als der Hintergrund (#0A0E16) — an der
        // breitesten rechten Stelle war die Kontur weg ("Biss in den Ring").
        if (y >= 9 && y <= 13 && x === rowEnd) c = C.emberShadow;
        P(X0 + x, top + y, c);
        filled.add(`${X0 + x},${top + y}`);
        bodyPx.add(`${X0 + x},${top + y}`);
        const ax = X0 + x;
        minX.set(top + y, Math.min(minX.get(top + y) ?? ax, ax));
        maxX.set(top + y, Math.max(maxX.get(top + y) ?? ax, ax));
      }
    }
  }
  // Rim-Glint: 1 Texel lanternWhite auf dem Licht-Lappen (oben links) — bleibt
  // durch die Shader-Ausnahme fuer Zelle 3 stehen (vorher Sparkle-Discard).
  // Kein Innen-Highlight mehr: die 2 diagonalen glow-Texel lasen im 3D-Render
  // als zwei freistehende gelbe Bloecke ("Konfetti") im Koerper; das warme
  // Licht kommt jetzt aus Flamme (Kerbe) + Halo.
  P(X0 + 2, top + 1, white);
  // Laternenflamme: 1 Texel flameBright am GRUND der 3 Zeilen tiefen Kerbe —
  // die frühere 2×1-Leiste auf Lappenhöhe las bei 3× wie ein Apfelstiel
  // (AD-Befund 1).
  P(X0 + 5, top + 2, flame);
  // Glow-Halo: genau 1 Texel ANLIEGEND an die echte Silhouette. Konkavitäten
  // (Kerbe) werden nicht gefüllt — dort liegt kein Halo-Pixel zwischen Körper.
  const halo = new Set<string>();
  for (const key of bodyPx) {
    const [fx, fy] = key.split(",").map(Number);
    for (const [nx, ny] of [[fx + 1, fy], [fx - 1, fy], [fx, fy + 1], [fx, fy - 1]]) {
      if (nx < 0 || nx > 15 || ny < 0) continue;
      const nk = `${nx},${ny}`;
      if (filled.has(nk) || halo.has(nk)) continue;
      const lo = minX.get(ny);
      const hi = maxX.get(ny);
      if (lo !== undefined && hi !== undefined && nx >= lo && nx <= hi) continue; // Kerbe
      halo.add(nk);
    }
  }
  for (const key of halo) {
    const [x, y] = key.split(",").map(Number);
    // K2 (#34939): der Ring ist rundum `glow`; die Schattenseite wird über die
    // Körperkante (emberShadow, s.o.) dunkel — der frühere `flame`-Ring war
    // eine warme Kante auf der Schattenseite (#F73204). AD-Restpunkt 1 der
    // Abnahme: `emberShadow` im RING verschluckte die Kontur (dunkler als der
    // Hintergrund), deshalb sitzt die dunkle Naht jetzt im Körper.
    P(x, y, glow);
  }
}

/**
 * Pickup-Atlas: 1 Reihe × 5 Zellen (klein/medium/large/Herz/Elite), 32² je Zelle,
 * Palette ausschließlich aus src/palette.ts (Rezept-Farbenrollen gem-xp/
 * lantern-heart). Browser-Pfad (Probe/Entry) — im Node-Test wird stattdessen
 * eine neutrale Textur injiziert (Konstruktor-Option `texture`).
 */
export function makePickupAtlasTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = PICKUP_CELL * PICKUP_CELLS;
  canvas.height = PICKUP_CELL;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  // klein: bone/boneLight + candleWhite-Sparkle (Rezept Stufe 1)
  drawGem(ctx, 0, C.bone, C.boneLight, C.fogBlue, fxLightIndex("candleWhite"));
  // medium: amber + lantern-Glanz + lanternWhite-Sparkle (Stufe 2)
  drawGem(ctx, 32, C.amber, C.lantern, C.flame, fxLightIndex("lanternWhite"));
  // large: crimson + hotRed-Kante + candleWhite-Sparkle (Stufe 3)
  drawGem(ctx, 64, C.crimson, C.hotRed, C.blood, fxLightIndex("candleWhite"));
  drawHeart(ctx, 96);
  // Elite-Bonus (K2): Lantern-Gold + Glow-Halo, ~2× Körperdetail der Gems.
  drawEliteGem(ctx, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false; // wie Billboard-Atlas: Canvas-Zeile 0 ist v=0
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
varying vec2 vUv;
varying vec3 vData;
varying vec3 vWorld;

void main() {
  float cell = vData.x;
  // flipY=false → Canvas-Zeile 0 ist v=0; Plane-v=0 ist UNTEN → v kippen.
  vec4 c = texture2D(uAtlas, vec2((cell + vUv.x) / ${PICKUP_CELLS}.0, 1.0 - vUv.y));
  // Sparkle-Disziplin (art-director R2): Weiß-Sparkles blinken phase-versetzt,
  // ~30 % duty — das Feld wirkt nicht wie Einzelpixel-Konfetti.
  float sparkle = step(0.94, c.r) * step(0.8, c.b);
  float blink = step(0.7, fract(uTime * 1.5 + vWorld.x * 3.7 + vWorld.z * 2.9));
  // Nur die GEM-Zellen (0..2, 4) blinken. Die Herz-Zelle (3) traegt einen
  // STEHENDEN Rim-Glint (lanternWhite, r=1.0/b=0.90) — unter der Sparkle-Regel
  // wurde er in ~70 % der Frames verworfen und las als 1-Texel-LOCH im linken
  // Lappen (Sichtbefund der K3-Abnahme-Crops 0/45/90 Grad).
  if (cell != ${PICKUP_CELL_HEART}.0 && sparkle > 0.5 && blink < 0.5) discard;
  if (c.a < 0.5) discard; // Alpha-Test, kein Blending

  // Toon-Licht 3 Stufen aus Mond-Basis + Laterne-Distanz (wie billboards.ts:
  // Mond-Basis 0.55, damit Stufe 1/3 Navy nicht zu Schwarz kollabiert).
  vec3 d = uLantern - vWorld;
  float dist = length(d);
  float lantern = max(0.0, 1.0 - dist / 12.0) * 0.9;
  float light = 0.55 + lantern;
  light = floor(light * 3.0 + 0.5) / 3.0;
  vec3 tint = mix(vec3(0.85, 0.95, 1.1), vec3(1.15, 1.0, 0.8), clamp(lantern * 1.4, 0.0, 1.0));
  // Emissive Anteile (Glasring/Glow-Halo: helle Nicht-Weiß-Pixel) ungedimmt.
  float emis = step(0.9, max(c.r, max(c.g, c.b)));
  light = max(light, emis);
  gl_FragColor = vec4(pow(c.rgb, vec3(2.2)) * light * tint, 1.0);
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
export class PickupsLayer {
  /** Echter Sim-Kern (Drop/Merge/Magnet/Collect) — die Wahrheit dieser Ebene. */
  readonly director = new GemDirectorSoA();
  readonly mesh: THREE.InstancedMesh;
  /** Herz-Pickups (Sog über dieselbe Logik wie Gems, Sammeln auf Distanz). */
  readonly hearts: HeartSim[] = [];

  /**
   * Elite-Kennzeichnung (K1/K2, nur Render-Dekoration): Gem-Objekte, die als
   * Elite-Bonus (DEATH aux === 1) gedroppt wurden → eigene Atlas-Zelle + Skala.
   * WeakSet: collected/merge entfernte Objekte verfallen automatisch; der
   * Merge-Pfad von `dropGem` löscht die Markierung beim Slot-Recycling.
   */
  private readonly eliteGems = new WeakSet<GemSim>();

  private readonly rng: SeededRng;
  private readonly heightAt: (x: number, z: number) => number;
  private readonly data: THREE.InstancedBufferAttribute;
  private readonly collects: { value: number; size: GemSize }[] = [];
  private readonly mat4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  /**
   * Kamera-Facing-Quaternion (K1/K2, Lane m11-render3d-pickups-kamerafacing):
   * Scratch, je render() einmal aus der Kamera kopiert — Instanz-Quaternion =
   * Kamera-Quaternion (Muster powerups.ts K2, Vorbild
   * m11-render3d-powerups-popring).
   */
  private readonly faceQ = new THREE.Quaternion();
  /**
   * Kamera der letzten echten Renderung (`mesh.onBeforeRender`, Muster
   * billboards.ts "Muss 4"). Nötig, weil `main.ts` (fremder Claim)
   * `render(lantern, time)` OHNE Kamera-Argument aufruft: der Layer erfasst
   * die Kamera selbst, ein Frame verzögert (bei stehender Kamera exakt).
   */
  private lastCamera: THREE.Camera | null = null;
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  /** Herz-Sammelkontingent (Telemetrie/Probe). */
  heartsCollected = 0;
  /**
   * Sog-Telemetrie (Probe/tests): Magnetradius in v1-Pixel, wie ihn der
   * Sim-Kern im LETZTEN stepSim angewandt hat (2,2 × Pickup-Radius, +50 %
   * bei vollem Feld). Reine Lesegröße — kein Verhaltens-Hebel.
   */
  lastMagnetRadiusPx = 0;
  /**
   * Elite-Telemetrie (Probe/Tests): Anzahl gemappter Elite-Kristalle im
   * LETZTEN render() (Sicht-Dekoration, kein Verhaltens-Hebel).
   */
  lastEliteRendered = 0;

  constructor(scene: THREE.Scene, opts: PickupsLayerOptions = {}) {
    this.rng = new SeededRng(opts.seed ?? PICKUP_BIND_SEED);
    this.heightAt = opts.heightAt ?? heightNearest;

    const texture = opts.texture ?? (typeof document !== "undefined" ? makePickupAtlasTexture() : new THREE.Texture());
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0); // Ursprung an der Basis (wie BillboardLayer)
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(PICKUP_INSTANCE_CAPACITY * 3), 3);
    geo.setAttribute("aData", this.data);

    const material = new THREE.ShaderMaterial({
      vertexShader: PICKUP_VERT,
      fragmentShader: PICKUP_FRAG,
      uniforms: {
        uAtlas: { value: texture },
        uLantern: { value: new THREE.Vector3() },
        uTime: { value: 0 },
      },
    });

    this.mesh = new THREE.InstancedMesh(geo, material, PICKUP_INSTANCE_CAPACITY);
    this.mesh.count = 0; // bis zum ersten render() nichts zeichnen
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);

    // Kamera-Erfassung für das Kamera-Facing (K1/K2): der Aufrufer main.ts
    // übergibt keine Kamera (fremder Claim) — die Kamera der echten Renderung
    // wird hier mitgelesen (Muster billboards.ts Muss 4, kein Alloc im Frame).
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
      this.lastCamera = camera as THREE.Camera;
    };

    // Alle Slots initial parken (kein Geister-Render, Muster simSource.ts).
    this.pos.set(PARK_M, PARK_M, PARK_M);
    this.mat4.compose(this.pos, this.q, this.scale.set(0.001, 0.001, 0.001));
    for (let i = 0; i < PICKUP_INSTANCE_CAPACITY; i++) this.mesh.setMatrixAt(i, this.mat4);
    this.mesh.instanceMatrix.needsUpdate = true;

    // Probe-/Verify-Hook
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__lf3dPickups = {
        mesh: this.mesh,
        layer: this,
      };
    }
  }

  /** Anzahl aktiver Pickups (Gems + Herzen) — = mesh.count nach render(). */
  get activeCount(): number {
    return this.director.gems.length + this.hearts.length;
  }

  /**
   * Ereignisse → Pickups an der Ereignis-SSOT (v1-Pixel):
   * - DEATH → Gem-Drops (Sim-Referenz-Reihenfolge: `gemSizesForDeath` zuerst,
   *   dann `drop` je Größe — ein Wurf je Drop). K1 (diese Lane): das DEATH-aux
   *   (Merge m11-render3d-elite-death-aux) wird NUR LESEND konsumiert —
   *   aux === 1 → Elite → `gemSizesForDeath(rng, true)` = 1 gewürfelter
   *   Kristall + 2 große Elite-Kristalle. Ohne aux-Bit (vor dem Merge):
   *   Verhalten bitgleich zur gems-bind-Lane (`elite = false`).
   * - CHEST (Truhe geöffnet, Position = Truhen-Mitte) → genau 1 Herz
   *   (m11-render3d-pickups-herz-producer K2, v1: Herz-Spawn über Truhe/Boss).
   * - BOSS (Boss gespawnt, Position = Spawnposition) → genau 1 Herz (kein
   *   BOSS-TOD-Event im Vertrag). dropHeart konsumiert KEIN RNG → Gem-
   *   Reihenfolge und Determinismus bleiben bitgleich; Kapazitäts-Grenze wie
   *   beim Direktaufruf.
   */
  drainEvents(ring: PickupEventSource): void {
    const n = ring.count;
    for (let i = 0; i < n; i++) {
      const e = ring.peek(i);
      if (e.kind === SIM_EVENT.DEATH) {
        const elite = e.aux === 1;
        const sizes = gemSizesForDeath(this.rng, elite);
        // Nur die 2 GARANTIERTEN großen Kristalle tragen den Elite-Look
        // (K2); der gewürfelte Kristall bleibt ein Standard-Gem.
        for (let s = 0; s < sizes.length; s++) {
          this.dropGem(e.x, e.y, sizes[s], elite && s > 0);
        }
      } else if (e.kind === SIM_EVENT.CHEST || e.kind === SIM_EVENT.BOSS) {
        this.dropHeart(e.x, e.y);
      }
    }
    ring.drain(NOOP_HANDLER);
  }

  /**
   * EIN Gem-Drop über den ECHTEN Sim-Kern (K2): `director.drop` bleibt
   * unverändert (Sog/Merge/Sammel bitgleich, gem-sog-Serie). Zusätzlich wird
   * der Drop für die RENDER-Ebene als Elite-Kristall markiert (eigene Atlas-
   * Zelle + Skala) — reine Sicht-Dekoration, keine Sim-Semantik:
   * - Neuer Slot → Elite-Markierung am neuen Gem-Objekt.
   * - Merge-Pfad (volles Feld) → der wiederverwendete älteste Slot trägt nun
   *   den neuen Drop: eine evtl. alte Elite-Markierung verfällt (XP bleibt
   *   über `pendingXp`/Merge VOLL erhalten — nur der Elite-Look geht verloren,
   *   dokumentiert in der Lane-Doku).
   */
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

  /** Herz ablegen (v1-Pixel) — Produzent: CHEST-/BOSS-Ereignisse (drainEvents). */
  dropHeart(x: number, y: number): void {
    if (this.director.gems.length + this.hearts.length >= PICKUP_INSTANCE_CAPACITY) return;
    this.hearts.push({ x, y, age: 0 });
  }

  /**
   * Genau EIN Sim-Schritt (60 Hz, tick-genau): Herz-Alter + Herz-Sog (dieselbe
   * Kinematik wie der Gem-Kern, deterministisch) + Herz-Sammel (vor dem
   * Gem-Schritt, deterministische Reihenfolge), dann der echte
   * `GemDirectorSoA.step` mit Spielerposition (Meter → v1-Pixel) und dem
   * v1-Pickup-Radius. Spielerposition in Meter (Quelle: source.view).
   */
  stepSim(dt: number, playerXM: number, playerZM: number): void {
    const px = mToPx(playerXM);
    const py = mToPx(playerZM);
    // Sog-Telemetrie: derselbe Radius, den der Sim-Kern in diesem Tick nutzt.
    this.lastMagnetRadiusPx = magnetRadiusFor(PLAYER_BASE_PICKUP_RADIUS, this.director.gems.length);
    // Herzen: Altern + derselbe Sog wie Gems (magnetRadiusFor über den
    // Gem-Bestand, 0,4-s-Zielzeit, Schritt auf Distanz geklemmt — kein RNG,
    // deterministisch), dann Aufsammeln auf Distanz (strikt `<`, wie Gems).
    const magnetRadius = this.lastMagnetRadiusPx;
    const magnetStep = magnetRadius > 0 ? (magnetRadius / GEM_MAGNET_DURATION_S) * dt : 0;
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
      // Sammlung auf der PRE-Move-Distanz, op-für-op zum Sim-Kern (v1).
      if (dist < GEM_COLLECT_DIST_PX) {
        this.hearts.splice(i, 1);
        this.heartsCollected += 1;
      }
    }
    this.collects.length = 0;
    this.director.step(dt, px, py, PLAYER_BASE_PICKUP_RADIUS, this.collects);
  }

  /**
   * Pro Frame: aktive Pickups in Instanz-Attribute spiegeln (Meter, Boden
   * via heightAt, Rezept-Bob 8 Frames à 8 fps), mesh.count = aktive Pickups.
   * Herzen VOR den Gems (Review-Sollte 1: bei vollem Feld bleiben Herzen
   * sichtbar, Gems werden geclippt). Slots ≥ total werden neu geparkt
   * (Review-Sollte 2: auch nach Schrumpfen keine Leichen-Matrizen).
   * Keine Allokation im Hot Path (Matrix-/Vec-Scratch, aData in-place).
   *
   * Kamera-Facing (K1/K2, Lane m11-render3d-pickups-kamerafacing, Vorbild
   * m11-render3d-powerups-popring): ALLE Instanzen (Gems aller Stufen,
   * Elite-Kristall, Herzen) teilten den Defekt „Identitäts-Quaternion = feste
   * Normale +z" — bei 90° Kameraazimut war die Fläche 0 px (Pickup unsichtbar).
   * Ist eine Kamera übergeben (oder per `onBeforeRender` erfasst), wird JE
   * Frame EINMAL `faceQ.copy(camera.quaternion)` gesetzt und für jede Instanz
   * in `mat4.compose(pos, face, scale)` genutzt: Plane-Normale (lokal +z) zeigt
   * entgegen der Kamera-Blickrichtung, das Billboard steht aus JEDEM
   * Kamerawinkel frontal. Positionen sind von der Rotation unberührt
   * (compose-Semantik) — Drop-/Sog-/Sammel-Verhalten bleibt bitgleich.
   * Ohne Kamera (Node-Tests ohne Renderer) bleibt der alte Stand (Identität)
   * bitgleich.
   */
  render(lantern: THREE.Vector3, time: number, camera?: THREE.Camera): void {
    const cam = camera ?? this.lastCamera;
    const face = cam ? this.faceQ.copy(cam.quaternion) : this.q;
    const mat = this.mesh.material as THREE.ShaderMaterial;
    (mat.uniforms.uLantern.value as THREE.Vector3).copy(lantern);
    mat.uniforms.uTime.value = time;

    const bob = GEM_RECIPE.animation.bodyBobM;
    const heartBob = HEART_RECIPE.animation.bodyBobM;
    const fps = GEM_RECIPE.animation.fps;
    const hover = GEM_RECIPE.animation.hoverBaseM;
    const gemBobFrame = Math.floor(time * fps) % bob.length;
    const heartBobFrame = Math.floor(time * fps) % heartBob.length;

    const gems: readonly GemSim[] = this.director.gems;
    const hearts = this.hearts;
    const total = Math.min(gems.length + hearts.length, PICKUP_INSTANCE_CAPACITY);
    const d = this.data.array as Float32Array;
    let eliteRendered = 0;

    for (let i = 0; i < total; i++) {
      const heart = i < hearts.length;
      const gemIdx = i - hearts.length;
      const gx = heart ? hearts[i].x : gems[gemIdx].x;
      const gy = heart ? hearts[i].y : gems[gemIdx].y;
      // Elite-Bonus-Kristall (K2): eigene Zelle + 2× Skala — Sicht-Dekoration,
      // Sog/Sammel bleiben der Sim-Kern (bitgleich, gem-sog-Serie).
      const elite = !heart && this.eliteGems.has(gems[gemIdx]);
      if (elite) eliteRendered++;
      const cell = heart
        ? PICKUP_CELL_HEART
        : elite
          ? PICKUP_CELL_ELITE
          : PICKUP_CELL_GEM[gems[gemIdx].size];
      const bobY = heart ? heartBob[heartBobFrame] : bob[gemBobFrame];
      const wx = pxToM(gx);
      const wz = pxToM(gy);
      const gy0 = this.heightAt(wx, wz);
      const h = pickupHeightM(cell);
      this.pos.set(wx, gy0 + hover + bobY, wz);
      this.scale.set(h, h, h);
      this.mat4.compose(this.pos, face, this.scale);
      this.mesh.setMatrixAt(i, this.mat4);
      d[i * 3] = cell;
      d[i * 3 + 1] = 0;
      d[i * 3 + 2] = 0;
    }
    this.lastEliteRendered = eliteRendered;

    // Slots ≥ total neu parken (auch nach Schrumpfen: keine Leichen-Matrizen).
    this.pos.set(PARK_M, PARK_M, PARK_M);
    this.mat4.compose(this.pos, this.q, this.scale.set(0.001, 0.001, 0.001));
    for (let i = total; i < PICKUP_INSTANCE_CAPACITY; i++) this.mesh.setMatrixAt(i, this.mat4);

    this.mesh.count = total;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
  }
}
