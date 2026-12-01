import Phaser from "phaser";
import { C, PAL } from "../palette";
import { PixelText, GLYPH_H } from "../gfx/font";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";
import { readMeta, metaLine } from "../logic/meta";
import { TITLE_FLAME_SPOTS } from "../gfx/gen-title";
import { createMenuButton, MenuFocus, freshMenuPadNav, menuPadArmReady, menuPadFocusDelta,
  menuPadStep, primeMenuPadNav, resetMenuPadNav, syncMenuPadNav,
  type MenuButton, type MenuPadNav } from "../ui/menu";
import { OptionsMenu } from "../ui/options-menu";
import { readGamepadMoveActions, type ActionState } from "../input/InputState";
import { readSceneGamepad } from "../input/Gamepad";

interface TitleData { seed?: number; debug?: boolean }

export interface TitleBgLayout {
  /** Ganzzahliger Texel-Scale des Kernbilds (nie fraktional -> keine Sub-Pixel-Kanten). */
  scale: number;
  /** Position des Kernbilds (Origin 0,0), ganzzahlig. */
  x: number;
  y: number;
  /** Randbreiten in px, die die Kanten-Fuellung schliesst (links/oben/rechts/unten). */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Titel-Hintergrund pixelgenau: ganzzahliger Scale-Faktor, Restflaeche per
 * Kanten-Fuellung geschlossen. Alle Werte ganzzahlig und >= 0;
 * left + texW*scale + right = gameW, top + texH*scale + bottom = gameH
 * (Fuellung deckt die View komplett ab, kein sichtbarer Rand).
 */
export function titleBgLayout(gameW: number, gameH: number,
  texW = 480, texH = 270): TitleBgLayout {
  const scale = Math.max(1, Math.floor(Math.min(gameW / texW, gameH / texH)));
  const x = Math.round((gameW - texW * scale) / 2);
  const y = Math.round((gameH - texH * scale) / 2);
  return {
    scale, x, y,
    left: x,
    top: y,
    right: gameW - (x + texW * scale),
    bottom: gameH - (y + texH * scale),
  };
}

/** Glas-Reihen des Flammen-Patches: 8x6 Texel ab Patch-Reihe 5 (komplett opak). */
export const TITLE_GLASS_HOLE = { row: 5, w: 8, h: 6 } as const;
/** Nacht-Dim-Stärke der Bodenlasur (unverändert zu main — nur Ausnahmefenster neu). */
export const TITLE_DIM_ALPHA = 0.62;
/** Nacht-Dim-Lasur: Deckel wie in main (Rectangle 0, 132+oy, W, 138). */
export const TITLE_DIM_TOP = 132;
export const TITLE_DIM_HEIGHT = 138;
/**
 * Flammen-Depth wie in main (2): bewusst UNTER den Menue-Buttons (6) und der
 * Vignette (50) — die Dim-Ausnahme läuft über die Glas-Fenster in den Dim-
 * Layern, NICHT über Depth (Flammen dürften nicht über dem Menü landen).
 */
export const TITLE_FLAME_DEPTH = 2;

/**
 * m10-title-dim-lanterns: Dim-Ausnahmefenster für die Laternen-Flammen
 * (Lichtquellen). Je Laterne ein 8x6-Texel-Fenster exakt über den GLAS-Reihen
 * des Flammen-Patches (Reihen 5-10, vollständig opake Texel) — dort zeigt die
 * Szene dann die unverdunkelten Palettenstufen (13 lanternWhite im Kern).
 * Skalenbewusst: Flammen-Patches werden mit bgL.scale gezeichnet, Fenster
 * skalieren mit (bei Scale 1 identisch zu den Texel-Koordinaten).
 * Bewusst NICHT die Funken-Reihen 0-4 (transparent, Hintergrund käme undunkel
 * durch = helles Kasten-Artefakt) und bewusst KEIN Depth > Vignette/Buttons
 * (Flammen dürften nicht über dem Menü landen).
 */
export function lanternGlassHoles(bgL: TitleBgLayout):
  Array<{ x: number; y: number; w: number; h: number }> {
  const s = bgL.scale;
  return TITLE_FLAME_SPOTS.map((spot) => ({
    x: bgL.x + spot.x * s,
    y: bgL.y + (spot.y + TITLE_GLASS_HOLE.row) * s,
    w: TITLE_GLASS_HOLE.w * s,
    h: TITLE_GLASS_HOLE.h * s,
  }));
}

/**
 * m11-scenes-titel-charselect-v2 K2: v2-Nacht-Look (ZIELBILD 09:45Z) — proze-
 * duraler Moor-Nacht-Grund aus Palette-Bausteinen (dunkler Moor-Grund, warme
 * Laterne, kuehl-blauer Mond, Nebel in Senken; dieselbe Bildsprache wie die
 * Run-Szene nach kamera-/post-/boden-Licht-Merges). Bewusst KEINE Edits an
 * vignette-bg.ts/palette.ts: alles hier, deterministisch (fixer Seed), nur
 * Palettenfarben, nur fillRect/fillCircle-Spans (crisp, keine Antialias-Kanten).
 */

/** Fester Seed fuer alle Zufalls-Anteile (Sterne, Baeume, Boden-Rauschen). */
export const MOOR_NIGHT_SEED = 0x1a7f3c;

/** Kleiner deterministischer LCG (kein RNG-Import — Szene-lokal, fixer Seed). */
function moorLcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Ganzzahliges Anker-Layout des Moor-Nacht-Grunds (alle Werte >= 0, < W/H). */
export interface MoorNightLayout {
  /** y der Moor-Horizontlinie (Silhouetten-Kante). */
  horizonY: number;
  /** Mond-Mittelpunkt (kuehl-blau, oben links wie ZIELBILD/REF-titel). */
  moonX: number;
  moonY: number;
  moonR: number;
  /** Warmer Laternen-Lichtpool (Bildmitte unten, hinter Logo/Text-Block). */
  poolX: number;
  poolY: number;
  poolR: number;
  /** Unterkante der Nebel-Senken (worst-case Unterkante der Nebelbaender). */
  fogBottomY: number;
}

/** Moor-Nacht-Anker: reine Geometrie (Muster titleBgLayout/titleStatsLayout). */
export function moorNightLayout(W: number, H: number): MoorNightLayout {
  const horizonY = Math.round(H * 0.46);
  return {
    horizonY,
    moonX: Math.round(W * 0.18),
    moonY: Math.round(H * 0.16),
    moonR: Math.max(8, Math.round(H * 0.055)),
    poolX: Math.round(W * 0.52),
    poolY: Math.round(H * 0.76),
    poolR: Math.round(Math.min(W * 0.15, H * 0.26)),
    fogBottomY: Math.round(H * 0.62),
  };
}

/**
 * Farb-Rampe des Moor-Nacht-Grunds — ausschliesslich Paletten-Indizes.
 * Kuehle Seite: Himmel-Verlauf nightDeep→fogBlue, Mond paleMist (B>R),
 * Nebel fog/mist. Warme Seite: Laternen-Pool glow→emberDark (R>B).
 * Boden: Moos-/Torf-Farben (mossNight, nightMid, mossDark).
 */
export function moorNightRamp(): {
  skyTop: number; skyMid: number; skyLow: number; skyHorizon: number;
  treeline: number; tree: number; star: number;
  moon: number; moonHalo: number;
  fogFar: number; fogNear: number;
  ground: number; groundNoise: number; groundDeep: number;
  turfPatch: number; mossTuft: number; stone: number;
  poolCore: number; poolMid: number; poolEdge: number;
  lanternDot: number;
} {
  return {
    skyTop: C.nightDeep,
    skyMid: C.night,
    skyLow: C.nightMid,
    skyHorizon: C.blueGrey,
    treeline: C.night,
    tree: C.ink,
    star: C.paleMist,
    moon: C.paleMist,
    moonHalo: C.fogBlue,
    fogFar: C.fog,
    fogNear: C.mist,
    ground: C.mossNight,
    groundNoise: C.nightMid,
    groundDeep: C.nightDeep,
    turfPatch: C.emberShadow,
    mossTuft: C.mossDark,
    stone: C.nightMid,
    poolCore: C.glow,
    poolMid: C.emberOrange,
    poolEdge: C.emberDark,
    lanternDot: C.amber,
  };
}

/** Crisp-Kreis: per Zeile gespante fillRects (keine Antialias-Ränder). */
function fillCrispCircle(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number,
  color: string, alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(cx - w, cy + dy, 2 * w + 1, 1);
  }
  ctx.globalAlpha = 1;
}

/** Crisp-Ellipse: per Zeile gespante fillRects (flach gedrueckt, fuer Pfuetzen/Torf). */
function fillCrispEllipse(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number,
  color: string, alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const t = dy / Math.max(1, ry);
    const w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - t * t)));
    ctx.fillRect(cx - w, cy + dy, 2 * w + 1, 1);
  }
  ctx.globalAlpha = 1;
}

const idxCss = (i: number): string => "#" + PAL[i].toString(16).padStart(6, "0");

/**
 * Zeichnet den Moor-Nacht-Grund in eine Canvas (W x H, Laufzeit-Textur).
 * Reihenfolge: Himmel-Baender → Sterne → Mond-Halo → Mond → Horizont-
 * Silhouette → Totholz-Baeume → Nebel-Senken → Boden + Rauschen → Laternen-
 * Pool → Ferne Laternen-Punkte → eingebackene Vignette.
 */
export function drawMoorNightBackdrop(
  ctx: CanvasRenderingContext2D, W: number, H: number,
): MoorNightLayout {
  const L = moorNightLayout(W, H);
  const R = moorNightRamp();
  const rnd = moorLcg(MOOR_NIGHT_SEED);
  ctx.imageSmoothingEnabled = false;

  // Himmel: 4 gestufte, kuehle Baender (Pixel-Art-Verlauf, B>R) mit 4-px-
  // Dither-Uebergang (2-px-Schachbrett der naechsten Stufe) gegen harte Kanten.
  const skyStops: Array<[number, number]> = [
    [0, R.skyTop], [L.horizonY * 0.4, R.skyMid], [L.horizonY * 0.72, R.skyLow],
  ];
  for (let i = 0; i < skyStops.length; i++) {
    const [y0, col] = skyStops[i]!;
    const y1 = i + 1 < skyStops.length ? skyStops[i + 1]![0]! : L.horizonY;
    const y0r = Math.round(y0);
    const y1r = Math.round(y1);
    ctx.fillStyle = idxCss(col);
    ctx.fillRect(0, y0r, W, y1r - y0r);
    if (i + 1 < skyStops.length) {
      const next = idxCss(skyStops[i + 1]![1]!);
      ctx.fillStyle = next;
      for (let y = y1r - 4; y < y1r; y++) {
        for (let x = (y % 4 === 0 ? 0 : 2); x < W; x += 4) ctx.fillRect(x, y, 2, 1);
      }
    }
  }

  // Sterne: sparsame 1-px-Punkte im oberen Himmel (Mond-Bereich ausgespart).
  const starCount = Math.round(W * 0.05);
  for (let i = 0; i < starCount; i++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor(rnd() * L.horizonY * 0.7);
    const dx = x - L.moonX;
    const dy = y - L.moonY;
    if (dx * dx + dy * dy < (L.moonR * 2.4) ** 2) continue;
    ctx.globalAlpha = 0.25 + rnd() * 0.45;
    ctx.fillStyle = idxCss(R.star);
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.globalAlpha = 1;

  // Mond: kuehl-blasses Scheibchen (paleMist + fogBlue-Lasur) mit 2 weichen
  // Halo-Ringen — kuehl-blau statt dem warmen v1-Mond (ZIELBILD).
  fillCrispCircle(ctx, L.moonX, L.moonY, Math.round(L.moonR * 2.6), idxCss(R.moonHalo), 0.16);
  fillCrispCircle(ctx, L.moonX, L.moonY, Math.round(L.moonR * 1.7), idxCss(R.moonHalo), 0.26);
  fillCrispCircle(ctx, L.moonX, L.moonY, L.moonR, idxCss(R.moon), 0.95);
  fillCrispCircle(ctx, L.moonX, L.moonY, L.moonR, idxCss(R.moonHalo), 0.3);
  // 2-3 dunkle Krater (fogBlue, deterministisch) — liest sich als Mond.
  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * L.moonR * 0.55;
    fillCrispCircle(ctx, Math.round(L.moonX + Math.cos(a) * d),
      Math.round(L.moonY + Math.sin(a) * d), Math.max(2, Math.round(L.moonR * 0.18)),
      idxCss(R.moonHalo), 0.55);
  }

  // Moor-Horizont: gebaenderte Silhouette (LCG-Stufen, dunkler als der
  // unterste Himmel — liest sich als Kante) + Basis unter der Kante.
  ctx.fillStyle = idxCss(R.treeline);
  let ridge = Math.round(H * 0.06);
  for (let x = 0; x < W; x += 4) {
    if (rnd() < 0.3) ridge += rnd() < 0.5 ? -3 : 3;
    ridge = Math.max(3, Math.min(Math.round(H * 0.12), ridge));
    ctx.fillRect(x, L.horizonY - ridge, 4, ridge);
  }
  ctx.fillRect(0, L.horizonY, W, H - L.horizonY); // Basis unter der Kante

  // Totholz-Baeume: 4-6 krumme, kraeftige Silhouetten (3-px-Stamm mit
  // Knick-Stufen + Aeste) ueber der Kante — lesbar wie im v1-Grund.
  const treeCount = 4 + Math.floor(rnd() * 3);
  for (let t = 0; t < treeCount; t++) {
    const tx = Math.round((0.05 + 0.9 * (t / Math.max(1, treeCount - 1)) + rnd() * 0.06) * W);
    const th = Math.round(H * (0.1 + rnd() * 0.07));
    let px = tx;
    let py = L.horizonY - th;
    ctx.fillStyle = idxCss(R.tree);
    // Knickender Stamm: 3 Segmente mit Horizontal-Versatz.
    for (let seg = 0; seg < 3; seg++) {
      const segH = Math.round(th / 3);
      ctx.fillRect(px, py, 3, segH + 1);
      px += rnd() < 0.5 ? -2 : 2;
      py += segH;
    }
    // Aeste: 2 seitliche, gestuft nach oben.
    ctx.fillRect(tx - 6, py + 4, 6, 2);
    ctx.fillRect(tx - 8, py, 2, 5);
    ctx.fillRect(tx + 3, py + Math.round(th * 0.25), 7, 2);
    ctx.fillRect(tx + 8, py + Math.round(th * 0.25) - 3, 2, 5);
  }

  // Nebel in den Senken: 4 horizontale Dunst-Baender gesammelt UNTER der
  // Kante (ZIELBILD: Nebel liegt in den Vertiefungen), Alpha sichtbar,
  // Kanten als 1-2-px-Dither (fog/mist) statt harter Streifenkante.
  for (let i = 0; i < 4; i++) {
    const fy = Math.round(L.horizonY + 4 + i * (H - L.horizonY) * 0.14 + rnd() * 3);
    const fh = Math.max(3, Math.round(H * 0.045));
    ctx.globalAlpha = 0.38 - i * 0.05;
    ctx.fillStyle = idxCss(i < 2 ? R.fogFar : R.fogNear);
    for (let x = 0; x < W; x += 6) {
      if (rnd() < 0.88) {
        const wob = Math.floor(rnd() * 3) - 1;
        ctx.fillRect(x, fy + wob, 6, fh);
        // Dither-Kante nur unten (1 px, AD-Nachbesserung 2: volle Schachbrett-
        // zeilen lasen sich als Strichellinie).
        for (let dx = 0; dx < 6; dx += 2) {
          if (rnd() < 0.5) ctx.fillRect(x + dx, fy + fh + wob, 2, 1);
        }
      }
    }
  }
  ctx.globalAlpha = 1;

  // Boden: Moor-Struktur statt Wiese (AD-Korrektur 1, ZIELBILD: torfig,
  // nicht flaechig gruen). Basis -> Torf-Flecken -> Rauschen -> Grasbueschel
  // -> Pfuetzen mit kuehler Kante.
  ctx.fillStyle = idxCss(R.ground);
  ctx.fillRect(0, L.horizonY, W, H - L.horizonY);
  // Torf-Flecken: flache dunkle Blobs (emberShadow/nightMid-Lasur).
  for (let i = 0; i < 14; i++) {
    const px2 = Math.floor(rnd() * W);
    const py2 = L.horizonY + 6 + Math.floor(rnd() * (H - L.horizonY - 12));
    const rx = Math.round(W * (0.03 + rnd() * 0.09));
    fillCrispEllipse(ctx, px2, py2, rx, Math.max(3, Math.round(rx * 0.35)),
      idxCss(rnd() < 0.6 ? R.turfPatch : R.groundNoise), 0.3 + rnd() * 0.18);
  }
  const noiseCount = Math.round(W * H * 0.02);
  for (let i = 0; i < noiseCount; i++) {
    const x = Math.floor(rnd() * W);
    const y = L.horizonY + Math.floor(rnd() * (H - L.horizonY));
    ctx.globalAlpha = 0.3 + rnd() * 0.3;
    ctx.fillStyle = idxCss(rnd() < 0.5 ? R.groundNoise : R.groundDeep);
    ctx.fillRect(x, y, 1 + Math.floor(rnd() * 2), 1);
  }
  ctx.globalAlpha = 1;
  // Grasbueschel + Steine: kleine vertikale Silhouetten (2-4 px) nahe der
  // Kante, unregelmaessig verteilt.
  for (let i = 0; i < Math.round(W * 0.07); i++) {
    const x = Math.floor(rnd() * W);
    const y = L.horizonY + 2 + Math.floor(rnd() * Math.round(H * 0.2));
    const h2 = 2 + Math.floor(rnd() * 3);
    ctx.globalAlpha = 0.5 + rnd() * 0.4;
    ctx.fillStyle = idxCss(rnd() < 0.5 ? R.mossTuft : R.stone);
    ctx.fillRect(x, y, 1, h2);
    if (rnd() < 0.4) ctx.fillRect(x + 1, y + 1, 1, h2 - 1);
  }
  ctx.globalAlpha = 1;
  // Pfuetzen: 3 dunkle Wasserflaechen (nightDeep) mit kuehler fogBlue-Kante.
  for (let i = 0; i < 3; i++) {
    const px2 = Math.round((0.14 + 0.3 * i + rnd() * 0.1) * W);
    const py2 = Math.round(L.horizonY + (H - L.horizonY) * (0.3 + rnd() * 0.45));
    const rx = Math.round(W * (0.045 + rnd() * 0.035));
    const ry = Math.max(3, Math.round(rx * 0.26));
    fillCrispEllipse(ctx, px2, py2, rx + 1, ry + 1, idxCss(R.moonHalo), 0.28);
    fillCrispEllipse(ctx, px2, py2, rx, ry, idxCss(C.nightDeep), 0.9);
    // Reflexe: 1-2 mist-Pixel in der Pfuetze (Mond/Wetterlicht, AD-Nachbesserung 3).
    for (let k = 0; k < 2; k++) {
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = idxCss(C.mist);
      ctx.fillRect(px2 + Math.floor(rnd() * rx) - (rx >> 1),
        py2 + Math.floor(rnd() * ry) - (ry >> 1), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  // Warmer Laternen-Lichtpool: 3 gestufte crisp-Kreise (R>B, ZIELBILD-Kreis),
  // Alpha bewusst niedrig — Pool liegt unterm Menue-Block, Text-Kontrast geht vor.
  fillCrispCircle(ctx, L.poolX, L.poolY, L.poolR, idxCss(R.poolEdge), 0.2);
  fillCrispCircle(ctx, L.poolX, L.poolY, Math.round(L.poolR * 0.62), idxCss(R.poolMid), 0.22);
  fillCrispCircle(ctx, L.poolX, L.poolY, Math.round(L.poolR * 0.34), idxCss(R.poolCore), 0.26);

  // Laternen-Pfosten am Pool-Zentrum (AD-Korrektur 3): der Lichtkreis hat
  // einen Emittenten — Pfosten + leuchtende Laterne (wie moor-laternenpfahl).
  // Pfosten endet VOR der Steuerungs-Zeile (AD-Nachbesserung 1: schneidet
  // sonst die Footer-Texte).
  ctx.globalAlpha = 1;
  const poleEnd = H - Math.round(H * 0.14);
  ctx.fillStyle = idxCss(C.nightSlate);
  ctx.fillRect(L.poolX - 1, L.poolY + 4, 2, poleEnd - L.poolY - 4); // Pfosten
  ctx.fillRect(L.poolX - 4, L.poolY + 4, 8, 2); // Fuss
  fillCrispCircle(ctx, L.poolX, L.poolY, 7, idxCss(C.amber), 0.7);
  fillCrispCircle(ctx, L.poolX, L.poolY, 4, idxCss(C.lanternWhite), 0.95);

  // Ferne Laternen-Punkte: 3 kleine warme Glueher in der Moor-Ferne.
  for (let i = 0; i < 3; i++) {
    const lx = Math.round((0.1 + 0.36 * i + rnd() * 0.06) * W);
    const ly = Math.round(L.horizonY + H * (0.05 + rnd() * 0.04));
    fillCrispCircle(ctx, lx, ly, 5, idxCss(R.lanternDot), 0.3);
    fillCrispCircle(ctx, lx, ly, 2, idxCss(R.lanternDot), 0.8);
  }

  // Eingebackene Vignette: gestufte Ring-Baender (ink) — oben/unten + Seiten,
  // Alpha weich gestaffelt (kein harten Kasten-Kantensprung).
  const edge = [
    [0.2, 0.05], [0.13, 0.1], [0.07, 0.18],
  ] as const;
  ctx.fillStyle = idxCss(C.ink);
  for (const [frac, alpha] of edge) {
    const b = Math.round(Math.min(W, H) * frac);
    ctx.globalAlpha = alpha;
    ctx.fillRect(0, 0, W, b);
    ctx.fillRect(0, H - b, W, b);
    ctx.fillRect(0, 0, b, H);
    ctx.fillRect(W - b, 0, b, H);
  }
  ctx.globalAlpha = 1;
  return L;
}

/**
 * Laufzeit-Textur des Moor-Nacht-Grunds (Key enthaelt W x H — View-abhaengig,
 * wie title_dim_lasur/vignette). Idempotent (exists-Guard). Rueckgabe: Layout.
 */
export function ensureMoorNightBackdrop(
  scene: Phaser.Scene, W: number, H: number,
): MoorNightLayout {
  const key = `moor_night_bg_${W}x${H}`;
  if (!scene.textures.exists(key)) {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const layout = drawMoorNightBackdrop(c.getContext("2d")!, W, H);
    scene.textures.addCanvas(key, c);
    return layout;
  }
  return moorNightLayout(W, H);
}

/**
 * m10-title-bestwert-spacing (art-director-Abnahme 2026-11-28, Posten 6):
 * Mindest-Puffer in internen px zwischen der Bestwerte-Zeile (KAEL-Zeile,
 * Unterkante = Zeilen-y + GLYPH_H) und dem oberen ui_frame-Rahmen der
 * Knopfreihe (START/OPTIONEN/CREDITS, Oberkante = Knopf-y - TITLE_BUTTON_H/2).
 * Der Abstand ist nicht mehr handvertretelt: titleStatsLayout() leitet die
 * Zeilen-y-Werte her und der Guard-Test (tests/title-bestwert-spacing.test.ts)
 * prueft >= TITLE_STATS_BUTTON_GAP_MIN fuer beide Abnahme-Formate.
 */
export const TITLE_STATS_BUTTON_GAP_MIN = 4;
/** Hoehe der Menue-Knoepfe (createMenuButton-Default, src/ui/menu.ts). */
export const TITLE_BUTTON_H = 22;

export interface TitleStatsLayout {
  /** y der BESTWERTE-Kopfzeile (interne px vor +oy). */
  statsTop: number;
  /** y der MIRA-Zeile. */
  miraY: number;
  /** y der KAEL-Zeile (Unterkante = kaelY + GLYPH_H). */
  kaelY: number;
  /** Anker-y der Knopfreihe (START/OPTIONEN/CREDITS). */
  buttonsY: number;
  /** Tatsaechlicher Puffer: Rahmen-Oberkante minus KAEL-Unterkante (px). */
  statsButtonGap: number;
}

/**
 * Bestwerte-Block + Knopfreihe des Title-Screens: reine Geometrie (Muster
 * titleBgLayout). Die sichtbaren Anker sind unveraendert zu main
 * (167/179/189/214 + oy) — der Fix regelt nur den Abstand zw. KAEL-Zeile und
 * Knopfreihe ueber Konstanten und macht ihn pruefbar. oy-unabhaengig: alle
 * Werte teilen denselben +oy-Offset, der Puffer ist also in jedem Viewport
 * (640x360 wie 780x360@3) identisch.
 */
export function titleStatsLayout(): TitleStatsLayout {
  const statsTop = 167;
  const miraY = 179;
  const kaelY = 189;
  const buttonsY = 214;
  const kaelBottom = kaelY + GLYPH_H;
  const frameTop = buttonsY - TITLE_BUTTON_H / 2;
  return {
    statsTop, miraY, kaelY, buttonsY,
    statsButtonGap: frameTop - kaelBottom,
  };
}

/**
 * m10-loading-screen K2: erzeugt die View-abhaengigen Titel-Laufzeit-Texturen
 * (Kanten-Fuellung, Dim-Lasur, gedimmte Vignette) VOR dem ersten Titel-Frame —
 * gerufen aus dem Loading-Warmup (src/gfx/warmup.ts). create() ruft dieselbe
 * Erzeugung (exists-Guards machen beide Wege idempotent); Keys und Pixel sind
 * identisch zum bisherigen Inline-Code, damit Warmup und Szenen-Start
 * bitgleich sind. Rueckgabe: das Layout (create() nutzt es zum Zeichnen).
 */
export function ensureTitleRuntimeTextures(
  scene: Phaser.Scene, W: number, H: number,
): TitleBgLayout {
  const bgL = titleBgLayout(W, H);
  const oy = Math.round((H - 270) / 2);
  if (!scene.textures.exists("title_bg_col_l")) {
    const src = scene.textures.get("title_background").getSourceImage() as HTMLCanvasElement;
    const mk = (key: string, x: number, y: number, w: number, h: number): void => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d")!.drawImage(src, x, y, w, h, 0, 0, w, h);
      scene.textures.addCanvas(key, c);
    };
    mk("title_bg_col_l", 0, 0, 1, 270);
    mk("title_bg_col_r", 479, 0, 1, 270);
    mk("title_bg_row_t", 0, 0, 480, 1);
    mk("title_bg_row_b", 0, 269, 480, 1);
    mk("title_bg_px_tl", 0, 0, 1, 1);
    mk("title_bg_px_tr", 479, 0, 1, 1);
    mk("title_bg_px_bl", 0, 269, 1, 1);
    mk("title_bg_px_br", 479, 269, 1, 1);
  }
  const dimTop = oy + TITLE_DIM_TOP;
  const dimHoles = lanternGlassHoles(bgL);
  const dimKey = `title_dim_lasur_${W}x${H}`;
  if (!scene.textures.exists(dimKey)) {
    const c = document.createElement("canvas");
    c.width = W; c.height = TITLE_DIM_HEIGHT;
    const ctx = c.getContext("2d")!;
    ctx.globalAlpha = TITLE_DIM_ALPHA;
    ctx.fillStyle = "#" + PAL[C.nightDeep].toString(16).padStart(6, "0");
    ctx.fillRect(0, 0, W, 138);
    ctx.globalAlpha = 1;
    for (const hole of dimHoles) ctx.clearRect(hole.x, hole.y - dimTop, hole.w, hole.h);
    scene.textures.addCanvas(dimKey, c);
  }
  const vinKey = `title_vignette_dim_${W}x${H}`;
  if (!scene.textures.exists(vinKey)) {
    const src = scene.textures.get("vignette").getSourceImage() as HTMLCanvasElement;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, W, H);
    for (const hole of dimHoles) ctx.clearRect(hole.x, hole.y, hole.w, hole.h);
    scene.textures.addCanvas(vinKey, c);
  }
  return bgL;
}

export class Title extends Phaser.Scene {
  private seed = 1;
  private debug = false;
  private options!: OptionsMenu;
  private buttons: MenuButton[] = [];
  /** m10-gamepad-nav-scenes-r2 K2: Fokus-Kreis der Kern-API über allen Knöpfen. */
  private focus!: MenuFocus;
  private started = false;
  /** m11-ui-gamepad-menues: gemeinsame Pad-Navigation mit Repeat-Takt. */
  private nav: MenuPadNav = freshMenuPadNav();
  /** Erst nach einem Loslassen aller Pad-Aktionen wieder Eingaben annehmen. */
  private padArmed = false;
  /** Gehaltene Aktionen des letzten Frames (Priming beim Öffnen von Optionen). */
  private lastHeld: ActionState = readGamepadMoveActions(null);

  constructor() { super("title"); }

  init(data: TitleData): void {
    this.seed = data.seed ?? 1;
    this.debug = data.debug ?? false;
  }

  create(): void {
    this.started = false;
    resetMenuPadNav(this.nav);
    this.lastHeld = readGamepadMoveActions(null);
    this.padArmed = false;
    this.buttons = [];
    const W = GAME_WIDTH;
    const H = GAME_HEIGHT;
    const cx = W / 2;
    const oy = Math.round((H - 270) / 2);
    this.viewW = W;
    this.viewH = H;
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onScaleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,
      () => this.scale.off(Phaser.Scale.Events.RESIZE, this.onScaleResize, this));

    this.cameras.main.setBackgroundColor(PAL[C.nightDeep]);
    // m11-scenes-titel-charselect-v2 K2: v2-Nacht-Grund (ZIELBILD-Bildsprache)
    // ersetzt den v1-Pixel-Hintergrund samt Dim-Lasur/Flammen-Overlay. Der
    // Grund bringt seine Abdunklung/Vignette eingebacken mit — Text-Kontrast
    // wird im Test ueber moorNightRamp()-Pins geprueft (K4).
    const moorKey = `moor_night_bg_${W}x${H}`;
    const moor = ensureMoorNightBackdrop(this, W, H);
    this.add.image(0, 0, moorKey).setOrigin(0, 0).setDepth(0);
    // Atemende Glows (additiv, nur Licht — Muster des alten Mond-Glows):
    // warmer Laternen-Pool + kuehler Mond (ZIELBILD: warme Laterne, kuehl-
    // blauer Mond). Tints = Palettenfarben.
    const poolGlow = this.add.image(moor.poolX, moor.poolY, "light_radius")
      .setBlendMode(Phaser.BlendModes.ADD).setTint(PAL[C.lantern])
      .setScale((moor.poolR * 0.9) / 64).setAlpha(0.16).setDepth(1);
    this.tweens.add({ targets: poolGlow, alpha: 0.1, duration: 2600, yoyo: true, repeat: -1 });
    const moonGlow = this.add.image(moor.moonX, moor.moonY, "light_radius")
      .setBlendMode(Phaser.BlendModes.ADD).setTint(PAL[C.mist])
      .setScale((moor.moonR * 3) / 64).setAlpha(0.28).setDepth(1);
    this.tweens.add({ targets: moonGlow, alpha: 0.18, duration: 2400, yoyo: true, repeat: -1 });

    this.add.image(cx, 58 + oy, "title_logo").setScale(2).setDepth(2);
    new PixelText(this, cx, 116 + oy, "LANTERNFALL", C.lantern, "center").setScale(3).setDepth(4);
    new PixelText(this, cx, 142 + oy, "DIE LETZTE LATERNE", C.bone, "center").setDepth(4);
    new PixelText(this, cx, 154 + oy, "30 MINUTEN BIS ZUR MORGENDAMMERUNG", C.paleMist, "center").setDepth(4);

    // Meta-Bestwerte pro Charakter (localStorage, ohne Login/Shop).
    const meta = readMeta();
    // m10-title-bestwert-spacing K2: Abstand Bestwerte-Zeile <-> Knopfreihe
    // ueber titleStatsLayout() geregelt (art-director Posten 6: >= 4 interne
    // px Puffer, vorher handgesetzte y-Werte). Anker unveraendert.
    // m11-ui-menu-kontrast-rest #30303: Scan misst den echten Puffer als
    // 7 px (KAEL-Unterkante bis ui_frame-Oberkante) in 640x360, 1280x720
    // und 780x360@3; vorher 1 px.
    const stats = titleStatsLayout();
    new PixelText(this, cx, stats.statsTop + oy, "BESTWERTE", C.lantern, "center").setDepth(4);
    new PixelText(this, cx, stats.miraY + oy, `MIRA   ${metaLine(meta.mira)}`, C.bone, "center").setDepth(4);
    new PixelText(this, cx, stats.kaelY + oy, `KAEL   ${metaLine(meta.kael)}`, C.bone, "center").setDepth(4);

    this.buttons.push(createMenuButton(
      this, cx - 104, stats.buttonsY + oy, 96, "START", () => this.startSelect(), { depth: 6 },
    ));
    this.buttons.push(createMenuButton(
      this, cx, stats.buttonsY + oy, 108, "OPTIONEN", () => this.openOptions(), { depth: 6 },
    ));
    this.buttons.push(createMenuButton(
      this, cx + 106, stats.buttonsY + oy, 92, "CREDITS", () => this.openCredits(), { depth: 6 },
    ));

    // M8: Vollbild-Knopf oben rechts (Desktop + Android-WebView).
    this.fullscreenButton = createMenuButton(
      this, W - 54, 18, 92, "VOLLBILD", () => this.toggleFullscreen(), { height: 18, depth: 6 },
    );
    this.fullscreenButton.setEnabled(true);
    this.buttons.push(this.fullscreenButton);

    // m10-gamepad-nav-scenes-r2 K2: Gamepad-Fokus über der Kern-API (MenuFocus,
    // moveFocus/confirm). Der Fokus-Kreis umfasst ALLE bedienbaren Elemente
    // (START, OPTIONEN, CREDITS, VOLLBILD) und wrappt. Fokus sieht exakt wie
    // Hover aus (menuButtonVisual: setFocused → Lanternfarbe + 1-px-Rahmen);
    // Maus/Touch-Pfade bleiben unberührt (AE=0) — Hover übernimmt nur den
    // Fokus-Index (Start/Hover-Sync, kein zusätzlicher Event).
    this.focus = new MenuFocus(this.buttons);
    this.buttons.forEach((b, i) => {
      const hit = b.container.list[b.container.list.length - 1] as
        Phaser.GameObjects.Zone | undefined;
      hit?.on("pointerover", () => this.focus.setIndex(i));
    });

    // Hinweise am unteren Rand (nicht auf festen 270er-Koordinaten).
    new PixelText(this, cx, H - 38, "WASD/PFEILE BEWEGEN - WAFFEN FEUERN AUTOMATISCH", C.bone, "center").setDepth(4);
    new PixelText(this, cx, H - 28, "MAUS ODER PFEILE + ENTER WÄHLEN", C.bone, "center").setDepth(4);
    new PixelText(this, cx, H - 18, "ESC = PAUSE - O = OPTIONEN", C.bone, "center").setDepth(4);
    if (isIos()) {
      // iOS: Web-App nur ueber den Home-Bildschirm im Vollbild spielbar.
      new PixelText(this, cx, H - 8, "IOS: TEILEN > ZUM HOME-BILDSCHIRM", C.amber, "center").setDepth(4);
    }

    this.options = new OptionsMenu(this, 110, () => {});
    const kb = this.input.keyboard!;
    // Szenen-Restart darf keine alten Tastatur-Handler ansammeln.
    kb.removeAllListeners("keydown");
    kb.on("keydown", (ev: KeyboardEvent) => this.onKey(ev));
  }

  private viewW = 0;
  private viewH = 0;
  private fullscreenButton?: MenuButton;

  private onScaleResize(): void {
    if (this.viewW === GAME_WIDTH && this.viewH === GAME_HEIGHT) return;
    this.time.delayedCall(0, () => {
      if (this.scene.isActive()) this.scene.restart();
    });
  }

  /** M8: Vollbild anfordern (still ignorieren, wenn der Browser es blockt). */
  private toggleFullscreen(): void {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.();
      } else {
        void document.exitFullscreen?.();
      }
    } catch { /* iOS Safari: kein Fullscreen API -> Home-Bildschirm-Hinweis */ }
  }

  /** m10-gamepad-nav-scenes-r2 K2: Kompatibilitäts-Leser (Kern-Harness liest t.selected). */
  get selected(): number {
    return this.focus ? this.focus.currentIndex : 0;
  }

  update(): void {
    if (this.started) return;
    const snap = readSceneGamepad(this);
    const held = readGamepadMoveActions(snap);
    this.lastHeld = held;
    const now = performance.now();
    if (!this.padArmed) {
      resetMenuPadNav(this.nav);
      // Gate nur ueber Knoepfe/D-Pad: Achsen-Drift darf die Szene nicht blind
      // machen; eine beim Wechsel gehaltene Richtung wird geprimed (kein
      // Sofort-Schritt), der Repeat laeuft danach normal.
      if (menuPadArmReady(snap)) {
        this.padArmed = true;
        primeMenuPadNav(this.nav, held, now);
      }
      return;
    }
    if (this.options.visible) {
      // Overlay konsumiert den Frame; Titel-Navigation synchron halten, damit
      // nach dem Schließen keine alte Flanke/Repeat nachfeuert.
      syncMenuPadNav(this.nav, held);
      this.options.handlePadFrame(held, now);
      return;
    }
    const action = menuPadStep(this.nav, held, now);
    if (action === null) return;
    const delta = menuPadFocusDelta(action);
    if (delta !== null) { this.focus.moveFocus(delta); return; }
    if (action === "confirm") this.focus.confirm();
    // "back": der Titel hat kein Elternmenü — bewusst no-op (Aktion verbraucht).
  }

  private onKey(ev: KeyboardEvent): void {
    if (ev.repeat || this.started) return;
    if (this.options.visible) {
      this.options.handleKey(ev);
      return;
    }
    const key = ev.key.toLowerCase();
    if (ev.key === "ArrowLeft" || key === "a") { this.focus.moveFocus(-1); return; }
    if (ev.key === "ArrowRight" || key === "d") { this.focus.moveFocus(1); return; }
    if (ev.key === "ArrowUp" || key === "w") { this.focus.moveFocus(-1); return; }
    if (ev.key === "ArrowDown" || key === "s") { this.focus.moveFocus(1); return; }
    if (key === "o") { this.openOptions(); return; }
    if (key === "c") { this.openCredits(); return; }
    if (ev.key === "Enter" || ev.key === " ") this.focus.confirm();
  }

  private openOptions(): void {
    // Immer den aktuellen Held-Zustand primen: auch beim Öffnen per Maus/O darf
    // ein gehaltenes A/B keine Zeile schalten bzw. das Overlay sofort schließen.
    this.options.open(this.lastHeld);
  }

  private openCredits(): void {
    if (this.started) return;
    this.started = true;
    this.scene.start("credits", { seed: this.seed, debug: this.debug });
  }

  private startSelect(): void {
    if (this.started) return;
    this.started = true;
    this.cameras.main.fadeOut(180, 6, 7, 12);
    this.time.delayedCall(180, () => this.scene.start("charselect", { seed: this.seed, debug: this.debug }));
  }
}

function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}
