/**
 * Lichter + Nebel für den HD-2D-Port (Leitfaden §6.2) — Lane m11-render3d-lighting-mood.
 *
 * K2: Stimmung an die echte Terrain-/Worldgen-Welt koppeln (vorher: Mock-Zeitalter):
 * - Mond: Lichtrichtung = flacher NW-Mond (dieselbe Richtung wird zur Laufzeit in
 *   mood.uLightDir der Welt-Shader geschrieben — Terrain/Billboards/Requisiten
 *   werden also VON DEMSELBEN MOND beleuchtet, §6.4 Nr. 2). Flaches Moor liegt
 *   dadurch in der MITTLEREN Toon-Stufe, Hänge kippen auf hell/low → Kontrast.
 * - Nebel: dunkles Moor — kühle Basisfarben aus der Palette (nightSlate/Nacht),
 *   dichter gezogen; geschrieben in scene.fog UND in die geteilten
 *   mood.uFog/uMist-Uniforms (Terrain/Wasser/Details, Referenz-geteilt).
 * - Warme Akzent-Lichter an den Laternenpfahl-Positionen aus dem Prop-Feld
 *   (propsGltf, InstancedMesh "moor-laternenpfahl", 10×, h≈2.8 m): bis 6
 *   flackernde Punktlichter (Leitfaden: ≤ 8 Effekt-Lichter, Laterne nie gestrichen).
 *   (Leuchtpilz existiert im aktuellen Prop-Set noch nicht — documented gap,
 *   siehe docs/lanes/m11-render3d-lighting-mood.md.)
 * - Laterne am Spieler: warm, Radius = Gameplay-Lesbarkeit.
 * - Lane m11-render3d-player-light (K2): die Laterne ist jetzt SICHTBAR —
 *   Glow-Sprite (Lantern-Kern, additiv, Palette lanternWhite/lantern) an der
 *   Laterne-Position + kräftigeres PointLight (Requisiten reagieren). Grund:
 *   art-director-Bedarf 2026-11-29T04:00Z R1 — Vorher-Shots (K1 dieser Lane)
 *   zeigen flaches Moor OHNE ablesbare Quelle, der bestehende PointLight-Pool
 *   ging im Nacht-Exposure-Stand unter.
 *   Helden-World-Pos: konsumiert NUR die bestehende API — `update(px, pz, t)`
 *   wird in src/render3d/main.ts mit `sim.playerX/Z` gefüttert; sobald die
 *   Lane m11-render3d-hero-billboard ihre Hero-Position exportiert, ist der
 *   Anschluss genau diese eine Aufrufstelle (hero.ts wird NICHT angefasst).
 * - Leuchtpilz-Punktlichter (Lane m11-render3d-pilz-punktlicht, K1): bis 3
 *   kühltürkise Punktlichter an deterministischen Leuchtpilz-CLUSTERN —
 *   Positionen aus dem Prop-Layer (InstancedMesh mit Emissive = PROP_PILZ_EMISSIVE
 *   = FX_LIGHT_V2.mushroomMirror, Fallback- UND GLB-Pfad), Zell-Clustering 2,5 m, Auswahl der dem
 *   Spieler nächsten Cluster (selectFireflyLights-Muster), kleiner Radius.
 *   Kein Überstrahlen der nahen Requisiten: Radius 4,5 m, Decay 2, Intensität
 *   moduliert. Der Laternenkreis des Helden bleibt der dominante warme Akzent.
 * - Biom-Tint (K2, Lane m11-world-biome): Nebel-/Hintergrund-/Hemisphere-Farben
 *   werden PRO Zone überlagert (Basis-Mood: Senken-Nebel/Effekt-Lichter/Wind
 *   bleibt bei m11-world-ground-mood) — weiche Lerp nach Spielerposition,
 *   toon-kompatibel, 0 Allokationen im Frame.
 * Alle Farben aus src/palette.ts. API stabil: constructor(scene), update(px,pz,t).
 */
import * as THREE from "three";
import { PAL, C } from "../palette";
import { applyLanternReaction, LF_VWORLD_DECL_RE, type LanternUniforms } from "./materials";
import { PROP_PILZ_EMISSIVE } from "./props";
import { FX_LIGHT_V2 } from "./fxLights";
import {
  FIREFLY_COUNT,
  WISP_VIEW_CENTER_X,
  WISP_VIEW_CENTER_Z,
  detailSwayPhase,
  fireflyDrift,
  fireflyGlow,
  fireflyGroundY,
  fireflyHover,
  makeFireflies,
  makeWisps,
  selectFireflyLights,
  wispDrift,
  wispGlow,
  wispHover,
  wispNightK,
} from "./details";
import { heightNearest } from "./worldfield";
import { installBakedCorner, type BakedCorner } from "./bakedCorner";
import { updateBodenNebelState, setBodenNebelLicht } from "./nebel/bodenNebel";
import { LichtVorrat, VORRAT_PC, VORRAT_TABLET } from "./licht/vorrat";
import "./licht/abstand";
import { LANTERN_SHADOW } from "./licht/schatten";

const MOON_BOUNDS = 28; // Shadow-Kamera ±28 m um den Spieler
const MOON_DIST = 38; // Abstand des Mond-Frames vom Spieler (Schatten-Swimming-Grenze)

/**
 * K2 (schatten-budget, Fix-Empfehlung 2 der endurance-guard-Lane): Update-Takt
 * des Mond-Schatten-Passes. Vorher: Shadow-Map in JEDEM Frame neu gerendert
 * (Probe-Vorher: 3 Calls + 57 176 Tris = 15,7 % JEDES Frames, Minute-25-Fenster).
 * Mit Takt 2 rendert der Schatten-Pass nur in jedem 2. Frame (needsUpdate-
 * Fenster); die Schatten-Map ist dann max. 1 Frame alt — bei Mond-Frame-
 * Führung am Spieler unmerklich, die Kernlicht-Optik bleibt bytegleich
 * (autoUpdate=false ändert nur WANN die Map gerendert wird, nicht ihr Aussehen).
 * Rein und deterministisch: gleicher Frame-Zähler ⇒ gleiche Entscheidung.
 */
export const MOON_SHADOW_TAKT = 2;
export function moonShadowNeedsUpdate(frame: number, takt: number = MOON_SHADOW_TAKT): boolean {
  return (((frame - 1) % takt) + takt) % takt === 0;
}

/** Flacher NW-Mond: flaches Moor (Normal ≈ up) → dot ≈ 0.30 → mittlere Toon-Stufe.
 *  Ersetzt die steile Mock-Richtung (-14,34,-10), die alles voll beleuchtete. */
const MOON_DIR = new THREE.Vector3(-0.8, 0.3, -0.52).normalize();
/** Sauberes 3D-Licht (v3): EINE Tabelle fuer die Licht-Rangfolge (B7).
 *  1 Laterne (warm, 2000 K), 2 Mond (kalt, oben links), 3 Pilze, 4 Gluehwuermchen.
 *  Die Richtung zeigt vom Ziel zum Mond (Weltrichtung der Himmelsscheibe) und
 *  passt zur sichtbaren Mondposition oben links in der Spielkamera. */
// K368: Mond 30 Grad ueber dem Horizont (Plan 28-32 Grad), Azimut unveraendert.
export const CLEAN_MOON_DIR = new THREE.Vector3(0.370405, 0.5, 0.782815).normalize();
export const LIGHT_RIG = {
  lantern: {
    // Grundstand (basis-1800) bleibt die Vorlage: Farbe, Gesamtstaerke,
    // Reichweite und Hoehe des warmen Scheins unveraendert. Das Licht wird
    // nur auf Punkt + Schatten-Spot aufgeteilt, damit die Schattenkarte
    // 35-55 % des Laternenlichts nimmt (weiche, nicht schwarze Schatten).
    color: 0xffa050, intensity: 11, distance: 16, decay: 1, height: 1.6,
    shadowMap: 512, shadowRange: 12.0, shadowHeight: 4.0, shadowAngleDeg: 150,
    shadowStrength: 1.0, spotFactor: 0.91, pointFactor: 0.36,
    spotPenumbra: 0.35, spotDecay: 1.0,
    flickerHz: 6.736, flickerAmp: 0.09,
  },
  moon: { color: 0xaec2de, intensity: 3.6, mapSize: 2048, bounds: 36, shadowRadius: 6 },
  hemi: { sky: 0x3b6a92, ground: 0x1c1714, intensity: 2.2 },
  env: { intensity: 1.08 },
  mushroom: { color: 0x3fd6c8, intensity: 3.2, distance: 8.0, decay: 2 },
  firefly: { color: 0xcfe87a, intensity: 0.35, distance: 2.5, decay: 2 },
  wisp: { color: 0x55e0cf, intensity: 0.5, distance: 2.5, decay: 2 },
  accent: { color: 0xffb066, intensity: 2.0, distance: 7, decay: 2 },
} as const;

/** Kleine selbst erzeugte Nacht-Umgebung (Equirect; three wandelt sie intern
 *  per PMREM in die CubeUV-Reflexionskarte): Nachtblau oben, dunkler Boden,
 *  ein kalter Mondfleck oben links. */
function makeNightEnvironmentTexture(): THREE.DataTexture {
  const W = 64, H = 32;
  const data = new Uint8Array(W * H * 4);
  const md = CLEAN_MOON_DIR.clone().normalize();
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    const theta = v * Math.PI; // 0 = oben (Zenit)
    const sy = Math.cos(theta);
    const sr = Math.sin(theta);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const phi = (u - 0.5) * Math.PI * 2;
      const sx = Math.cos(phi) * sr;
      const sz = Math.sin(phi) * sr;
      const up = Math.max(0, sy);
      // Nachtblau oben, dunkler Boden unten
      let r = 0.05 + 0.07 * up;
      let g = 0.06 + 0.085 * up;
      let b = 0.075 + 0.11 * up;
      const dot = Math.max(0, sx * md.x + sy * md.y + sz * md.z);
      const moon = Math.pow(dot, 36) * 1.6 + Math.pow(dot, 8) * 0.25;
      r += moon * 0.55;
      g += moon * 0.70;
      b += moon * 1.0;
      // warmer Horizontschimmer (Laternen-Streuung)
      const horizon = Math.exp(-Math.pow((sy - 0.02) * 8, 2)) * 0.06;
      r += horizon * 1.0; g += horizon * 0.65; b += horizon * 0.35;
      const o = (y * W + x) * 4;
      data[o] = Math.min(255, Math.round(Math.pow(Math.min(1, r), 1 / 2.2) * 255));
      data[o + 1] = Math.min(255, Math.round(Math.pow(Math.min(1, g), 1 / 2.2) * 255));
      data[o + 2] = Math.min(255, Math.round(Math.pow(Math.min(1, b), 1 / 2.2) * 255));
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}


/** Fog/Mist-Farben des dunklen Moors (kühle Palette-Basis, §6.2 "Farbe pro Biom").
 *  K5-Abstimmung (1 Iteration, Lesbarkeit): uFog blueGrey statt nightSlate —
 *  Ferne bleibt lesbar; uMist fog (hell) statt dunkel — Nebelschwaden sind
 *  blasse Wisps, keine dunklen Flecken.
 *  K2 (Lane m11-render3d-nebel-senken, Grafik-Todo 1.12): uMist von PAL[7] fog
 *  (Luma 74) auf PAL[6] fogBlue (Luma 52) gedämpft — der Mist-Term der Welt-
 *  Shader (Gewicht bis 0,36, Höhe < 0,5 m fast überall auf dem flachen Moor)
 *  legte eine blasse blaugraue Wasche über nahe Requisiten und Bodendetails.
 *  Die gedämpfte Stufe hält die Wisp-Lektüre, verschiebt nahe Requisiten aber
 *  spürbar weniger Richtung Blassblau (Probe-Kühlheit, siehe Lane-Doku). */
const MOOR_FOG = PAL[4]; // nightSlate — dunkler, klarer Nebel fuer die 50-Grad-Draufsicht (K178)
const MOOR_MIST = PAL[6]; // fogBlue — gedämpfter Dunst für die Schwaden

// --- Nebelband höhenabhängig (K2, Lane m11-render3d-nebel-senken) -----------
/** Grafik-Todo 1.12 „Nebelschwaden in Senken (nicht über nahen Requisiten)“:
 *  scene.fog (Konsumenten: Requisiten-Fog-Patch props.ts ×0,25, Sprites,
 *  Pickups) bekommt ein HÖHENABHÄNGIGES Band — gelesen an der Terrainhöhe
 *  unter dem Spieler (heightNearest): Senke (h ≤ FOG_SENKEN_H) dicht, Kuppe
 *  (h ≥ FOG_KUPPE_H) frei, dazwischen linear. „Nahe Requisiten frei“: fog.near
 *  ≥ FOG_NEAR_SENKE = 14 > 12 (alter Flat-Wert) — Requisiten mit < 14 m
 *  Kameradistanz kriegen NIE einen Fog-Faktor. Rein/testbar (Spiegel für den
 *  Guard-Test); update() lerpt je Frame glatt hin (FOG_BAND_LERP, 0
 *  Allokationen, konvergiert < 60 Frames — Probe settle 120). Nur Dichte
 *  (near/far), KEIN Exposure-Hebel; Farben bleiben an der Palette. */
export const FOG_SENKEN_H = -0.5;
export const FOG_KUPPE_H = 0.25;
export const FOG_NEAR_SENKE = 14;
export const FOG_FAR_SENKE = 42;
export const FOG_NEAR_KUPPE = 16;
export const FOG_FAR_KUPPE = 45;
/** Glättung des Band-Übergangs je Frame (exponentiell, deterministisch). */
export const FOG_BAND_LERP = 0.08;

/** Rein/testbar: Nebelband (scene.fog near/far) für eine Terrainhöhe —
 *  Senken dichter (kleines near/far), Kuppen freier (großes near/far),
 *  außerhalb [FOG_SENKEN_H, FOG_KUPPE_H] geklemmt. Schreibt in `out`
 *  (reviewer-Finding 1: im Frame-Pfad VORALLOCIERT übergeben — 0 Allokationen;
 *  ohne `out` wird ein Objekt erzeugt, nur für Tests/externe Aufrufer). */
const FOG_BAND_SCRATCH = { near: 0, far: 0 };
export function fogBandForHeight(
  h: number,
  out: { near: number; far: number } = { near: 0, far: 0 },
): { near: number; far: number } {
  const t = Math.min(1, Math.max(0, (h - FOG_SENKEN_H) / (FOG_KUPPE_H - FOG_SENKEN_H)));
  out.near = FOG_NEAR_SENKE + (FOG_NEAR_KUPPE - FOG_NEAR_SENKE) * t;
  out.far = FOG_FAR_SENKE + (FOG_FAR_KUPPE - FOG_FAR_SENKE) * t;
  return out;
}

/** Akzent-Lichter: Anzahl-Deckel (§10: Mond + Laterne + ≤ 8 Effekt-Lichter). */
const MAX_ACCENTS = 6;

// --- Laterne am Spieler (Lane m11-render3d-player-light, K2) ----------------
/** Licht-Radius der Material-Reaktion (m) für gepatchte Welt-Materialien
 *  (applyLanternReaction, Boden-Detail/Requisiten-Umfeld — Gameplay-Lesbarkeit).
 *  NICHT mehr der sichtbare Boden-Kreis: der kommt seit Lane
 *  m11-render3d-boden-licht-zielbild aus dem Terrain-Shader
 *  (worldfield.ts LANTERN_GROUND_RADIUS_M = 1,6 m, weicher Falloff). */
export const LANTERN_RADIUS = 12;
/** Laterne-Höhe über dem Boden (m): Handhöhe des Helden. */
export const LANTERN_HEIGHT = 1.7;
/** v3 M1: sichtbarer Laternen-Glow sitzt auf Hand-/Guertelhoehe schraeg
 *  neben dem Helden (nicht mehr auf dem Kopf — der Kopf war vorher vom
 *  Glow verdeckt). Die Lichtposition bleibt LANTERN_HEIGHT. */
export const LANTERN_GLOW_HEIGHT = 0.95;
export const LANTERN_GLOW_OFFSET_X = -0.50;
/** Basis-Intensität des PointLights (vorher 2,8 — ging im Nacht-Exposure-Stand
 *  unter, K1-Vorher dieser Lane). Decay 1,8 → 1,6: der Pool erreicht den Boden
 *  unter dem Held noch klar (Requisiten-Reaktion). */
const LANTERN_INTENSITY = 1.6;
/** Lane m11-look-toon-lichtbaender (Hebel 2): der glatte 15-m-Kreis ist der
 *  Ursache-Kanal der „riesigen weichen Orange-Scheibe" (K0). Das PointLight
 *  bleibt als Grundfüllung INNERHALB des Lichtpools; die Lichtstruktur kommt
 *  aus den gequantelten Toon-Bändern (materials.ts applyToonBands,
 *  TOON_POOL_RADIUS_M = 5,4 m, Lookdev `lightAt`). */
const LANTERN_DIST = 6.0;
const LANTERN_DECAY = 2;
/** Flacker-Frequency der Laterne (vorher 7 Hz @ ±0,14). */
const LANTERN_FLICKER_HZ = 7;
const LANTERN_FLICKER_AMP = 0.16;
/** Glow-Sprite: Kerngröße (m) und Deckel der Additiv-Deckkraft (kein Fullbright,
 *  Near-White-Tor ≤ 4,16 % bleibt). Lane m11-render3d-boden-licht-zielbild
 *  (Vorgabe 09:45Z „Held darin klar sichtbar, nicht überstrahlt“): 0,95 → 0,62 und
 *  0,9 → 0,8 — ZIELBILD: Laternen-Kern ≈ 4 % Bildbreite; der BODEN-Kreis kommt
 *  jetzt aus dem Terrain-Shader (worldfield.ts LANTERN_GROUND_RADIUS_M, vorher:
 *  12-m-Term = Flutlicht) — der Sprite ist nur noch die Quelle.
 *  Art-director R1 (K3, FAIL „Held = Glow-Blob“): 0,62 → 0,42 und 0,8 → 0,6 —
 *  der Kern darf die Held-Silhouette nicht auffressen (Rest-Lesbarkeit hängt
 *  an der Kamera-Lane m11-render3d-kamera-zielbild, Held ~1,4 % → 8-10 %).
 *  Muss 2 (Lane m11-render3d-scene-nacht-ton, Folgeabnahme FAIL R2 „Held nicht
 *  lesbar / Dither-Schachbrett am Poolrand“): 0,42 → 0,38 und 0,6 → 0,5 —
 *  kleiner/weicher; dazu GLOW_INNER_ALPHA (Innenkern deckt max. 72 % statt
 *  100 %) und Dither-Saum 0,65 → 0,9 in makeLanternGlowTexture (Schachbrett
 *  nur noch als schmaler Saum). */
const GLOW_SIZE = 0.46;
const GLOW_OPACITY = 0.58;
/** Muss 2: Innen-Alpha des Glow-Kerns (Band 3/3): 1,0 → 0,72 — der additive
 *  Kern weicht die Silhouette/Deko unterm Glow weniger auf. (Test-Pin.) */
export const GLOW_INNER_ALPHA = 0.72;
/** Muss 2: Dither-Saum an den Band-Kanten (Anteil q−band, ab dem +1 Band mit
 *  Schachbrett dithert): 0,65 → 0,9 — Schachbrett am Poolrand sichtbar
 *  reduziert (Folgeabnahme FAIL R2). (Test-Pin.) */
export const GLOW_DITHER_SEAM = 0.9;
/** Laternen-Körper (Silhouette): Kantenlänge (m) — klein gegen den Glow. */
const BODY_SIZE = 0.44;
/** K3: Gain der Material-Reaktion (Boden-Detail/Requisiten-Umfeld) im Radius —
 *  Deckel: hellste Reaktion = +85 % auf dem Fleck (art-director Runde 2:
 *  „Bodentextur im game-Shot innerhalb ~4–6 m sichtbar aufhellen"), Falloff → 0
 *  am Radius (kein Fullbright, lumaMean außerhalb des Radius unberührt). */
const LANTERN_REACTION_GAIN = 0.85;

/** Rein/testbar: Falloff der Laterne — 1 am/innerhalb des Zentrums, linear bis 0
 *  am Radius, 0 außerhalb („keine Konstante wenn Quelle fehlt", Test K4). */
export function lanternFalloff(dist: number, radius: number = LANTERN_RADIUS): number {
  if (dist >= radius) return 0;
  return Math.min(1, Math.max(0, 1 - dist / radius));
}

/** Folge-Karte #17791 (art-director R2, „mittleres Glow-Band minimal wärmer,
 *  R +1 Stufe"): die Rampen-Endpunkte haben beide R = 255 (lantern UND
 *  lanternWhite) — „R +1" ist dort nicht darstellbar. Implementiert als die
 *  paletten-äquivalente Warm-Stufe auf den MITTLEREN Bändern (1 und 2):
 *  G −1 Stufe (−8 ≈ 255/32), B unverändert → (R−G) wächst um eine Stufe =
 *  sichtbar wärmer, Endpunkte bleiben exakt auf den Palette-Farben. */
const MID_BAND_WARM_STEP = 8;

/** Radialer Glow als DataTexture — PIXEL-STUFEN (art-director K4-Runde 2):
 *  4 Helligkeitsbänder mit Bayer-Dither an den Kanten, NearestFilter — Stil
 *  konsistent zum Billboard-Look, kein glatter Gradient. Kern lantern
 *  (C.lantern, PAL 21), äußerste Zone Richtung lanternWhite (C.lanternWhite,
 *  PAL 13). Kein Canvas → node-/test-sicher. (Export nur für den Test-Pin.) */
export function makeLanternGlowTexture(): THREE.DataTexture {
  const S = 32;
  const core = PAL[C.lantern];
  const halo = PAL[C.lanternWhite];
  const data = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  const BANDS = 4;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - c, y - c) / c; // 0 Zentrum … 1 Ecke
      const i = (y * S + x) * 4;
      const a = 1 - d;
      if (a <= 0) {
        data[i + 3] = 0;
        continue;
      }
      // 4 harte Helligkeitsbänder; Dither NUR in einem schmalen Saum an den
      // Band-Kanten (art-director: „geditherte Kante“) — keine Fleckenteppiche.
      // Muss 2: Saum 0,65 → 0,9 (Schachbrett am Poolrand sichtbar reduziert,
      // Folgeabnahme FAIL R2) — Export-Pin GLOW_DITHER_SEAM.
      const q = a * BANDS;
      let band = Math.min(BANDS - 1, Math.floor(q));
      if (q - band > GLOW_DITHER_SEAM && (x + y) % 2 === 0) band = Math.min(BANDS - 1, band + 1);
      // Muss 2: Innen-Alpha gedeckelt (GLOW_INNER_ALPHA) — Kern weicher:
      // alpha = 0,72 · (band+1)/4 → 0,18 / 0,36 / 0,54 / 0,72 (Kern 0,72 statt 1,0).
      const alpha = GLOW_INNER_ALPHA * ((band + 1) / BANDS);
      const t = band / (BANDS - 1); // 0 = warmer Kern … 1 = helle Außenzone
      const gBase = ((core >> 8) & 255) + (((halo >> 8) & 255) - ((core >> 8) & 255)) * t;
      data[i] = ((core >> 16) & 255) + (((halo >> 16) & 255) - ((core >> 16) & 255)) * t;
      // #17791: mittlere Bänder um eine Warm-Stufe wärmer (R gesättigt → G −1 Stufe)
      data[i + 1] = band === 1 || band === 2 ? gBase - MID_BAND_WARM_STEP : gBase;
      data[i + 2] = (core & 255) + ((halo & 255) - (core & 255)) * t;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** K2 (Lane m11-render3d-lantern-glow-daempfung): Luminanz-Gate des additiven
 *  Glow-Sprites. Quelle (K1 wisp-nahband, gemessen): der Screen-Space-Beitrag
 *  des Sprites verschiebt helle Additiva im Nahband (Wisp-Kern mit−ohne
 *  −23,84° Hue / +15,85 pp warm, Vorher-Basis dieser Lane). Hebel ist NICHT
 *  der Laternen-Lichtkreis auf dem Terrain (PointLight + worldfield-Bodenkreis
 *  + applyLanternReaction bleiben unangetastet), sondern NUR die Art, wie der
 *  Sprite himselft: statt AdditiveBlending (Beitrag = src·a, überstrahlt auch
 *  helle Pixel uneingeschränkt) ein SCREEN-Blend (Beitrag = src·a·(1−dst)):
 *  auf dunklem Nacht-Terrain (dst ≈ 0) praktisch identisch zum bisherigen
 *  additiven Look (Laterne bleibt warm, Lichtkreis unverändert), auf hellen
 *  Additiv-Quellen (Wisp-/Gegner-Kerne, dst ≈ 1) geht der Beitrag gegen 0 —
 *  ein deterministisches Luminanz-Gate ohne zweite Textur/Uniform/Seed.
 *  Das Sprite-Shader-Fragment multipliziert die Textur-Alpha NICHT in RGB
 *  (das macht sonst der SrcAlpha-Blend-Faktor) — applyGlowScreenBlend
 *  premultipliziert deshalb `diffuseColor.rgb * diffuseColor.a` via
 *  onBeforeCompile, damit dst = 0 EXAKT das bisherige additive Ergebnis
 *  reproduziert (glowScreenComposite). */
export const GLOW_SCREEN_BLEND = {
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneMinusDstColorFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor, // Framebuffer-Alpha unverändert
  blendDstAlpha: THREE.OneFactor,
} as const;

/** Rein/testbar: zusammengesetztes Pixel des Screen-Blends — der Beitrag des
 *  Glow-Sprites (Quelle `src`, Deckkraft `alpha`) auf Destination `dst`.
 *  dst = 0 ⇒ identisch zum additiven Blend (src·alpha), dst = 1 ⇒ Beitrag 0
 *  (helle Additiva werden NICHT warm übermalt). */
export function glowScreenComposite(src: number, alpha: number, dst: number): number {
  return dst + src * alpha * (1 - dst);
}

/** Andockstelle im THREE-Sprite-Fragment-Shader (ShaderLib/sprite.glsl.js). */
const GLOW_PREMULTIPLY_NEEDLE = "outgoingLight = diffuseColor.rgb;";
export const GLOW_PREMULTIPLY_SNIPPET =
  "outgoingLight = diffuseColor.rgb * diffuseColor.a;";

/** Konfiguriert ein Material auf den Glow-Screen-Blend (K2, s. oben). Rein
 *  bezüglich des Materials (nur Blend-Faktoren + onBeforeCompile-Patch, keine
 *  Uniforms/Texturen — Test-Pin in tests/render3d-lantern-glow-daempfung.test.ts). */
export function applyGlowScreenBlend(mat: THREE.Material): void {
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = GLOW_SCREEN_BLEND.blendEquation;
  mat.blendSrc = GLOW_SCREEN_BLEND.blendSrc;
  mat.blendDst = GLOW_SCREEN_BLEND.blendDst;
  mat.blendSrcAlpha = GLOW_SCREEN_BLEND.blendSrcAlpha;
  mat.blendDstAlpha = GLOW_SCREEN_BLEND.blendDstAlpha;
  mat.onBeforeCompile = (shader) => {
    if (shader.fragmentShader.includes(GLOW_PREMULTIPLY_SNIPPET)) return; // idempotent
    if (!shader.fragmentShader.includes(GLOW_PREMULTIPLY_NEEDLE)) {
      // Reviewer-Härtung: driftet die Andockstelle bei einem THREE-Upgrade weg,
      // würde der Screen-Blend OHNE Premultiplikation bleiben (Glow bei dst = 0
      // doppelt so hell). Lieut statt stillschweigend falsch zu rendern.
      console.error(
        "lf-lights: Glow-Premultiply-Andockstelle fehlt (THREE-Shader geändert?) — Glow-Screen-Blend ungeschützt.",
      );
      return;
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      GLOW_PREMULTIPLY_NEEDLE,
      GLOW_PREMULTIPLY_SNIPPET,
    );
  };
}

/** Laternen-KÖRPER (art-director K4-Runde 2: „Lanternen-Silhouette unter dem
 *  Glow"): 16² DataTexture — heißer Kern lanternWhite, Cage-Ring lantern,
 *  DÜNNER warmer Rand emberBrown (Runde-2-Korrektur: kein Ink-Schwarz-Rahmen —
 *  las sich als dunkles Loch; warm-dunkel liest sich als Körbchen). Nearest.
 *  Folge-Karte #17791 (R2-Nachbesserung): 1–2 px asymmetrisches Detail —
 *  Deckel (links-lastige Cage-Kante) + Bügel (2 px Haken oben-links),
 *  bricht den perfekten Konzentrik-/Reticle-Eindruck des Glow-Sprites.
 *  (Export nur für den Test-Pin.) */
export function makeLanternBodyTexture(): THREE.DataTexture {
  const S = 16;
  const hot = PAL[C.lanternWhite];
  const cage = PAL[C.lantern];
  const rim = PAL[C.emberBrown];
  const data = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const i = (y * S + x) * 4;
      // #17791: asymmetrisches Detail (Mitte c = 7,5):
      //  - Deckel: 1 px Kante in cage, bewusst links-lastig (x 4–8, 4 px links
      //    / 1 px rechts der Mitte) — liest sich als schräg sitzender Deckel,
      //  - Bügel: 2 px Haken oben-links in emberBrown, knapp AUSSERHALB des
      //    Körpers — Silhouette vor dem Glow, kein zweiter Symmetrie-Ring.
      const isLid = y === 3 && x >= 4 && x <= 8;
      const isHandle = (x === 5 && y === 1) || (x === 4 && y === 2);
      if (d >= 0.85 && !isHandle) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
        continue;
      }
      const col = d < 0.4 ? hot : d < 0.72 ? cage : rim; // Kern / Leuchtkörper / warmer Rand
      const out = isLid ? cage : isHandle ? rim : col;
      data[i] = (out >> 16) & 255;
      data[i + 1] = (out >> 8) & 255;
      data[i + 2] = out & 255;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
/** K4-Härtung (#18367, Reviewer-Empfehlung a): Material-Patch-Lauf UNABHÄNGIG
 *  vom Akzente-Bind — bindAccents endet nach dem Binden (bzw. dem Retry-Ende);
 *  Welt-Materialien, die DANACH in die Szene kommen (lazy erzeugte Details),
 *  bekommen die Laterne-Reaktion jetzt trotzdem. Sparsamer Lauf alle 60
 *  Frames, applyLanternReaction ist idempotent (schon gepatchte skippen). */
export const MATERIAL_PATCH_INTERVAL_FRAMES = 60;

/** K5-Feedback (art-director 4/5): auf Distanz nur Pisagherzen → Intensität/Radius
 *  angehoben, damit der Warm-Fleck im fern-Shot als Fläche lesbar ist. */
const ACCENT_INTENSITY = 3.4;
const ACCENT_DIST = 11;

// --- Glühwürmchen-Punktlichter (Lane m11-render3d-glow-punktlicht, K3) ------
/** Deckel laut Briefing: ≤ 4 aktive Punktlichter im Spielernahbereich. */
export const FIREFLY_LIGHT_COUNT = 4;
/** Auswahl-Radius um den Spieler (m) — kein Welt-Licht: weiter entfernte
 *  Glühwürmchen bekommen KEIN Licht. */
export const FIREFLY_LIGHT_SELECT_RADIUS = 16;
/** Licht-Reichweite je Punktlicht (m) — klein gegen die Laterne (15). */
export const FIREFLY_LIGHT_RADIUS = 7;
/** Basis-Intensität (wird mit fireflyGlow(t) moduliert — der Blitz des Tiers
 *  treibt auch sein Streulicht, deterministisch aus t + Welt-Hash). */
export const FIREFLY_LIGHT_INTENSITY = 2.2;
/** Lichtfarbe: amber (PAL 20) — Glut-Richtung wie fireflyTint, hell genug
 *  für einen sichtbaren Abfall auf Boden/Wasser. Bewusst die WARM-Paletten-
 *  Referenz und NICHT die türkise FX-Licht-SSOT (fxLights.ts): das
 *  Glühwürmchen ist eine warme Glut, keine Pilz-/Wisp-Lichtquelle. */
export const FIREFLY_LIGHT_COLOR = PAL[C.amber];

/** Fragment-Wrap: summiert die ≤ 4 Lichter (xyz Position, w Intensität 0..1)
 *  mit linearem Falloff bis uFireflyRadius und hellt/tönt wie die Laterne-
 *  Reaktion (materials.ts) — nur Streuung, kein Welt-Licht. Prototyp + neuer
 *  main am Dateiende; die alte main wird umbenannt (Verify wie #18368) und
 *  als lfFireflyOrigMain() ZUERST aufgerufen. */
export const FIREFLY_GLSL = `
uniform vec4 uFireflyLights[${FIREFLY_LIGHT_COUNT}]; // xyz Position, w Intensität (0..1)
uniform float uFireflyRadius;
void lfFireflyOrigMain();
void main() {
  lfFireflyOrigMain();
  float lfFfF = 0.0;
  ${Array.from({ length: FIREFLY_LIGHT_COUNT }, (_, i) => `
  lfFfF += uFireflyLights[${i}].w * max(0.0, 1.0 - length(vWorld - uFireflyLights[${i}].xyz) / uFireflyRadius);`).join("\n")}
  lfFfF = min(lfFfF, 1.0);
  // Neutral bei lfFfF = 0 (außerhalb jeder Reichweite: Material UNVERÄNDERT):
  // modische Aufhellung + Warm-Tint Richtung Glut + kleiner additiver Rest,
  // damit auch sehr dunkler Boden (Wasser) den Abfall zeigt.
  gl_FragColor.rgb = gl_FragColor.rgb * (1.0 + 0.7 * lfFfF) * mix(vec3(1.0), vec3(1.15, 0.95, 0.72), lfFfF)
    + vec3(1.0, 0.62, 0.3) * lfFfF * 0.12;
}`;

/** Uniforms der Glühwürmchen-Lichter (Referenz-geteilt in gepatchte
 *  Materialien — ein update() erreicht alle, 0 Allokationen im Frame). */
export interface FireflyUniforms {
  uFireflyLights: { value: THREE.Vector4[] };
  uFireflyRadius: { value: number };
}

/** Licht-Snapshot je aktives Punktlicht (Probe/Beleg, reine Werte). */
export interface FireflyLightInfo { x: number; y: number; z: number; intensity: number }

// --- Leuchtpilz-Punktlichter (Lane m11-render3d-pilz-punktlicht, K1) --------
/** Leucht-Farbe der Pilze: SSOT props.ts PROP_PILZ_EMISSIVE (= Ableitung
 *  FX_LIGHT_V2.pilzEmissive in fxLights.ts) —
 *  direkt IMPORTIERT statt kopiert (Karten #24262 Lane
 *  m11-render3d-pilz-emissive-const und #24441 Lane
 *  m11-render3d-lights-pilz-farb-bind, inhaltlich identisch): der alte
 *  Kopierwert 0x3fd0c9 (Briefing des Pilz-Punktlicht-Briefings) wurde NIE als
 *  Emissive gesetzt — isPilzMesh verglich gegen eine Farbe, die im Laufzeit-
 *  Graph nicht existiert, und alle 3 Pilz-Lichter blieben w=0 (Vorher-Probe,
 *  beides K1/K2). Kopien driften (props.ts wurde 2026-11-29 auf den
 *  Türkis-Licht-Ton umgestellt, die Kopie blieb) — ab jetzt führt die SSOT. Der PointLight-
 *  Farbe folgt automatisch derselbe SSOT-Wert. */
export const PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE;
/** Deckel laut Briefing: Cluster ~2–4 Lichter → 3 aktive Punktlichter im
 *  Spielernahbereich. (Test-Pin: Anzahl begrenzt.) */
export const PILZ_LIGHT_COUNT = 3;
/** Auswahl-Radius um den Spieler (m) — weiter entfernte Cluster kein Licht. */
export const PILZ_LIGHT_SELECT_RADIUS = 14;
/** Mindest-Abstand Cluster↔Spieler (m) für die Licht-Auswahl: Cluster DIREKT
 *  am Spieler stehen im 12-m-Pool der warmen Laterne — dort gilt „max. 1
 *  dominante Lichtquelle pro Bereich" (art-director-Abnahme 2026-11-29):
 *  die Laterne gewinnt, die Pilz-Lichter übernehmen die MITTE (4–14 m).
 *  Nur wenn kein Cluster jenseits der Schwelle liegt, greifen alle. */
export const PILZ_LIGHT_MIN_PLAYER_DIST = 4;
/** Licht-Reichweite je Punktlicht (m) — KLEIN (kein Überstrahlen der nahen
 *  Requisiten). K2 nach art-director-FAIL: 4.0 (Korrektur 1: Radius ↓,
 *  quadratischer Falloff im Patch). */
export const PILZ_LIGHT_RADIUS = 4.0;
/** Basis-Intensität — nach art-director-FAIL (Flutlicht-Washout) auf ~1/3
 *  gekappt (Korrektur 1: ×0.25–0.35 von 4.5). */
export const PILZ_LIGHT_INTENSITY = 1.5;
/** Licht-Höhe über dem Cluster-Boden (m): knapp über dem größten Hut. */
export const PILZ_LIGHT_HEIGHT = 0.45;
/** Cluster-Zellgröße (m): Weltgen-Pilzgruppen sitzen dicht — eine Zelle ≈ ein
 *  Cluster, Cluster-Zentrum = Mittel der Mitglieder. (Test-Pin.) */
export const PILZ_CLUSTER_CELL_M = 2.5;

/** Identifikation eines Leuchtpilz-InstancedMesh OHNE props-Import: beide
 *  Pfade des echten Prop-Layers (propsGltf Fallback UND GLB) setzen Emissive
 *  exakt auf PROP_PILZ_EMISSIVE (= FX_LIGHT_V2.pilzEmissive, props.ts) — kein anderer Typ leuchtet. */
export function isPilzMesh(o: THREE.Object3D): o is THREE.InstancedMesh {
  if (!(o as THREE.InstancedMesh).isInstancedMesh) return false;
  const mesh = o as THREE.InstancedMesh;
  const mat = mesh.material as THREE.MeshToonMaterial | THREE.MeshStandardMaterial | undefined;
  if (!mat) return false;
  if ((mat as THREE.MeshToonMaterial).isMeshToonMaterial === true
    && mat.emissive?.getHex() === PILZ_LIGHT_COLOR) return true;
  return mat.userData?.lfPilz === true || mesh.name === "prop:moor_mushroom";
}

/** Ein Pilz-Instanz-Punkt (Weltkoordinaten, rein/testbar). */
export interface PilzPoint { x: number; y: number; z: number }
/** Ein Cluster: Mittel der Mitglieder (x/z), höchstes Mitglied als Licht-Höhe. */
export interface PilzCluster { x: number; y: number; z: number; count: number }

/** Rein/testbar: deterministisches Zell-Clustering der Pilz-Positionen.
 *  Zellindex = round(pos / cellM) → Cluster-Zentrum = Mittel der Mitglieder,
 *  y = höchstes Mitglied (Licht sitzt über dem größten Hut). Sortierung
 *  deterministisch nach (x, z, −count) — gleicher Seed ⇒ gleiche Reihenfolge. */
export function clusterPilzPositions(
  points: ReadonlyArray<PilzPoint>,
  cellM: number = PILZ_CLUSTER_CELL_M,
): PilzCluster[] {
  const cells = new Map<string, { sx: number; sy: number; sz: number; top: number; n: number }>();
  for (const p of points) {
    const k = `${Math.round(p.x / cellM)}:${Math.round(p.z / cellM)}`;
    let c = cells.get(k);
    if (!c) {
      c = { sx: 0, sy: 0, sz: 0, top: -Infinity, n: 0 };
      cells.set(k, c);
    }
    c.sx += p.x;
    c.sy += p.y;
    c.sz += p.z;
    if (p.y > c.top) c.top = p.y;
    c.n++;
  }
  const out: PilzCluster[] = [];
  for (const c of cells.values()) {
    out.push({ x: c.sx / c.n, y: c.top, z: c.sz / c.n, count: c.n });
  }
  out.sort((a, b) => (a.x - b.x) || (a.z - b.z) || (b.count - a.count));
  return out;
}

/** Rein/testbar: Auswahl der ≤ PILZ_LIGHT_COUNT Pilz-Cluster für die
 *  Punktlichter — wie selectFireflyLights (Distanz aufsteigend, Index-Tiebreak,
 *  allokationsfrei in out), aber mit ABSTANDS-BAND: Cluster näher als
 *  minDist am Spieler werden ÜBERSPRUNGEN, solange mindestens ein Cluster im
 *  Band [minDist, radius] existiert (art-director: max. 1 dominante Lichtquelle
 *  pro Bereich — die warme Laterne gewinnt am Spieler, türkis in der Mitte). */
export function selectPilzClusters(
  centers: ReadonlyArray<{ x: number; y: number }>,
  px: number,
  pz: number,
  out: number[],
): number {
  const r2 = PILZ_LIGHT_SELECT_RADIUS * PILZ_LIGHT_SELECT_RADIUS;
  const min2 = PILZ_LIGHT_MIN_PLAYER_DIST * PILZ_LIGHT_MIN_PLAYER_DIST;
  let farCount = 0;
  for (let i = 0; i < centers.length; i++) {
    const dx = centers[i].x - px;
    const dz = centers[i].y - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min2 && d2 <= r2) farCount++;
  }
  const skip2 = farCount > 0 ? min2 : 0;
  let n = 0;
  for (let i = 0; i < centers.length; i++) {
    const dx = centers[i].x - px;
    const dz = centers[i].y - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2 || d2 < skip2) continue;
    let pos: number;
    if (n < PILZ_LIGHT_COUNT) {
      pos = n;
    } else {
      const w = out[PILZ_LIGHT_COUNT - 1];
      const wdx = centers[w].x - px;
      const wdz = centers[w].y - pz;
      const wd2 = wdx * wdx + wdz * wdz;
      if (d2 > wd2 || (d2 === wd2 && i > w)) continue;
      pos = PILZ_LIGHT_COUNT - 1;
    }
    while (pos > 0) {
      const k = out[pos - 1];
      const kdx = centers[k].x - px;
      const kdz = centers[k].y - pz;
      const kd2 = kdx * kdx + kdz * kdz;
      if (kd2 > d2 || (kd2 === d2 && k > i)) {
        out[pos] = out[pos - 1];
        pos--;
      } else {
        break;
      }
    }
    out[pos] = i;
    if (n < PILZ_LIGHT_COUNT) n++;
  }
  return n;
}

/** Fragment-Wrap der Pilz-Streuung (Muster FIREFLY_GLSL): summiert die ≤ 3
 *  Lichter mit linearem Falloff bis uPilzRadius und tönt kühl-türkis — NEUTRAL
 *  bei lfPzF = 0 (Material UNVERÄNDERT), K2-Sweep-Werte (pilz-sweep.json).
 *  art-director-Abnahme FAIL (Note 2, Flutlicht-Washout): drei Korrekturen —
 *  (1) Falloff QUADRATISCH (q², kein weicher linearer Halo), (2) Luma-Guard:
 *  der Pilz-Tint wirkt nur auf DUNKLE Pixel (k = q²·(1−clamp(luma·1.6))) —
 *  der helle warme Laternenpool bleibt NICHT additiv überstrichen (kein
 *  Gelbgrün-Shift, kein near-white am Pool), (3) Intensität/Radius down
 *  (Sweep 2, pilz-sweep2.json: linear+stark war der einzige +1-pp-Hebel und
 *  genau der Washout). */
export const PILZ_GLSL = `
uniform vec4 uPilzLights[${PILZ_LIGHT_COUNT}]; // xyz Position, w Faktor (0..1)
uniform float uPilzRadius;
void lfPilzOrigMain();
void main() {
  lfPilzOrigMain();
  float lfPzF = 0.0;
  ${Array.from({ length: PILZ_LIGHT_COUNT }, (_, i) => `
  { float q = max(0.0, 1.0 - length(vWorld - uPilzLights[${i}].xyz) / uPilzRadius);
  lfPzF += uPilzLights[${i}].w * q * q; }`).join("\n")}
  lfPzF = min(lfPzF, 1.0);
  float lfPzL = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float lfPzK = lfPzF * (1.0 - clamp(lfPzL * 1.6, 0.0, 1.0));
  gl_FragColor.rgb = gl_FragColor.rgb * (1.0 + 0.4 * lfPzK) * mix(vec3(1.0), vec3(0.8, 1.15, 1.1), lfPzK)
    + vec3(0.25, 0.85, 0.78) * lfPzK * 0.55;
}`;

/** Uniforms der Pilz-Lichter (Referenz-geteilt in gepatchte Welt-Materialien). */
export interface PilzUniforms {
  uPilzLights: { value: THREE.Vector4[] };
  uPilzRadius: { value: number };
}

// --- Fern-Glint-Basis (Lane m11-render3d-pilz-fernglint-basis, K2) ----------
/** AD-Must-fix #25874 (Bodenhoehe-K4): Fern-Glints der Leuchtpilze bleiben ab
 *  Distanz 2-px-Cyan-Punkte OHNE erkennbare Pilz-Basis, teal im Game-Frame
 *  ~0 % statt ZIELBILD ~9.3 %. Fix: an der EXISTIERENDEN pilzLight-Bindung
 *  (selectPilzClusters, ≤ 3 aktive Cluster) hängen sichtbare Quellen — ein
 *  additiver Glow (Glint-Kern) + eine flache Bodenscheibe (Basis) je Cluster,
 *  deren Weltgröße mit der Distanz zum Spieler wächst (DIST_GAIN) und NIE
 *  unter das Minimum fällt (MIN_SIZE): „Distanz-Minimum" — die sichtbare
 *  Größe am Himmel/Boden schrumpft ab Distanz nicht mehr ins Unsichtbare.
 *  Werte-Knöpfe (K1-Gate: teal [6, 12] %, Anker-Glint ≥ 12 px mit Basis):
 *  MIN/GAIN/MAX je Glow und Scheibe + Opacity. Der uPilzLights-Kontrakt und
 *  PILZ_LIGHT_RADIUS/-INTENSITY (fremd gepinnt, tests/render3d-pilz-
 *  punktlicht.test.ts) bleiben unangetastet — das Zielband führt der Glow. */
/** Glow-Kern (Glint): Mindest-Weltgröße (m) — nah ab gedeckelt, fern klein. */
export const PILZ_GLOW_MIN_SIZE_M = 0.45;
/** Lane m11-render3d-pilzglow-kappe-dampf (K2): Das Nahband der sichtbaren
 *  Quelle ist der Ort, an dem Glow + Scheibe dem Auge am größten erscheinen
 *  (Weltgröße/Distanz) und die Kappe zudecken. Bis `PILZ_NEAR_BAND_M` wird die
 *  QUELLE gedämpft (Glow-Größe ×f, Scheiben-Opacity ×f), dahinter bleibt sie
 *  unverändert (`f = 1`) — kein globales Abdunkeln, das Bodenlicht der Scheibe
 *  im Fern-/Mittelband bleibt vollständig. */
export const PILZ_NEAR_BAND_M = 6;
/** Dämpfungs-Floor am Cluster selbst (dist 0): 0,55 = 45 % weniger Quelle im
 *  Nahband, smoothstep bis 1 an `PILZ_NEAR_BAND_M`. */
export const PILZ_NEAR_DAMP_MIN = 0.55;
/** Glow-Kern: Wachstum pro Meter Spieler-Distanz (Sweep-Kandidat, korrigierte
 *  Cluster-Koordinaten: viele Pools im Radius → moderat halten, Band [6,12]). */
export const PILZ_GLOW_DIST_GAIN = 0.06;
/** Glow-Kern: Deckel (m) — kein Flutlicht-Blob. (K2-Dämpfung: 3,5 → 3,0 —
 *  der Fern-Glint bleibt sichtbar, die Fläche des größten Blobs sinkt ~27 %.) */
export const PILZ_GLOW_MAX_SIZE_M = 0.9;
/** Bodenscheibe (Basis): Mindest-Weltgröße (m) — ≥ Glow-Kern, sie trägt den
 *  teal-Pool auf dem Boden (ZIELBILD: „türkis schimmert aus dem Boden"). */
export const PILZ_BASE_MIN_SIZE_M = 0.9;
/** Bodenscheibe: Wachstum pro Meter Spieler-Distanz (K2: 0,20 → 0,24, damit
 *  der breitere Deckel im Mittelband wirklich getragen wird). */
export const PILZ_BASE_DIST_GAIN = 0.09;
/** Bodenscheibe: Deckel (m). K2: 4,5 → 5,5 — die Scheibe wird BREITER und
 *  FAINT (Opacity 0,20): sie bleibt der türkise Bodenpool, liegt aber nicht
 *  mehr als helle Fläche auf der Kappe („Bodenlicht behalten, Kappe entlasten"). */
export const PILZ_BASE_MAX_SIZE_M = 2.2;
/** Additive Deckkraft: Glow-Kern / Bodenscheibe (Lantern-Muster: kein Fullbright).
 *  K2 (pilzglow-kappe-dampf): Scheibe 0,45 → 0,20 — zusammen mit dem weichen
 *  Falloff (makePilzBaseTexture) sinkt der flächige additive Saum, während die
 *  Bodenfläche (breiter exp 1,5-Ramp) als türkiser Pool erhalten bleibt; das
 *  Bodenlicht tragen ohnehin die 3 echten Pilz-Punktlichter (unverändert). */
export const PILZ_GLOW_OPACITY = 0.30;
export const PILZ_BASE_OPACITY = 0.12;
/** Glow-Reichweite (m): ALLE Cluster im Radius bekommen sichtbare Quelle
 *  (Glow + Basis) — bewusst ENTKOPPELT von der ≤3-Licht-Auswahl (deren Band
 *  [4,14] lässt den Cluster am Spieler unbeleuchtet UND die band-selektierten
 *  Cluster liegen oft außerhalb des Kamera-Blicks, Nachher-Messung K2-Iteration:
 *  teal im Game-Frame unverändert). Die sichtbare Quelle folgt der Cluster-
 *  Bindung (existierende pilzLight-Bindung), nicht der Licht-Auswahl. */
export const PILZ_GLOW_RADIUS_M = 20;
/** Pool-Deckel der sichtbaren Quellen (Build-Zeit-Allokation, 0 im Frame). */
export const PILZ_GLOW_MAX_POOLS = 32;

/** Rein/testbar: Weltgröße des Pilz-Glows bei Spieler-Distanz `distM` —
 *  max(MIN, GAIN·dist), Deckel MAX. Kern des Distanz-Minimum-Mechanismus
 *  (K4-Test pinnt: fern ≥ MIN, nah ≤ MAX, monoton). */
export function pilzGlowScaleAt(distM: number): number {
  const d = Math.max(0, distM);
  return Math.min(PILZ_GLOW_MAX_SIZE_M, Math.max(PILZ_GLOW_MIN_SIZE_M, d * PILZ_GLOW_DIST_GAIN));
}

/** Rein/testbar: Weltgröße der Pilz-Bodenscheibe (Muster pilzGlowScaleAt). */
export function pilzBaseScaleAt(distM: number): number {
  const d = Math.max(0, distM);
  return Math.min(PILZ_BASE_MAX_SIZE_M, Math.max(PILZ_BASE_MIN_SIZE_M, d * PILZ_BASE_DIST_GAIN));
}

/** Rein/testbar (K2/K3): Nahband-Dämpfungsfaktor der sichtbaren Quelle in
 *  [PILZ_NEAR_DAMP_MIN, 1]. Smoothstep über `PILZ_NEAR_BAND_M`: am Cluster
 *  (dist 0) der Floor, ab dem Bandende exakt 1 — der Fern-/Mittelbereich und
 *  damit das Bodenlicht außerhalb des Nahbands bleiben unangetastet.
 *  Deterministisch, monoton, ohne Zustand (K3 pinnt die drei Eigenschaften). */
export function pilzNearDampAt(distM: number): number {
  const d = Math.max(0, distM);
  if (d >= PILZ_NEAR_BAND_M) return 1;
  const t = d / PILZ_NEAR_BAND_M;
  const s = t * t * (3 - 2 * t); // smoothstep 0..1
  return PILZ_NEAR_DAMP_MIN + (1 - PILZ_NEAR_DAMP_MIN) * s;
}

/** Anteil des Glow-Kerns am Textur-Radius (0..1): innerhalb dieses Radius
 *  steht die volle Deckkraft (der „heiße Kern"), danach faellt sie weich auf 0.
 *  K2: 0 = reiner Potenz-Falloff ohne Plateau — der Kern ist nur der innerste
 *  Texelring (Glut), die Fläche ≥ 200 Luma bleibt klein. */
export const PILZ_GLOW_CORE_R = 0.05;
/** Weichheit des Glow-Falloffs (Exponent) — Sweep K2, festes Limit, Belege
 *  m11-pilzglow-kappe-sweep-*.json. Runde 1 (core 0): exp4/exp5/exp6 —
 *  exp6 hielt als einziger alle Gates, brach aber den Fremd-Pin „Alpha der
 *  Textur-Mitte == PILZ_GLOW_OPACITY*255" (der Mittel-Texel liegt bei
 *  d = 0,0456, also braucht das Profil ein Mini-Plateau). Runde 2 (core 0,05):
 *  exp7 (Anteil 31,8 %) FAIL, exp8 Peak 0,85 (30,4 %) knapp, exp8 Peak 0,75
 *  (Anteil 26,3 %, Saum 39,6 px, Kontrast 1,243) — Auswahlregel VOR dem Lauf:
 *  kleinster |Kontrast-1,30| unter den PASS-Kandidaten mit Anteil <= 30 %. */
export const PILZ_GLOW_FALLOFF_EXP = 8;
/** Weichheit des Scheiben-Falloffs (Exponent): 1,5 = breiter, flacher Pool
 *  (Bodenlicht bleibt), aber ohne Band-Stufen. */
export const PILZ_BASE_FALLOFF_EXP = 1.5;

/** Textur-Kante des gerenderten Glows in Texeln. AD-Abnahme K4 (Runde 1,
 *  #32752): 32² über 3,0 m = 9,4 cm/Texel gegen 3,1 cm Szenenraster (32/m) —
 *  der Glut-Kern las bei 2560 als Rechteck mit 6-px-Treppen („harte
 *  Textur-Kante"). Darum 96² = 3 m × 32 Texel/m (glatte 1–2-px-Stufen am
 *  Gerätebildschirm); der 32²-Default bleibt fuer den Fremd-Pin
 *  tests/render3d-fernglint-basis.test.ts (dort ist S = 32 einkodiert). */
export const PILZ_GLOW_TEX_SIZE = 96;

/** Radialer Pilz-Glow als DataTexture (Muster makeLanternGlowTexture, 32²).
 *  K2 (pilzglow-kappe-dampf): statt 4 HARTer Helligkeitsbänder mit Dither-Saum
 *  (der als Stufen-/Sticker-Kante um die Kappe las) jetzt ein stetiger
 *  Radial-Falloff: kleiner heißer Kern (PILZ_GLOW_CORE_R, volle Deckkraft) und
 *  ein weicher, monoton fallender Saum (PILZ_GLOW_FALLOFF_EXP) bis Alpha 0.
 *  Der Kern bleibt SSOT-Teal Richtung paleMist (Test-Pin: Hue 160–200°,
 *  Alpha-Mitte = PILZ_GLOW_OPACITY·255) — „Glut" meint hier den dichten,
 *  gesättigten Kern, NICHT einen warmen Farbton: eine warme Kernfarbe wuerde
 *  den Teal-SSOT-Pin (tests/render3d-fernglint-basis.test.ts) und den
 *  türkis-Korridor des ZIELBILDs brechen. (Export nur für den Test-Pin.) */
export function makePilzGlowTexture(size: number = 32): THREE.DataTexture {
  const S = size;
  const ssot = PILZ_LIGHT_COLOR; // PROP_PILZ_EMISSIVE — SSOT, kein Duplikat
  const hot = PAL[C.paleMist]; // kühler Weiß-Kern des Glints
  const data = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const i = (y * S + x) * 4;
      if (d >= 1) { data[i + 3] = 0; continue; }
      const t = Math.min(1, Math.max(0, (d - PILZ_GLOW_CORE_R) / (1 - PILZ_GLOW_CORE_R)));
      const fall = Math.pow(1 - t, PILZ_GLOW_FALLOFF_EXP);
      // Kern: SSOT → paleMist gemischt (heißester Punkt), Saum: reines SSOT-Teal.
      const mix = 0; // kein weisser Kern mehr (ausgebrannter weisser Hof)
      const r = ((ssot >> 16) & 255) + (((hot >> 16) & 255) - ((ssot >> 16) & 255)) * mix;
      const g = ((ssot >> 8) & 255) + (((hot >> 8) & 255) - ((ssot >> 8) & 255)) * mix;
      const b = (ssot & 255) + ((hot & 255) - (ssot & 255)) * mix;
      data[i] = Math.round(r);
      data[i + 1] = Math.round(g);
      data[i + 2] = Math.round(b);
      data[i + 3] = Math.round(PILZ_GLOW_OPACITY * fall * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Bodenscheiben-Textur (K2, neu): SMOOTH-32²-Rampe ohne Bänder/Dither —
 *  Alpha = Pendel^exp (Peak 1, Rand 0); die Deckkraft steckt im
 *  Material-Opacity-Knopf (PILZ_BASE_OPACITY, je Frame nahband-gedämpft),
 *  nicht in der Textur. LinearFilter: der flache Bodenpool soll weich in den
 *  Untergrund auslaufen (der harte 32²-Nearest-Rand war die „Scheiben-Kante"). */
export function makePilzBaseTexture(): THREE.DataTexture {
  const S = 32;
  const ssot = PILZ_LIGHT_COLOR;
  const data = new Uint8Array(S * S * 4);
  const c = (S - 1) / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      const i = (y * S + x) * 4;
      const fall = d >= 1 ? 0 : Math.pow(1 - d, PILZ_BASE_FALLOFF_EXP);
      data[i] = (ssot >> 16) & 255;
      data[i + 1] = (ssot >> 8) & 255;
      data[i + 2] = ssot & 255;
      data[i + 3] = Math.round(fall * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
// --- türkis Irrlicht-Punktlichter (Lane m11-render3d-tuerkis-korridor, K2) ---
/** Kleine echte Punktlichter an den Irrlichtern (Muster selectFireflyLights):
 *  der türkis-Anteil des ZIELBILDs (8,39 %) liest sich auch als LICHT auf
 *  Boden/Wasser — die additiven WISP-Punkte (details.ts, unverändert) leuchten
 *  selbst, hier kommt die Umgebung-Reaktion dazu.
 *
 *  Verteilung (2+2): die Hälfte folgt dem SPIELER (Spielersicht — Offen-Punkt 3
 *  der tuerkis-irrlichter-Lane: die welt-festen Cluster garantieren keine Sicht
 *  aus jeder Spielerposition, dynamische Punktlichter lösen das spielerseitig),
 *  die andere Hälfte sitzt frame-nah am welt-festen ground-Referenz-Frame
 *  (WISP_VIEW_CENTER = CAM_SETUP.ground.target — Mess-/Abnahme-Frame). Auswahl
 *  je Zentrum deterministisch über selectFireflyLights (Distanz aufsteigend,
 *  Gleichstand per Index — kein Zufall), Doppel-Belegung zwischen beiden
 *  Zentren wird vermieden.
 *
 *  Licht-Budget (§10, ehrlich notiert): 4 Lichter, NUR nachts aktiv
 *  (wispNightK ⇒ Intensität 0 bei Dämmerung — dort sind auch die WISP-Punkte
 *  aus). Klein gegen Laterne (15 m) und Akzente (11 m). */
export const WISP_LIGHT_COUNT = 4;
export const WISP_LIGHT_PLAYER_COUNT = 2; // nah am Spieler (Spielersicht)
export const WISP_LIGHT_FRAME_COUNT = 2; // frame-nah am ground-Referenz-Frame
export const WISP_LIGHT_SELECT_RADIUS = 16; // wie FIREFLY_LIGHT_SELECT_RADIUS
/** Licht-Reichweite je Punktlicht (m) — KORREKTUR 1 (K3-Gate): 7 m tönte ganze
 *  Bodenflächen (ground 24,0 % > Korridor 12 % — Pool-Fläche ∝ r²). 3,5 m
 *  halbiert die Reichweite UND viertelt die Pool-Fläche: Ziel ~8 % (ZIELBILD
 *  8,39 %), „kleine echte Punktlichter im Nahbereich". */
export const WISP_LIGHT_RADIUS = 3.5;
/** Basis-Intensität (moduliert mit wispGlow(t) · wispNightK(t) — Puls und
 *  Nacht-Tor der Irrlichter treiben auch ihr Streulicht, deterministisch). */
export const WISP_LIGHT_INTENSITY = 2.2;
/** Lichtfarbe: FLACHE türkis-Farbe (wispTint-AN-Familie, Hue 171°) — dieselbe
 *  Licht-Ausnahme der Palette-Regel wie WISP_TINT_ON (details.ts). Wert kommt
 *  jetzt aus der EINEN v2-FX-Licht-SSOT (`FX_LIGHT_V2.mushroomMirror`,
 *  fxLights.ts): Wisp, Pilz-Kappe und Wasser-Spiegelung sind dieselbe
 *  Lichtquelle, nur an verschiedenen Flächen. Bewusst NICHT aus dem warmen
 *  Glow-Sprite-RGB abgeleitet (Produkt-Falle, Lane-Doku tuerkis-irrlichter
 *  „Umsetzung" Punkt 3). */
export const WISP_LIGHT_COLOR = FX_LIGHT_V2.mushroomMirror;
/** Flacher türkis Tint im sRGB-Raum (Spiegel WISP_TINT_ON) für den Fragment-Wrap:
 *  multiplikativer Cool-Tint + flacher additiver Rest — Neutral bei wF = 0. */
export const WISP_LIGHT_TINT: [number, number, number] = [0.35, 1.0, 0.9];
/** Wrap-Stärke (KORREKTUR 1, K3-Gate 24,0 % > 12 %): Multiplikator 0,7 → 0,4,
 *  additiver Rest 0,12 → 0,06 — halbe Tönungsstärke; zusammen mit r 3,5
 *  (Fläche ∝ r²) ~⅙ der türkis Fläche pro Pool. Begründete Wahl gegen
 *  ZIELBILD 8,39 % (Mitte des Korridors), keine Hand-Loop-Dreherei. */
export const WISP_LIGHT_GAIN = 0.4;
export const WISP_LIGHT_ADD = 0.06;

/** Fragment-Wrap (Muster FIREFLY_GLSL): summiert die ≤ 4 türkis Lichter
 *  (xyz Position, w Intensität 0..1) mit SMOOTHSTEP-Falloff bis uWispRadius
 *  (art-director-Abnahme: linearer Falloff las harte Pool-Kanten lesen —
 *  smoothstep geht weich auf 0, Kante frei; GLSL-ES-1.00-Builtin) und tönt
 *  auf türkis (flache Farbe, Produkt-Falle siehe oben). */
export const WISP_GLSL = `
uniform vec4 uWispLights[${WISP_LIGHT_COUNT}]; // xyz Position, w Intensität (0..1)
uniform float uWispRadius;
void lfWispOrigMain();
void main() {
  lfWispOrigMain();
  float lfWf = 0.0;
  ${Array.from({ length: WISP_LIGHT_COUNT }, (_, i) => `
  lfWf += uWispLights[${i}].w * (1.0 - smoothstep(0.0, uWispRadius, length(vWorld - uWispLights[${i}].xyz)));`).join("\n")}
  lfWf = min(lfWf, 1.0);
  // Neutral bei lfWf = 0 (außerhalb jeder Reichweite: Material UNVERÄNDERT):
  // Cool-Tint Richtung türkis + flacher additiver türkis Rest (auch sehr
  // dunkler Boden/Wasser zeigt den Abfall). Stärke WISP_LIGHT_GAIN/ADD
  // (Korrektur 1, K3-Gate: 7 m/0,7/0,12 überschossen den Korridor — 24,0 %).
  gl_FragColor.rgb = gl_FragColor.rgb * (1.0 + ${WISP_LIGHT_GAIN.toFixed(2)} * lfWf) * mix(vec3(1.0), vec3(${WISP_LIGHT_TINT.map((v) => v.toFixed(2)).join(", ")}), lfWf)
    + vec3(${WISP_LIGHT_TINT.map((v) => v.toFixed(2)).join(", ")}) * lfWf * ${WISP_LIGHT_ADD.toFixed(2)};
}`;

/** Uniforms der Irrlicht-Lichter (Referenz-geteilt in gepatchte Welt-Materialien
 *  — ein update() erreicht alle, 0 Allokationen im Frame). */
export interface WispUniforms {
  uWispLights: { value: THREE.Vector4[] };
  uWispRadius: { value: number };
}

/** Licht-Snapshot je aktives Irrlicht-Punktlicht (Probe/Beleg, reine Werte). */
export interface WispLightInfo { x: number; y: number; z: number; intensity: number }

/** Lazy-Bind: Retry alle 30 Frames, max. 40 Versuche (~20 s @ 60 FPS, bei
 *  niedrigerer FPS proportional länger — akzeptiert, Props laden sonst nie). */
const RETRY_INTERVAL_FRAMES = 30;
const RETRY_MAX_ATTEMPTS = 40;

/** Identifikation des Laternenpfahl-InstancedMesh ohne propsGltf-Import:
 *  Geometrie ist auf targetHeight normiert (2.8 m) → BBox-Höhe 2.4–3.2 m,
 *  Instanzanzahl 10 (Rezept) → 8–12. Baum 5 m/14×, Grab 1.3 m/12×,
 *  Torbogen 3.6 m/3× fallen raus. */
function isLanternPostMesh(o: THREE.Object3D): o is THREE.InstancedMesh {
  if (!(o as THREE.InstancedMesh).isInstancedMesh) return false;
  const mesh = o as THREE.InstancedMesh;
  const bb = mesh.geometry.boundingBox;
  if (!bb) return false;
  const size = IS_LANTERN_TMP;
  bb.getSize(size);
  return size.y >= 2.4 && size.y <= 3.2 && mesh.count >= 8 && mesh.count <= 12;
}
const IS_LANTERN_TMP = new THREE.Vector3();

/** Palette-Hex-Wert → Float-Triple (Welt-Shader arbeiten mit Hex, nicht Index —
 *  Achtung: worldfield.palF nimmt einen Index, hier kommt der Hex-Wert an). */
function palFHex(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

/** Distanznebel-Farbe je Biom [moor, heide, stein]. */
export const BIOME_FOG = [PAL[3], PAL[4], PAL[2]] as const; // nightMid / nightSlate / night
/** Hemisphere-Sky-Tint je Biom [moor, heide, stein].
 *  Muss 1 (Lane m11-render3d-scene-nacht-ton): einen Schritt dunkler gezogen
 *  (nightSlate→nightMid, blueGrey→nightSlate, nightMid→night) — angeglichen
 *  an den Moor-Nacht-Boden (BIOME_TINTS in terrain.ts); hemi.intensity 0,55
 *  unverändert. Props (Toon/Standard) lesen sich als Nacht-Objekte. */
export const BIOME_SKY = [PAL[3], PAL[4], PAL[2]] as const; // nightMid / nightSlate / night
/** Hemisphere-Boden-Tint je Biom [moor, heide, stein] — moor-Zone mit Moor-
 *  Bounce (mossNight statt night), angeglichen an die Moor-Nacht-Tints. */
export const BIOME_GROUND = [PAL[28], PAL[2], PAL[1]] as const; // mossNight / night / nightDeep

/** Muss 1: Moor-Nacht-Tint für den SPIEL-Boden. Das Spiel rendert den Boden
 *  über WorldField (ShaderMaterial, eigener Claim) — dessen Bandrand-Tint
 *  uMoorMarsh steht dort auf PAL 30 marsh (Taggrün-Erbe). WorldField wird
 *  hier NICHT editiert: der Tint wird über die bestehende Mood-Bind
 *  (bindAccents, wie uFog/uMist) auf PAL 29 mossDark gezogen — Luma 50 ≈
 *  0,63 × PAL 30, entsättigt-kühl, exakte Palette-Farbe. (Test-Pin.) */
export const MOOR_MARSH_NIGHT = PAL[29]; // mossDark

/**
 * Rein/testbar (Reviewer-Befund 02:50Z): ersetzt die vier GLSL-Anker des
 * WorldField-`TERRAIN_FRAG` durch das quantisierte Laternen-Band und die
 * Mond-Bänder. `null` = mindestens ein Anker fehlt → es wird bewusst NICHTS
 * gepatcht (kein halber Shader). Der Test pinnt Anker, Ersetzungen (inkl.
 * Gain 1,95 statt 2,1) und den Ein-`main`-Vertrag, damit eine worldfield-Änderung
 * nicht still den Boden-Pool abschaltet.
 */
/** K1 (m11-render3d-laternenpool-kontur): Kanten-Dither des Pool-Bands.
 *  Bayer-4x4-Gitter 24 Zellen/m (~4 cm ≈ 1-2 px) verschiebt die Band-Schwelle
 *  um ±0,08 m — die Isolinie wird ein gestippelter Saum statt einer harten
 *  4-8-px-Treppe. Weltgekoppelt (kein Zeitterm) ⇒ zwischen Frames stabil.
 *  Radius-Budget der Lane (±0,15 m) bleibt eingehalten: 0,08 m << 0,15 m.
 *  (Test-Pins in tests/m11-laternenpool-kontur.test.ts.) */
export class LightsRig {
  readonly moon: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly ambient: THREE.AmbientLight;
  readonly lantern: THREE.PointLight;
  /** K2 (m11-render3d-player-light): sichtbarer Lantern-Kern am Spieler. */
  readonly lanternGlow: THREE.Sprite;
  /** K4 Runde 2: Laternen-Silhouette (Körper unter dem Glow). */
  readonly lanternBody: THREE.Sprite;
  /** K335: fester Licht-Vorrat (genau n PointLights, immer sichtbar). */
  readonly vorrat: LichtVorrat;
  /** K406-neu: EINE 512er-Schattenkarte von oben statt 6x1024-Punktlicht. */
  readonly lanternShadow: THREE.SpotLight;
  readonly lanternShadowTarget: THREE.Object3D;
  /** Warme Akzent-Quellen an Laternenpfählen (nach dem Lazy-Bind gefüllt). */
  readonly accents: { id: string; pos: THREE.Vector3; base: number; distance: number }[] = [];
  private readonly vorratExtern: boolean;
  private readonly moonTarget = new THREE.Object3D();
  private readonly sceneRef: THREE.Scene;
  private bindAttempts = 0;
  private moodBound = false;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly fog: THREE.Fog;
  /** K3: geteilte Laterne-Uniforms für gepatchte Welt-Materialien (Boden-Detail). */
  private readonly lanternUniforms: LanternUniforms = {
    uLanternPos: { value: new THREE.Vector3(0, LANTERN_HEIGHT, 0) },
    uLanternParams: { value: new THREE.Vector2(LANTERN_REACTION_GAIN, LANTERN_RADIUS) },
  };
  /** K3 (glow-punktlicht): ≤ 4 Glühwürmchen-Quellen (Platz im Vorrat). */
  private readonly fireflyUniforms: FireflyUniforms = {
    uFireflyLights: {
      value: Array.from({ length: FIREFLY_LIGHT_COUNT }, () => new THREE.Vector4(0, 0, 0, 0)),
    },
    uFireflyRadius: { value: FIREFLY_LIGHT_RADIUS },
  };
  /** Basen (Build-Zeit, deterministisch): x, z, Grundhöhe, Phase. */
  private fireflyBases: ReadonlyArray<{ x: number; y: number }> | null = null;
  private fireflyBaseYs: number[] = [];
  private fireflyPhases: number[] = [];
  /** Auswahl-Puffer (vorallokiert — 0 Allokation im Frame). */
  private fireflySelectBuf: number[] = [];
  /** K3-Beleg: wie viele Lichter im letzten update aktiv waren. */
  fireflyActiveCount = 0;
  /** K3-Beleg: wie viele Materialien mit der Laterne-Reaktion gepatcht sind. */
  lanternReactionCount = 0;
  /** K1 (pilz-punktlicht): nur noch Shader-Uniforms; Pilze brauchen kein Licht. */
  private readonly pilzUniforms: PilzUniforms = {
    uPilzLights: {
      value: Array.from({ length: PILZ_LIGHT_COUNT }, () => new THREE.Vector4(0, 0, 0, 0)),
    },
    uPilzRadius: { value: PILZ_LIGHT_RADIUS },
  };
  /** Cluster-Zentren (Build-Zeit nach dem Prop-Bind, deterministisch je Seed). */
  private pilzClusters: ReadonlyArray<PilzCluster> | null = null;
  private pilzSelectBuf: number[] = [];
  private pilzBindAttempts = 0;
  private pilzBindSettled = false;
  /** K2 (fernglint-basis): sichtbare Quellen — Glow-Kern (additiver Sprite)
   *  + flache Bodenscheibe (Basis) je Cluster im GLOW-Radius. Pool wird beim
   *  Cluster-Bind lazig auf die Cluster-Anzahl angelegt (Build-Zeit, 0
   *  Allokation im Frame), Deckel PILZ_GLOW_MAX_POOLS. */
  readonly pilzGlows: THREE.Sprite[] = [];
  readonly pilzBases: THREE.Mesh[] = [];
  private readonly pilzGlowTex: THREE.DataTexture;
  private readonly pilzBaseTex: THREE.DataTexture;
  /** Belege: aktive Pilz-Lichter / gefundene Cluster / gepatchte Materialien. */
  pilzActiveCount = 0;
  pilzClusterCount = 0;
  pilzReactionCount = 0;

  /** K2 (tuerkis-korridor): ≤ 4 türkis Quellen — 2 spieler-nah, 2 frame-nah. */
  private readonly wispUniforms: WispUniforms = {
    uWispLights: {
      value: Array.from({ length: WISP_LIGHT_COUNT }, () => new THREE.Vector4(0, 0, 0, 0)),
    },
    uWispRadius: { value: WISP_LIGHT_RADIUS },
  };
  /** Irrlicht-Basen (Build-Zeit, deterministisch — makeWisps, details.ts). */
  private wispBases: ReadonlyArray<{ x: number; y: number }> | null = null;
  private wispBaseYs: number[] = [];
  private wispPhases: number[] = [];
  /** Auswahl-Puffer je Zentrum (vorallokiert — 0 Allokation im Frame). */
  private wispSelectPlayer: number[] = [];
  private wispSelectFrame: number[] = [];
  private wispUsedBuf: number[] = new Array<number>(WISP_LIGHT_COUNT).fill(-1);
  /** K2-Beleg: wie viele Irrlicht-Lichter im letzten update aktiv waren. */
  wispActiveCount = 0;

  /** K2 (schatten-budget): Frame-Zähler für den Schatten-Update-Takt. */
  private moonShadowFrame = 0;
  /** Tablet: nur Mond + Laterne als echte Lichter; Rest als additive Flaeche. */
  private readonly tablet: boolean;
  /** K77: gebackene Probeecke (nur Tablet, Nordwest-Ecke). */
  private bakedCorner: BakedCorner | null = null;
  private bakedCornerStarted = false;

  constructor(scene: THREE.Scene, tablet = false, vorrat?: LichtVorrat) {
    this.tablet = tablet;
    this.sceneRef = scene;
    this.vorratExtern = !!vorrat;
    this.vorrat = vorrat ?? new LichtVorrat(scene, tablet ? VORRAT_TABLET : VORRAT_PC);
    // Umgebungslicht + IBL: kalte Nacht-Basis (B4/A4), Schatten bleiben blau.
    // HemisphereLight bleibt als API/Tint-Objekt erhalten, rendert aber nicht:
    // sie erzeugt auf den VAT-Figuren schwarze Schatten-Kämme. Stattdessen
    // AmbientLight + IBL (Nachtblau in allen Schattenseiten).
    this.hemi = new THREE.HemisphereLight(LIGHT_RIG.hemi.sky, LIGHT_RIG.hemi.ground, LIGHT_RIG.hemi.intensity);
    this.hemi.visible = false;
    scene.add(this.hemi);
    // K79: Tablet ohne PMREM-IBL (zu teuer auf Adreno: alle PBR-Materialien
    // sampelten CubeUV), Aufhellung angehoben statt 3,5x zu hell wie vorher.
    this.ambient = new THREE.AmbientLight(LIGHT_RIG.hemi.sky, LIGHT_RIG.hemi.intensity * 1.9);
    scene.add(this.ambient);
    if (this.tablet) {
      // K293: Ersatz fuer das fehlende PMREM-IBL des Tablets auf senkrechten
      // Suedflaechen (Mausoleum-Oberwand lag sonst als glattes Blau im Schatten).
      const fill = new THREE.DirectionalLight(0xa8c4e0, 4.2);
      fill.position.set(0, 7, -28);
      fill.target.position.set(0, 0, 0);
      scene.add(fill);
      scene.add(fill.target);
    }
    if (!this.tablet) {
      scene.environment = makeNightEnvironmentTexture();
      scene.environmentIntensity = LIGHT_RIG.env.intensity;
    }

    // Mond: kalt, von oben links, weiche PCF-Schatten (B3).
    this.moon = new THREE.DirectionalLight(LIGHT_RIG.moon.color, LIGHT_RIG.moon.intensity);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(LIGHT_RIG.moon.mapSize, LIGHT_RIG.moon.mapSize);
    const mb = LIGHT_RIG.moon.bounds;
    this.moon.shadow.camera.left = -mb;
    this.moon.shadow.camera.right = mb;
    this.moon.shadow.camera.top = mb;
    this.moon.shadow.camera.bottom = -mb;
    this.moon.shadow.camera.near = 1;
    this.moon.shadow.camera.far = 90;
    this.moon.shadow.bias = -0.0008;
    this.moon.shadow.normalBias = 0.03;
    // v3-KAMERA K56-Licht Friedhof: weicher Mond-Schatten (PCF-Radius) statt harter Kante.
    this.moon.shadow.radius = LIGHT_RIG.moon.shadowRadius;
    this.moon.shadow.camera.updateProjectionMatrix();
    this.moon.shadow.autoUpdate = false;
    this.moon.shadow.needsUpdate = true;
    scene.add(this.moon);
    scene.add(this.moonTarget);
    this.moon.target = this.moonTarget;

    // Laterne am Spieler: Platz 1 im festen Vorrat. K406-neu: kein
    // 6-Seiten-Punktlicht-Schatten mehr; EINE 512er-Schattenkarte kommt vom
    // Spot 4 m ueber dem Boden an der Laterne, Blick senkrecht nach unten.
    this.lantern = this.vorrat.lights[0];
    this.lantern.color.setHex(LIGHT_RIG.lantern.color);
    this.lantern.distance = LIGHT_RIG.lantern.distance;
    this.lantern.decay = LIGHT_RIG.lantern.decay;
    this.lantern.castShadow = false;
    this.lanternShadowTarget = new THREE.Object3D();
    this.lanternShadowTarget.name = "laterne-schatten-ziel";
    scene.add(this.lanternShadowTarget);
    this.lanternShadow = new THREE.SpotLight(
      LIGHT_RIG.lantern.color, 0, LIGHT_RIG.lantern.shadowRange,
      THREE.MathUtils.degToRad(LIGHT_RIG.lantern.shadowAngleDeg * 0.5),
      LIGHT_RIG.lantern.spotPenumbra, LIGHT_RIG.lantern.spotDecay,
    );
    this.lanternShadow.name = "laterne-schatten";
    this.lanternShadow.castShadow = true;
    this.lanternShadow.shadow.mapSize.set(LIGHT_RIG.lantern.shadowMap, LIGHT_RIG.lantern.shadowMap);
    this.lanternShadow.shadow.camera.near = 0.1;
    this.lanternShadow.shadow.camera.far = LIGHT_RIG.lantern.shadowRange + 0.5;
    this.lanternShadow.shadow.bias = -0.0015;
    this.lanternShadow.shadow.normalBias = 0.04;
    this.lanternShadow.shadow.intensity = LIGHT_RIG.lantern.shadowStrength;
    this.lanternShadow.shadow.radius = tablet ? 2.0 : 2.4;
    this.lanternShadow.shadow.autoUpdate = false;
    this.lanternShadow.shadow.needsUpdate = true;
    // Nur Layer 2 wirft in die Laternenkarte (Gegner, Grabsteine, Mira, Bauten).
    this.lanternShadow.shadow.camera.layers.set(2);
    this.lanternShadow.layers.enable(1);
    this.lanternShadow.target = this.lanternShadowTarget;
    scene.add(this.lanternShadow);

    // K2 (fernglint-basis): Texturen EINMALIG; Sprites/Scheiben werden lazig
    // beim Cluster-Bind angelegt (ensurePilzGlowPool) — Build-Zeit-Allokation,
    // 0 im Frame. K2 (pilzglow-kappe-dampf): Glow = weicher Kern-Falloff,
    // Scheibe = eigene breite Smooth-Rampe (keine Band-/Dither-Kante).
    this.pilzGlowTex = makePilzGlowTexture(PILZ_GLOW_TEX_SIZE);
    this.pilzBaseTex = makePilzBaseTexture();

    // K2/K4: sichtbare Quelle = Laternen-KÖRPER (Silhouette, Pixel-Bänder) +
    // additiver Glow (Pixel-Stufen) an der Lichtposition — die Quelle muss im
    // Nah-Shot mit Körper ablesbar sein (art-director Runde 2: „Blob schwebt").
    this.lanternGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeLanternGlowTexture(),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: GLOW_OPACITY,
    }));
    // K2 (lantern-glow-daempfung): Screen-Blend statt reinem Additiv —
    // Beitrag des Sprites auf hellen Additiva (Wisp-/Gegner-Kerne) dämpfen,
    // Terrain-Look bei dst ≈ 0 unverändert (Konstanten applyGlowScreenBlend).
    applyGlowScreenBlend(this.lanternGlow.material);
    this.lanternGlow.scale.set(GLOW_SIZE, GLOW_SIZE, 1);
    this.lanternGlow.renderOrder = 3; // über Billboards (2) — Quelle nie verdeckt
    scene.add(this.lanternGlow);
    this.lanternBody = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeLanternBodyTexture(),
      transparent: true,
      depthWrite: false,
    }));
    this.lanternBody.scale.set(BODY_SIZE, BODY_SIZE, 1);
    this.lanternBody.renderOrder = 4; // Körper über dem Glow-Kern
    scene.add(this.lanternBody);

    // Distanznebel: dunkles Moor (dichter gezogen, Range lighting-mood K2),
    // Hintergrund bleibt Nacht — FARBE wird per setBiome() auf die Zone gemischt.
    this.fog = new THREE.Fog(MOOR_FOG, 12, 44);
    scene.fog = this.fog;
    scene.background = new THREE.Color(0x0a1019); // Nachtblau
  }

  // Scratch-Farben (0 Allokationen im Frame — §10)
  private readonly fogScratch = new THREE.Color();
  private readonly bgScratch = new THREE.Color();
  private readonly skyScratch = new THREE.Color();
  private readonly groundScratch = new THREE.Color();

  /**
   * Biom-Tint (K2): Nebel-/Hintergrund-/Hemisphere-Farben aus den Zonen-Gewichten
   * an der Spielerposition mischen. Gewichte kommen deterministisch aus dem worldgen-Seed.
   */
  setBiome(weights: ArrayLike<number>): void {
    let r = 0;
    let g = 0;
    let b = 0;
    const mix = (colors: readonly number[], out: THREE.Color): void => {
      r = 0; g = 0; b = 0;
      for (let i = 0; i < colors.length; i++) {
        const c = colors[i];
        const w = weights[i] ?? 0;
        r += w * ((c >> 16) & 0xff);
        g += w * ((c >> 8) & 0xff);
        b += w * (c & 0xff);
      }
      out.setRGB(r / 255, g / 255, b / 255);
    };

    const fog = this.fog;
    if (fog) {
      mix(BIOME_FOG, this.fogScratch);
      // v3 Kamera/Himmel (STIL.md): entsaettigter, kalter Nachtnebel; am
      // Horizont identisch mit dem Himmel (weicher Uebergang ohne Kante).
      // K178 (50-Grad-Draufsicht): oberer Bildrand ist Boden, kein Himmel;
      // dunkler/klarer Nebel statt graublauem Schleier.
      this.fogScratch.multiplyScalar(0.38);
      const fl = 0.2126 * this.fogScratch.r + 0.7152 * this.fogScratch.g + 0.0722 * this.fogScratch.b;
      this.fogScratch.r = fl + (this.fogScratch.r - fl) * 0.42;
      this.fogScratch.g = fl + (this.fogScratch.g - fl) * 0.42;
      this.fogScratch.b = fl + (this.fogScratch.b - fl) * 0.42;
      fog.color.copy(this.fogScratch);
      // Hintergrund = Nebel-Horizont, spürbar dunkler (Himmel über dem Dunst).
      this.bgScratch.copy(this.fogScratch).multiplyScalar(0.55);
      (this.sceneRef.background as THREE.Color).copy(this.bgScratch);
    }
    mix(BIOME_SKY, this.skyScratch);
    this.hemi.color.copy(this.skyScratch);
    // v3-KAMERA: Ambient entsaettigt (kuehles Graublau statt sattem Nachtblau) —
    // Schatten bleiben kalt, kippen aber nicht ins Blaue.
    const ambL = 0.2126 * this.skyScratch.r + 0.7152 * this.skyScratch.g + 0.0722 * this.skyScratch.b;
    this.ambient.color.setRGB(
      ambL + (this.skyScratch.r - ambL) * 0.45,
      ambL + (this.skyScratch.g - ambL) * 0.45,
      ambL + (this.skyScratch.b - ambL) * 0.45,
    );
    mix(BIOME_GROUND, this.groundScratch);
    this.hemi.groundColor.copy(this.groundScratch);
  }

  /** Folgt dem Spieler (Laterne exakt, Mond-Frame mitverschieben gegen Shadow-Swimming). */
  update(px: number, pz: number, t: number, lanternK = 1): void {
    // K2 (schatten-budget): Schatten-Pass nur im MOON_SHADOW_TAKT-Raster
    // anfordern (rein: moonShadowNeedsUpdate) — amortisiert halbiert das die
    // Schatten-Dreiecke/Calls, max. 1 Frame alte Schatten-Map.
    this.moonShadowFrame++;
    if (this.tablet) {
      // Tablet: Mondlicht/Schatten einmalig in die 128-m-Weltkarte backen
      // (Feldmitte, 2048er Karte) — kein Schatten-Pass je Bild.
      this.moonTarget.position.set(64, 0, 64);
      this.moon.position.set(64, 0, 64).addScaledVector(CLEAN_MOON_DIR, MOON_DIST);
    } else if (moonShadowNeedsUpdate(this.moonShadowFrame)) {
      this.moon.shadow.needsUpdate = true;
    }
    if (this.moonShadowFrame % 60 === 1) {
      // Statische Schattenwerfer (Bauten, Baeume, Mauern) zusaetzlich auf
      // Layer 2 heben, damit die Laternenkarte sie sieht; Layer 0 bleibt fuer
      // den Mond unveraendert. Spaet geladene Props werden so nachgezogen.
      this.sceneRef.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.castShadow || (o.name || "").startsWith("fig3d-")) return;
        m.layers.enable(2);
      });
    }
    this.lantern.position.set(px, LIGHT_RIG.lantern.height, pz);
    const flicker = Math.sin(t * LIGHT_RIG.lantern.flickerHz) * LIGHT_RIG.lantern.flickerAmp;
    // K178: auf dem Tablet ist die Laterne das einzige dynamische Licht und
    // war fuer die 50-Grad-Draufsicht zu schwach (Boden/Heldin kaum lesbar).
    const lk = Math.max(0, Math.min(1, lanternK));
    const gesamt = LIGHT_RIG.lantern.intensity * (1 + flicker) * (this.tablet ? 1.35 : 1) * lk;
    this.lantern.intensity = gesamt * LIGHT_RIG.lantern.pointFactor;
    this.lanternShadow.intensity = gesamt * LIGHT_RIG.lantern.spotFactor;
    if (this.tablet && !this.bakedCornerStarted) {
      const bc = installBakedCorner(this.sceneRef, [CLEAN_MOON_DIR.x, CLEAN_MOON_DIR.y, CLEAN_MOON_DIR.z]);
      if (bc) { this.bakedCorner = bc; this.bakedCornerStarted = true; }
    }
    if (this.bakedCorner) this.bakedCorner.update(this.lantern.intensity, this.lantern.distance, this.lantern.decay);
    // K2: Glow-Sprite + Laternen-Körper kleben an der Lichtquelle (gleiche
    // Position, Flacker-syncrone Größe — Kern atmet mit, kein Pulsieren).
    this.lanternGlow.position.set(px + LANTERN_GLOW_OFFSET_X, LANTERN_GLOW_HEIGHT, pz + 0.02);
    this.lanternBody.position.copy(this.lanternGlow.position);
    const breathe = 1 + flicker * 0.5;
    this.lanternGlow.scale.set(GLOW_SIZE * breathe, GLOW_SIZE * breathe, 1);

    if (!this.tablet) {
      this.moonTarget.position.set(px, 0, pz);
      // Mond oben links, Frame wandert mit (Schatten-Swimming-Grenze).
      this.moon.position
        .set(px, 0, pz)
        .addScaledVector(CLEAN_MOON_DIR, MOON_DIST);
    }

    // K349: Nebelzustand (Zeit, Miras Spur, Laterne) fuer den Post-Nebel.
    updateBodenNebelState(px, pz, t, {
      x: this.lantern.position.x,
      y: this.lantern.position.y,
      z: this.lantern.position.z,
      intensity: this.lantern.intensity,
    });
    // K361: Licht-Slots 1-3 aus dem K335-Vorrat (ohne Mira-Laterne/Held-Licht,
    // das sitzt schon in Slot 0). Stand des letzten Bildes, weich mit fade.
    let nebelSlot = 1;
    for (const platz of this.vorrat.stand()) {
      if (nebelSlot > 3) break;
      if (platz.platz === 0 || !platz.quelle || platz.quelle === "held" || platz.intensity <= 0) continue;
      const l = this.vorrat.lights[platz.platz];
      if (!l) continue;
      setBodenNebelLicht(nebelSlot, l.position.x, l.position.y, l.position.z, Math.min(1.2, platz.intensity / 11), [l.color.r, l.color.g, l.color.b]);
      nebelSlot++;
    }

    // K2 (nebel-senken): Nebelband an die Terrainhöhe unter dem Spieler
    // koppeln — Senke dicht, Kuppe frei, nahe Requisiten immer frei (near ≥ 14).
    // Glatter exponentieller Übergang (deterministisch, 0 Allokationen —
    // reviewer-Finding 1: voralloziertes Scratch-Objekt statt Rückgabe-Allokation).
    const band = fogBandForHeight(heightNearest(px, pz), FOG_BAND_SCRATCH);
    this.fog.near += (band.near - this.fog.near) * FOG_BAND_LERP;
    this.fog.far += (band.far - this.fog.far) * FOG_BAND_LERP;

    this.bindAccents();
    // K4-Härtung (#18367): Material-Patch entkoppelt vom Retry-Fenster.
    this.patchMaterialsTick();

    // K3 (glow-punktlicht): ≤ 4 Glühwürmchen-Punktlichter deterministisch um
    // den Spieler verteilen — Position = Basis + Drift(t), Intensität =
    // fireflyGlow(t) (der Blitz des Tiers treibt das Streulicht). Reine
    // Funktionen aus t + Welt-Hash: gleicher Tick ⇒ bitgleiches Licht.
    this.updateFireflyLights(px, pz, t);
    // K2 (tuerkis-korridor): türkis Irrlicht-Punktlichter (2 Spieler + 2 Frame).
    this.updateWispLights(px, pz, t);

    // K1 (pilz-punktlicht): ≤ 3 türkise Punktlichter an den dem Spieler
    // nächsten Pilz-Clustern — gleiche Determinismus-Verträge wie oben.
    this.updatePilzLights(px, pz, t);
    // K2 (fernglint-basis): sichtbare Quellen (Glow + Bodenscheibe) für ALLE
    // Cluster im GLOW-Radius — Distanz-Minimum, separat von der Licht-Auswahl.
    this.updatePilzGlows(px, pz);

    // K3: gepatchte Materialien (Boden-Detail) reagieren auf die Laterne —
    // Position + Flacker-Gain in die geteilten Uniforms (Referenz-geteilt).
    this.lanternUniforms.uLanternPos.value.copy(this.lantern.position);
    this.lanternUniforms.uLanternParams.value.x = LANTERN_REACTION_GAIN * (1 + flicker) * lk;


    // K335: Laterne fest auf Platz 1 melden.
    this.vorrat.melde({
      id: "laterne",
      pos: this.lantern.position,
      farbe: LIGHT_RIG.lantern.color,
      staerke: this.lantern.intensity,
      reichweite: this.lantern.distance,
      vorrang: 1e6,
      decay: LIGHT_RIG.lantern.decay,
    });

    // Akzent-Lichter flackern mit Phase (kein Synchron-Flirren), Basis ACCENT_INTENSITY
    for (let i = 0; i < this.accents.length; i++) {
      const a = this.accents[i];
      const staerke = LIGHT_RIG.accent.intensity + Math.sin(t * 6.3 + i * 2.1) * 1.2 + Math.sin(t * 11.7 + i) * 0.4;
      this.vorrat.melde({
        id: a.id,
        pos: a.pos,
        farbe: LIGHT_RIG.accent.color,
        staerke,
        reichweite: a.distance,
        vorrang: 0.9,
      });
    }

    // Eigenstaendige Szenen (Buehne/Proben) treiben den Vorrat selbst; die
    // App ruft vorrat.update(dt, camera) am Ende des Bildes auf.
    if (!this.vorratExtern) this.vorrat.update(1 / 30, null);
  }

  /**
   * K406-neu: Schattenkamera 4 m ueber dem Boden an der Laterne, Blick nach
   * unten; Matrix und Tiefenkarte fuer den Tablet-Boden mitziehen.
   */
  syncLanternShadow(_t: number, _groundY: number, _dt: number, _tablet = false): void {
    const s = this.lanternShadow;
    const p = this.lantern.position;
    const gy = heightNearest(p.x, p.z);
    const sh = LIGHT_RIG.lantern.shadowHeight;
    s.position.set(p.x, gy + sh, p.z);
    this.lanternShadowTarget.position.set(p.x, gy, p.z);
    this.lanternShadowTarget.updateMatrixWorld();
    s.updateMatrixWorld();
    s.shadow.updateMatrices(s);
    s.shadow.needsUpdate = true;
    const map = s.shadow.map?.depthTexture ?? null;
    LANTERN_SHADOW.uLanternShadowMap.value = map;
    LANTERN_SHADOW.uLanternShadowMatrix.value.copy(s.shadow.matrix);
    LANTERN_SHADOW.uLanternShadowOn.value = map ? 1 : 0;
  }

  /**
   * K3 (glow-punktlicht): die ≤ FIREFLY_LIGHT_COUNT dem Spieler nächsten
   * Glühwürmchen bekommen die echten Punktlichter; die geteilten Uniforms
   * tragen dieselben Werte für die gepatchten Welt-Shader (Terrain/Wasser/
   * Boden-Detail). Allokationsfrei: Basen einmalig, Auswahl in Puffer.
   */
  private updateFireflyLights(px: number, pz: number, t: number): void {
    if (this.fireflyBases === null) {
      // Build-Zeit (erster update-Aufruf): Basen + Phasen aus dem Welt-Hash.
      const flies = makeFireflies();
      this.fireflyBases = flies;
      this.fireflyBaseYs = flies.map((f) => fireflyGroundY(f) + fireflyHover(f));
      this.fireflyPhases = flies.map((f) => detailSwayPhase(f.x, f.y));
      this.fireflySelectBuf = new Array<number>(Math.max(1, flies.length)).fill(0);
    }
    const bases = this.fireflyBases;
    const n = selectFireflyLights(
      bases, px, pz, FIREFLY_LIGHT_COUNT, FIREFLY_LIGHT_SELECT_RADIUS, this.fireflySelectBuf,
    );
    this.fireflyActiveCount = n;
    const uniforms = this.fireflyUniforms.uFireflyLights.value;
    for (let i = 0; i < FIREFLY_LIGHT_COUNT; i++) {
      const u = uniforms[i];
      if (i < n) {
        const bi = this.fireflySelectBuf[i];
        const base = bases[bi];
        const drift = fireflyDrift(t, this.fireflyPhases[bi]);
        const glow = fireflyGlow(t, this.fireflyPhases[bi]);
        const x = base.x + drift[0];
        const y = this.fireflyBaseYs[bi] + drift[1];
        const z = base.y + drift[2];
        if (!this.tablet) {
          this.vorrat.melde({
            id: `glueh-${bi}`,
            pos: { x, y, z },
            farbe: FIREFLY_LIGHT_COLOR,
            staerke: LIGHT_RIG.firefly.intensity * glow,
            reichweite: FIREFLY_LIGHT_RADIUS,
            vorrang: 0.55,
          });
        }
        u.set(x, y, z, glow);
      } else {
        u.set(0, 0, 0, 0);
      }
    }
  }

  /** Probe/Beleg: aktive Lichter als reine Werte (Sichtprüfung vor/nach). */
  get fireflyLightInfo(): FireflyLightInfo[] {
    return this.fireflyUniforms.uFireflyLights.value.map((u) => ({
      x: u.x, y: u.y, z: u.z, intensity: u.w,
    }));
  }

  /** Probe/Beleg: aktive Pilz-Lichter als reine Werte (x/y/z, Intensität). */
  get pilzLightInfo(): FireflyLightInfo[] {
    return this.pilzUniforms.uPilzLights.value.map((u) => ({
      x: u.x, y: u.y, z: u.z, intensity: u.w,
    }));
  }

  /**
   * K2 (fernglint-basis): Pool der sichtbaren Pilz-Quellen auf `n` Cluster
   * anlegen (lazy, Build-Zeit nach dem Prop-Bind — deterministisch je Seed).
   * Glow = additiver Sprite (renderOrder wie lanternGlow), Basis = flache
   * Scheibe mit eigener Smooth-Rampe (Basis unterm Glint, AD #25874; K2:
   * eigene Textur + nahband-gedämpfte Opacity statt Band-Dither). 0 Allokation
   * im Frame: dieser Lauf läuft EINMAL nach dem Binden.
   */
  private ensurePilzGlowPool(n: number): void {
    const target = Math.min(n, PILZ_GLOW_MAX_POOLS);
    while (this.pilzGlows.length < target) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.pilzGlowTex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }));
      glow.renderOrder = 3; // wie lanternGlow — Quelle nie verdeckt
      glow.visible = false;
      this.sceneRef.add(glow);
      this.pilzGlows.push(glow);
      const base = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: this.pilzBaseTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: PILZ_BASE_OPACITY,
        }),
      );
      base.rotation.x = -Math.PI / 2;
      base.renderOrder = 2;
      base.visible = false;
      this.sceneRef.add(base);
      this.pilzBases.push(base);
    }
  }

  /**
   * K2 (fernglint-basis): sichtbare Quellen für ALLE Cluster im GLOW-Radius —
   * Distanz-Minimum: Weltgröße = max(MIN, GAIN·dist) ≤ MAX (deterministisches
   * Kamera-Distanz-Proxy Spieler-Distanz, gleicher Tick ⇒ bitgleich). Der
   * Glint schrumpft ab Distanz nicht mehr ins Unsichtbare und hat eine
   * erkennbare Bodenscheibe als Basis (AD #25874). Allokationsfrei.
   */
  private updatePilzGlows(px: number, pz: number): void {
    const clusters = this.pilzClusters;
    if (!clusters || clusters.length === 0) {
      for (let i = 0; i < this.pilzGlows.length; i++) {
        this.pilzGlows[i].visible = false;
        this.pilzBases[i].visible = false;
      }
      return;
    }
    let slot = 0;
    for (let j = 0; j < clusters.length && slot < this.pilzGlows.length; j++) {
      const c = clusters[j];
      const dist = Math.hypot(c.x - px, c.z - pz);
      if (dist > PILZ_GLOW_RADIUS_M) continue;
      // K2 (pilzglow-kappe-dampf): Nahband-Dämpfung — im Nahband (dist <
      // PILZ_NEAR_BAND_M) schrumpft der Glow-Kern und die Scheibe wird
      // transparenter; ab dem Bandende exakt 1 (Fern-/Mittelband unverändert,
      // Bodenlicht dort vollständig). Kein Zustand, 0 Allokation.
      // Aufploppen-Fix: am Radiusrand weich auf 0 ausblenden (kein Sprung).
      const edge = Math.min(1, Math.max(0, (PILZ_GLOW_RADIUS_M - dist) / 6));
      const damp = pilzNearDampAt(dist) * edge * edge * (3 - 2 * edge);
      const glow = this.pilzGlows[slot];
      glow.position.set(c.x, c.y + PILZ_LIGHT_HEIGHT + 0.2, c.z);
      const gs = pilzGlowScaleAt(dist) * damp;
      glow.scale.set(gs, gs, 1);
      glow.visible = true;
      const base = this.pilzBases[slot];
      base.position.set(c.x, c.y + 0.05, c.z);
      const bs = pilzBaseScaleAt(dist);
      base.scale.set(bs, bs, 1);
      const bm = base.material as THREE.MeshBasicMaterial;
      bm.opacity = PILZ_BASE_OPACITY * damp;
      base.visible = true;
      slot++;
    }
    for (; slot < this.pilzGlows.length; slot++) {
      this.pilzGlows[slot].visible = false; // außerhalb des Glow-Radius aus
      this.pilzBases[slot].visible = false;
    }
  }

  /**
   * K1 (pilz-punktlicht): die ≤ PILZ_LIGHT_COUNT dem Spieler nächsten
   * Pilz-Cluster bekommen die echten Punktlichter; die geteilten Uniforms
   * tragen dieselben Werte für die gepatchten Welt-Shader (Terrain/Wasser/
   * Boden-Detail). Cluster-Bau LAZY nach dem Prop-Bind (bindAccents), danach
   * rein abhängig von (px, pz, t) — gleicher Tick ⇒ bitgleiches Licht.
   */
  private updatePilzLights(px: number, pz: number, t: number): void {
    const clusters = this.pilzClusters;
    if (clusters === null || clusters.length === 0) {
      this.pilzActiveCount = 0;
      for (let i = 0; i < PILZ_LIGHT_COUNT; i++) {
        this.pilzUniforms.uPilzLights.value[i].set(0, 0, 0, 0);
      }
      return;
    }
    const centers = clusters.map((c) => ({ x: c.x, y: c.z }));
    if (this.pilzSelectBuf.length < centers.length) {
      this.pilzSelectBuf = new Array<number>(centers.length).fill(0);
    }
    const n = selectPilzClusters(centers, px, pz, this.pilzSelectBuf);
    this.pilzActiveCount = n;
    const uniforms = this.pilzUniforms.uPilzLights.value;
    for (let i = 0; i < PILZ_LIGHT_COUNT; i++) {
      const u = uniforms[i];
      if (i < n) {
        const c = clusters[this.pilzSelectBuf[i]];
        // Sanftes, deterministisches Pulsieren (Phase aus dem Welt-Hash des
        // Cluster-Zentrums) — kein Synchron-Flirren, Basis-Puls spürbar klein.
        const ph = detailSwayPhase(Math.round(c.x * 8), Math.round(c.z * 8));
        const pulse = 0.82 + 0.18 * Math.sin(t * 1.7 + ph * 6.283);
        const inten = pulse;
        // K335: Pilze sind reine Bodenflecken; die leuchtende Scheibe traegt
        // die Wirkung, kein eigenes PointLight.
        u.set(c.x, c.y + PILZ_LIGHT_HEIGHT, c.z, inten);
      } else {
        u.set(0, 0, 0, 0);
      }
    }
  }

  /**
   * K2 (tuerkis-korridor): die ≤ WISP_LIGHT_COUNT Irrlicht-Punktlichter —
   * 2 dem Spieler nächste + 2 dem ground-Referenz-Frame nächste Irrlicht-Basis
   * (Muster updateFireflyLights). Position = Basis + Grundhöhe (Wasserlinie) +
   * Schwebehöhe + Drift(t), Intensität = WISP_LIGHT_INTENSITY · wispGlow(t) ·
   * wispNightK(t) — Puls und Nacht-Tor der Irrlichter treiben das Streulicht.
   * Reine Funktionen aus t + Welt-Hash: gleicher Tick ⇒ bitgleiches Licht.
   * Allokationsfrei: Basen einmalig, Auswahl in vorallokierte Puffer.
   */
  private updateWispLights(px: number, pz: number, t: number): void {
    if (this.wispBases === null) {
      // Build-Zeit (erster update-Aufruf): Basen + Höhen + Phasen (makeWisps).
      const wisps = makeWisps();
      this.wispBases = wisps;
      this.wispBaseYs = wisps.map((w) => Math.max(0.02, heightNearest(w.x, w.y)) + wispHover(w));
      this.wispPhases = wisps.map((w) => detailSwayPhase(w.x, w.y));
      this.wispSelectPlayer = new Array<number>(Math.max(1, wisps.length)).fill(0);
      this.wispSelectFrame = new Array<number>(Math.max(1, wisps.length)).fill(0);
    }
    const bases = this.wispBases;
    const nP = selectFireflyLights(
      bases, px, pz, WISP_LIGHT_PLAYER_COUNT, WISP_LIGHT_SELECT_RADIUS, this.wispSelectPlayer,
    );
    const nF = selectFireflyLights(
      bases, WISP_VIEW_CENTER_X, WISP_VIEW_CENTER_Z, WISP_LIGHT_FRAME_COUNT,
      WISP_LIGHT_SELECT_RADIUS, this.wispSelectFrame,
    );
    const night = wispNightK(t);
    const uniforms = this.wispUniforms.uWispLights.value;
    // Doppel-Belegung vermeiden: eine Basis bekommt höchstens EIN Licht —
    // Frame-Picks, die bereits von einem Spieler-Pick belegt sind, werden
    // übersprungen (nachrangig: der Spieler steht im Vordergrund).
    // Allokationsfrei: Beleg-Markierung in vorallokiertem Puffer (leere Slots
    // = -1), KEINE Closures im Frame-Pfad (reviewer-Fund, Muster
    // updateFireflyLights: inline arbeiten).
    const used = this.wispUsedBuf;
    for (let i = 0; i < WISP_LIGHT_COUNT; i++) used[i] = -1;
    let li = 0;
    for (let s = 0; s < 2 && li < WISP_LIGHT_COUNT; s++) {
      const sel = s === 0 ? this.wispSelectPlayer : this.wispSelectFrame;
      const n = s === 0 ? nP : nF;
      for (let i = 0; i < n && li < WISP_LIGHT_COUNT; i++) {
        const bi = sel[i];
        let dup = false;
        for (let k = 0; k < WISP_LIGHT_COUNT; k++) {
          if (used[k] === bi) {
            dup = true;
            break;
          }
        }
        if (dup) continue;
        used[li] = bi;
        const base = bases[bi];
        const drift = wispDrift(t, this.wispPhases[bi]);
        const glow = wispGlow(t, this.wispPhases[bi]) * night;
        const x = base.x + drift[0];
        const y = this.wispBaseYs[bi] + drift[1];
        const z = base.y + drift[2];
        if (!this.tablet) {
          const staerke = LIGHT_RIG.wisp.intensity * glow;
          if (staerke > 0) {
            this.vorrat.melde({
              id: `wisp-${bi}`,
              pos: { x, y, z },
              farbe: WISP_LIGHT_COLOR,
              staerke,
              reichweite: WISP_LIGHT_RADIUS,
              vorrang: 0.7,
            });
          }
        }
        uniforms[li].set(x, y, z, glow);
        li++;
      }
    }
    for (; li < WISP_LIGHT_COUNT; li++) {
      uniforms[li].set(0, 0, 0, 0);
    }
    // Beleg: aktiv = Intensität > 0 (Nacht-Tor ⇒ alle aus ⇒ 0 aktiv).
    let active = 0;
    for (let i = 0; i < WISP_LIGHT_COUNT; i++) if (uniforms[i].w > 0) active++;
    this.wispActiveCount = active;
  }

  /** Probe/Beleg: aktive Irrlicht-Lichter als reine Werte (Sichtprüfung). */
  get wispLightInfo(): WispLightInfo[] {
    return this.wispUniforms.uWispLights.value.map((u) => ({
      x: u.x, y: u.y, z: u.z, intensity: u.w,
    }));
  }

  /**
   * Lazy-Bind: Welt-Uniforms (uLightDir/uFog/uMist, referenzgeteilt mit
   * Terrain/Wasser/Details) einmalig auf die Moor-Stimmung setzen und die
   * Laternenpfahl-Instanzen suchen. Props laden async (GLB-Fetch) → Retry
   * alle 30 Frames, max. 40 Versuche (~20 s), danach akzeptierter Zustand.
   * (Material-Patching läuft zusätzlich entkoppelt in patchMaterialsTick —
   * #18367: auch NACH diesem Fenster erscheinen Materialien werden gepatcht.)
   */
  private bindAccents(): void {
    const accentsBound = this.accents.length > 0;
    let doAccents = false;
    if (!accentsBound) {
      this.bindAttempts++;
      if (this.bindAttempts <= RETRY_MAX_ATTEMPTS * RETRY_INTERVAL_FRAMES
        && this.bindAttempts % RETRY_INTERVAL_FRAMES === 1) {
        doAccents = true; // sparsam traversieren (Muster unverändert)
      }
    }
    // K1 (pilz-punktlicht): eigenes sparsames Retry-Fenster — Pilz-Meshes
    // können (GLB-Pfad) NACH den Laternenpfählen erscheinen; nach ~20 s gilt
    // der Ist-Stand als accepted (Muster bindAccents).
    const doPilz = !this.pilzBindSettled
      && (++this.pilzBindAttempts) % RETRY_INTERVAL_FRAMES === 1;
    if (!doAccents && !doPilz) return;

    const postMeshes: THREE.InstancedMesh[] = [];
    const pilzMeshes: THREE.InstancedMesh[] = [];
    this.sceneRef.traverse((o) => {
      if (isLanternPostMesh(o)) postMeshes.push(o as THREE.InstancedMesh);
      else if (isPilzMesh(o)) pilzMeshes.push(o as THREE.InstancedMesh);
      // Welt-Materials: geteilte Mood-Uniforms auf Moor-Stimmung ziehen (einmalig)
      const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (mat && mat.uniforms) {
        // K3: Materialien OHNE eigene Laterne (Boden-Detail) auf die geteilten
        // Laterne-Uniforms patchen — Terrain/Wasser/Billboards überspringen
        // sich selbst (Eigener-Term-Erkennung in applyLanternReaction).
        // K5-Härtung (#18368): mit Replace-Verifikation + Rollback.
        if (this.patchLanternReaction(mat)) this.lanternReactionCount++;
        const set = (name: string, c: number) => {
          const u = mat.uniforms[name]?.value as THREE.Vector3 | undefined;
          if (u && (u as unknown as { isVector3?: boolean }).isVector3) {
            const f = palFHex(c);
            u.set(f[0], f[1], f[2]);
          }
        };
        if (mat.uniforms.uLightDir) {
          (mat.uniforms.uLightDir.value as THREE.Vector3).copy(CLEAN_MOON_DIR);
          this.moodBound = true;
        }
        if (mat.uniforms.uFog) set("uFog", MOOR_FOG);
        if (mat.uniforms.uMist) set("uMist", MOOR_MIST);
        // Muss 1: Boden-Bandrand-Tint des WorldField-Terrains (uMoorMarsh,
        // number[3] statt Vector3) auf Moor-Nacht ziehen — MOOR_MARSH_NIGHT.
        const marsh = mat.uniforms.uMoorMarsh;
        if (marsh && Array.isArray(marsh.value)) {
          const mf = palFHex(MOOR_MARSH_NIGHT);
          marsh.value = [mf[0], mf[1], mf[2]];
          this.moodBound = true;
        }
      }
    });

    // Laternenpfahl-Positionen → warme Akzent-Lichter (Kopf ≈ 2.3 m).
    // K5-Feedback (art-director 4/5): auf Distanz nur Pisagherzen → Intensität/
    // Radius angehoben, damit der Warm-Fleck im fern-Shot als Fläche lesbar ist.
    if (doAccents && !this.tablet) {
      for (const mesh of postMeshes) {
        for (let i = 0; i < mesh.count && this.accents.length < MAX_ACCENTS; i++) {
          mesh.getMatrixAt(i, this.matrix);
          this.matrix.decompose(this.pos, this.quat, this.scale);
          this.accents.push({
            id: `akzent-${this.accents.length}`,
            pos: new THREE.Vector3(this.pos.x, this.pos.y + 2.3, this.pos.z),
            base: LIGHT_RIG.accent.intensity,
            distance: LIGHT_RIG.accent.distance,
          });
        }
      }
    }

    // K1 (pilz-punktlicht): Pilz-Instanz-Positionen → Cluster-Zentren
    // (deterministisch je Seed, clusterPilzPositions) — Basis für die
    // Licht-Auswahl in updatePilzLights.
    if (doPilz) {
      const pts: PilzPoint[] = [];
      for (const mesh of pilzMeshes) {
        // K2 (fernglint-basis, Sweep-Beleg fernglint-sweep.json): Instanz-Matrizen
        // sind CHUNK-LOKAL — das Cluster-Bindung braucht WELT-Positionen
        // (matrixWorld · instanceMatrix). Vorher: Cluster landeten 60-100 m
        // versetzt im Feld (Sweep-Rig-Beleg firstPos [72.7, 82.0] bei Spieler
        // [7.2, 18.2]) — die Pilz-Lichter/Glows trafen nie die sichtbaren
        // Cluster (AD-Befund #25874 „2-px-Glints ohne Basis" hatte diese
        // Ursache mit unter sich).
        mesh.updateMatrixWorld(true);
        this.pilzWorldM.copy(mesh.matrixWorld);
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, this.matrix);
          this.pilzWorldInst.multiplyMatrices(this.pilzWorldM, this.matrix)
            .decompose(this.pos, this.quat, this.scale);
          pts.push({ x: this.pos.x, y: this.pos.y, z: this.pos.z });
        }
      }
      this.pilzClusters = clusterPilzPositions(pts, PILZ_CLUSTER_CELL_M);
      this.pilzClusterCount = this.pilzClusters.length;
      // K2 (fernglint-basis): Pool der sichtbaren Quellen an die Cluster anpassen.
      this.ensurePilzGlowPool(this.pilzClusters.length);
      if (this.pilzBindAttempts > RETRY_MAX_ATTEMPTS * RETRY_INTERVAL_FRAMES) {
        this.pilzBindSettled = true; // Ist-Stand accepted (Muster bindAccents)
      }
    }
  }

  private readonly pos = new THREE.Vector3();
  /** K2 (fernglint-basis): Scratch für die Welt-Matrix-Verkettung des
   *  Cluster-Binds (chunk-lokale Instanz-Matrizen → Welt-Positionen). */
  private readonly pilzWorldM = new THREE.Matrix4();
  private readonly pilzWorldInst = new THREE.Matrix4();

  /** K4-Härtung (#18367): Frame-Zähler des entkoppelten Material-Patch-Laufs. */
  private patchTick = 0;

  /**
   * K4-Härtung (#18367): sparsamer Material-Patch-Lauf, UNABHÄNGIG vom
   * bindAccents-Retry-Fenster (das endet mit dem Binden bzw. nach ~20 s).
   * Idempotent: applyLanternReaction überspringt gepatchte/fremde Materialien;
   * der Lauf kostet nur alle 60 Frames einen Traverse.
   */
  private patchMaterialsTick(): void {
    this.patchTick++;
    if (this.patchTick % MATERIAL_PATCH_INTERVAL_FRAMES !== 1) return;
    this.sceneRef.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (mat && mat.uniforms) {
        if (this.patchLanternReaction(mat)) this.lanternReactionCount++;
        // K3 (glow-punktlicht): Streulicht der Glühwürmchen-Punktlichter in
        // dieselben Welt-Shader bringen (Terrain/Wasser/Boden-Detail).
        this.patchFireflyReaction(mat);
        // K1 (pilz-punktlicht): türkise Pilz-Streuung in dieselben Welt-Shader
        // (komponiert Laterne → Glühwürmchen → Pilz → orig, genau EIN main).
        if (this.patchPilzReaction(mat)) this.pilzReactionCount++;
        // K2 (tuerkis-korridor): türkis Streulicht der Irrlicht-Punktlichter —
        // komponiert NACH dem Firefly-Wrap (immer der letzte void main()).
        this.patchWispReaction(mat);
      }
    });
  }

  /**
   * K3 (glow-punktlicht): hängt den FIREFLY-GLSL-Wrap an ein Welt-Shader-
   * Material (braucht vWorld + einen Einstiegspunkt). Andockpunkt ist IMMER
   * der letzte `void main()` (bei lantern-gepatchten Materialien der äußere
   * Laterne-Wrap) — dadurch komponieren Laterne → Glühwürmchen → orig in
   * beliebiger Patch-Reihenfolge und es bleibt genau EIN main.
   * Verify wie #18368: nach dem Wrap GENAU ein void main(); sonst Rollback
   * (Original-Shader, Uniforms weg, dauerhaft übersprungen).
   */
  private patchFireflyReaction(mat: THREE.Material): boolean {
    if (mat.userData.lfFireflyRejected) return false;
    const sm = mat as THREE.ShaderMaterial;
    if (!sm.isShaderMaterial || !sm.fragmentShader) return false;
    if (mat.userData.lfFireflyApplied) return false;
    const src = sm.fragmentShader;
    if (src.includes("uFireflyLights")) return false; // schon gepatcht
    if (!LF_VWORLD_DECL_RE.test(src)) return false; // braucht Welt-Position (Grenz-Regex, kein vWorldW-Praefix-Match)
    const ENTRY = "void main()";
    const idx = src.lastIndexOf(ENTRY);
    if (idx < 0) return false;
    let patched = src.slice(0, idx) + "void lfFireflyOrigMain()" + src.slice(idx + ENTRY.length);
    patched += FIREFLY_GLSL;
    const ok = patched.split(ENTRY).length - 1 === 1
      && patched.includes("lfFireflyOrigMain();");
    if (!ok) {
      mat.userData.lfFireflyRejected = true;
      return false;
    }
    mat.userData.lfFireflyApplied = true;
    sm.uniforms.uFireflyLights = this.fireflyUniforms.uFireflyLights;
    sm.uniforms.uFireflyRadius = this.fireflyUniforms.uFireflyRadius;
    sm.fragmentShader = patched;
    sm.needsUpdate = true;
    return true;
  }

  /**
   * K1 (pilz-punktlicht): hängt den PILZ-GLSL-Wrap an ein Welt-Shader-Material
   * (Muster patchFireflyReaction, gleiche Verträge): Andockpunkt = letzter
   * `void main()` (äußerster Wrap der bisherigen Kette Laterne → Glühwürmchen
   * → Pilz), Verify GENAU EIN main nach dem Wrap, sonst Rollback + dauerhaft
   * übersprungen. Neutral außerhalb der Pilz-Reichweite (uPilzLights.w = 0).
   */
  private patchPilzReaction(mat: THREE.Material): boolean {
    if (mat.userData.lfPilzRejected) return false;
    const sm = mat as THREE.ShaderMaterial;
    if (!sm.isShaderMaterial || !sm.fragmentShader) return false;
    if (mat.userData.lfPilzApplied) return false;
    const src = sm.fragmentShader;
    if (src.includes("uPilzLights")) return false; // schon gepatcht
    if (!LF_VWORLD_DECL_RE.test(src)) return false; // braucht Welt-Position (Grenz-Regex, kein vWorldW-Praefix-Match)
    const ENTRY = "void main()";
    const idx = src.lastIndexOf(ENTRY);
    if (idx < 0) return false;
    let patched = src.slice(0, idx) + "void lfPilzOrigMain()" + src.slice(idx + ENTRY.length);
    patched += PILZ_GLSL;
    const ok = patched.split(ENTRY).length - 1 === 1
      && patched.includes("lfPilzOrigMain();");
    if (!ok) {
      mat.userData.lfPilzRejected = true;
      return false;
    }
    mat.userData.lfPilzApplied = true;
    sm.uniforms.uPilzLights = this.pilzUniforms.uPilzLights;
    sm.uniforms.uPilzRadius = this.pilzUniforms.uPilzRadius;
    sm.fragmentShader = patched;
    sm.needsUpdate = true;
    return true;
  }

  private patchWispReaction(mat: THREE.Material): boolean {
    if (mat.userData.lfWispRejected) return false;
    const sm = mat as THREE.ShaderMaterial;
    if (!sm.isShaderMaterial || !sm.fragmentShader) return false;
    if (mat.userData.lfWispApplied) return false;
    const src = sm.fragmentShader;
    if (src.includes("uWispLights")) return false; // schon gepatcht
    if (!LF_VWORLD_DECL_RE.test(src)) return false; // braucht Welt-Position (Grenz-Regex, kein vWorldW-Praefix-Match)
    const ENTRY = "void main()";
    const idx = src.lastIndexOf(ENTRY);
    if (idx < 0) return false;
    let patched = src.slice(0, idx) + "void lfWispOrigMain()" + src.slice(idx + ENTRY.length);
    patched += WISP_GLSL;
    const ok = patched.split(ENTRY).length - 1 === 1
      && patched.includes("lfWispOrigMain();");
    if (!ok) {
      mat.userData.lfWispRejected = true;
      return false;
    }
    mat.userData.lfWispApplied = true;
    sm.uniforms.uWispLights = this.wispUniforms.uWispLights;
    sm.uniforms.uWispRadius = this.wispUniforms.uWispRadius;
    sm.fragmentShader = patched;
    sm.needsUpdate = true;
    return true;
  }

  /**
   * K5-Härtung (#18368, Reviewer-Empfehlung b): Replace-Verifikation beim
   * Shader-Wrap. applyLanternReaction ersetzt das ERSTE „void main()" — greift
   * der Replace nicht (z. B. erstes Vorkommen in einem Kommentar), entstünde
   * ein Shader mit ZWEI mains. Hier am Call-Site verifiziert; bei Misserfolg
   * wird der Patch vollständig zurückgerollt (Shader/Flag/Uniforms) und das
   * Material dauerhaft übersprungen (kein needsUpdate-Churn alle 60 Frames).
   * Bekannte Grenze (reviewer-Nit 1, bewusst konservativ): steht ein
   * „void main()" in einem Kommentar NACH dem realen main, wird ein korrekter
   * Patch als FAIL gewertet (Zählung 2) — Folge ist nur die verlorene
   * Laternen-Reaktion, nie ein kaputter Shader.
   * Saubere Fix-Stelle wäre materials.ts (fremder Claim) — Bedarf ist in
   * ~/.dispatch/requests.md eingetragen.
   */
  private patchLanternReaction(mat: THREE.Material): boolean {
    if (mat.userData.lfLanternRejected) return false;
    const sm = mat as THREE.ShaderMaterial;
    const src = sm.fragmentShader;
    if (!applyLanternReaction(mat, this.lanternUniforms)) return false;
    const patched = sm.fragmentShader;
    const ok = patched.includes("void lfLanternOrigMain()")
      && patched.split("void main()").length - 1 === 1;
    if (ok) return true;
    // Rollback: Original-Zustand wiederherstellen, Material auf Rejected setzen.
    sm.fragmentShader = src;
    sm.needsUpdate = true;
    delete sm.uniforms.uLanternPos;
    delete sm.uniforms.uLanternParams;
    delete mat.userData.lfLanternApplied;
    mat.userData.lfLanternRejected = true;
    return false;
  }

  /** Für den Test-Pin: wurde die Welt-Stimmung gebunden? */
  get moodBoundToTerrain(): boolean {
    return this.moodBound;
  }
}
