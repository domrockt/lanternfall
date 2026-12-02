/**
 * HD-2D-Renderer-Proto (M11-proto) — Sicht-Stand (Lane m11-proto-sight, K1).
 *
 * Eigenständiger Entry NEBEN dem Phaser-Spiel (kein Umbau der Phaser-Szenen):
 * - Vite dev:  http://<host>:<port>/src/render3d/index.html
 * - Das echte Szenen-Schalten (?r=three) kommt in der Anbindungs-Karte NACH m11-split.
 *
 * K2 (m11-render3d-sim-bind): Quellen-Injektion — `createRenderer({ simSource })`
 * nimmt eine SimSource; ohne Injektion bleibt die Mock-Quelle Fallback mit
 * deutlichem Status-Flag („sim MOCK (debug)“ im lf3d-status + __lf3d.simSource).
 * K3 bindet die echte Sim-Kette (src/sim/*) über src/render3d/simSource.ts an.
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
import { debugCreateMockSource, type SimSource } from "./mockSim";
import { createSimBindSource, enableBindCombat, setHitStopDefault, SimBindSource } from "./simSource";
import { FxLayer } from "./fx";
// Lane m11-render3d-weapon-vfx-live K2: gemalte Schuss-/Signatur-Sprites am
// ECHTEN Waffenfeuer der Bind-Quelle (plan-getriebener Vertrag, fx.ts-Kopf).
import { WEAPON_VFX_IDS, weaponVfxPlan } from "./weaponsVfx";
import type { WeaponVfxPlan, WeaponVfxQuadSpec } from "./weaponsVfx";
import { SimEventsBridge } from "./simEventsBridge";
import { SimEventRing, SIM_EVENT, type SimEvent, type SimEventHandler } from "../sim/events";
import { pxToM } from "../sim/units";
import { POWERUP_OFFER_SEED, PowerupsLayer } from "./powerups";
import { PickupsLayer } from "./pickups";
// Lane m11-render3d-cheststage-live-wiring (K2): Truhe-Bühne im Spiel-Entry —
// Spawn/Öffnung aus der echten Truhen-Kette der Bind-Quelle (chestSpawnEvents/
// chestOpenEvents), Optik (Rezept/Bake/Shader/SSOT-Maschine) unverändert.
import { ChestStage } from "./chest";
import type { BindChestOpenEvent, BindChestSpawnEvent, BindCombatMode } from "./simSource";
import { biomeWeights } from "../worldgen/biome";
import { WORLD_SEED } from "./terrain";
import { LightsRig } from "./lights";
import { PostPipeline } from "./post";
import { BillboardLayer, TYPE_CLASS_IDS } from "./billboards";
// K1 (Lane m11-render3d-hero-gameentry-bind): Held im Spiel-Entry — SSOT-Lade-
// Pfad (FIGURE_SHEET_SOURCES inkl. HERO_SOURCE_PATCHES) + Bindung aus der Sim-Sicht.
import { HeroLayer } from "./hero";
import type { HeroId } from "./hero";
import { WorldField, cellAt, findWalkableAnchor, heightNearest } from "./worldfield";
import { DetailLayer, wispRuinAnchors } from "./details";
// K1 (Lane m11-render3d-grasebene-einbau): Gras-Ebene im Default-Pfad —
// Set-Dressing-Hebel 5 der Lookdev-Leiter (Mesh/Shader/Placement unveraendert
// aus grass.ts, hier nur Verdrahtung wie DetailLayer).
import { createGrassField, type GrassLantern } from "./grass";
import { PropFieldGltf, PROP_BASE_URL, PROP_GLB_BINDINGS, PROP_GLB_EXTRAS, type PropsStatus } from "./propsGltf";
import { BOSS_IDS, BossBillboardLayer, WORLD_HEIGHT_M, BOSS_SPAWN_ANCHOR_FRONT_M, BOSS_SPAWN_ANCHOR_SIDE_M, bootBellGolemPropProbe, bootMoorQueenPropProbe, loadBossTextures } from "./bosses";
import {
  createHudOverlay,
  demoHudCoreState,
  hudContentScaleStep,
  hudDisplayScale,
  hudDisplaySize,
  hudOverlaySize,
  hudShownScale,
  hudViewModelWithBoss,
  LevelupPanelFeed,
  type LevelupPanelFields,
  levelupCardIndexAtClient,
  levelupOfferSeed,
  setLevelupPanelSource,
  type BossBannerFields,
  type BossBannerViewModel,
  type HudStateSource,
} from "./hud";
import { BOSSES } from "../data/bosses";
import { evolutionReadyList } from "../logic/evolution";
import { generateOffers, type Offer } from "../logic/levelup";
import type { EvoReadyItem } from "../ui/hud-core";
import { SeededRng } from "../logic/rng";

// Lane m11-render3d-res-query (FIX 2 aus m11-proto-device-r2): Stufen-Schaltung
// per Query-Param `?res=native|75|50|host` — native ist der Gerät-Standard
// (2560×1600, Redmi Pad); `host` (1280×720) dient NUR der Host-Aufnahme in der
// Fenster-Auflösung (Sicht-Belege m11-proto-sight), keine Gerätestufe.
//
// K1 (Lane m11-render3d-res-stufen-auto): OHNE `?res` wählt der Entry die
// automatische Stufe (pickAutoResStage) statt fest `native`; dafür die kleinen
// Stufen `640` (640×360) und `960` (960×540). K0-Messung (Vorher): native in
// einem 640×360-Fenster liefert HP-Box 4,95 CSS-px, in 960×540 7,43 px —
// beides unlesbar. `?res=…` gewinnt unverändert IMMER.
const RES_STAGES = {
  native: { w: 2560, h: 1600 },
  "75": { w: 1920, h: 1200 },
  "50": { w: 1280, h: 800 },
  host: { w: 1280, h: 720 },
  "960": { w: 960, h: 540 },
  "640": { w: 640, h: 360 },
} as const;
type ResStage = keyof typeof RES_STAGES;

/** HUD-Kern-Messlatte (K0): die HP-Box der hud-core-Zone ist 9 Content-px hoch. */
export const HUD_HP_BOX_CONTENT_PX = 9;
/** Lesbarkeitsgrenze (Briefing/Karte #34018): HUD-Kern >= 8 CSS-px. */
export const HUD_MIN_HP_CSS_PX = 8;

/**
 * HP-Box-Höhe einer Stufe in CSS-px bei gegebenem Viewport — exakt die Skala,
 * die `resize()` (main.ts:889-911) anwendet: Inhaltsskala k =
 * hudContentScaleStep(Backing), Anzeigeskala shown = hudShownScale(
 * hudDisplayScale(...)). Rein (kein DOM) — K1/K4-Test pinnt sie.
 */
export function hudHpBoxCss(
  viewW: number, viewH: number, stage: { w: number; h: number }, dpr: number,
): number {
  const scale = hudDisplayScale(viewW, viewH, stage.w, stage.h, dpr);
  const shown = hudShownScale(viewW, viewH, stage.w, stage.h, scale);
  return HUD_HP_BOX_CONTENT_PX * hudContentScaleStep(stage.w, stage.h) * shown;
}

/**
 * Automatische Stufen-Wahl (K1, rein + deterministisch): die GRÖSSTE Stufe
 * (Fläche), deren HP-Box in CSS-px >= HUD_MIN_HP_CSS_PX bleibt. Erfüllt keine
 * Stufe die Grenze, gewinnt die mit der größten HP-Box-Höhe (kleinste Stufe) —
 * nie die unlesbare native.
 *
 * Vorher/Nachher belegt (K0/K3): Zielgerät 1280 CSS × dpr 2 → native 9,0 px →
 * native gewinnt (bitgleich). 1280×720 dpr 1 → native 8,1 px → ebenfalls
 * unverändert. 960×540 dpr 1 → native 6,08 px < 8 → `960` (9,0 px).
 * 640×360 dpr 1 → nur `640` erreicht 9,0 px.
 */
export function pickAutoResStage(
  viewW: number, viewH: number, dpr: number,
): ResStage {
  if (!(viewW > 0) || !(viewH > 0) || !(dpr > 0)) return "native";
  let best: ResStage | null = null;
  let bestArea = -1;
  let fallback: ResStage = "native";
  let fallbackHp = -1;
  for (const name of Object.keys(RES_STAGES) as ResStage[]) {
    const s = RES_STAGES[name];
    const hp = hudHpBoxCss(viewW, viewH, s, dpr);
    const area = s.w * s.h;
    if (hp > fallbackHp) {
      fallback = name;
      fallbackHp = hp;
    }
    if (hp >= HUD_MIN_HP_CSS_PX && area > bestArea) {
      best = name;
      bestArea = area;
    }
  }
  return best ?? fallback;
}

function resolveResStage(): ResStage {
  const value = new URLSearchParams(location.search).get("res");
  if (value === null || value === "") {
    // K1: keine Vorgabe → automatische Stufe (HUD-Lesbarkeit vor Gerätebild).
    return pickAutoResStage(
      window.innerWidth, window.innerHeight,
      typeof devicePixelRatio === "number" ? devicePixelRatio : 1,
    );
  }
  if (value in RES_STAGES) return value as ResStage;
  console.warn(`?res=${value} unbekannt — erlaubt: ${Object.keys(RES_STAGES).join("|")}; verwende native`);
  return "native";
}

// K1 (Lane m11-render3d-main-bossmirror-live): im Browser wie bisher per Query
// (?res=native|75|50|host, Standard native); in node (Tests, K4) gibt es kein
// location → fester Standard, das Modul bleibt importierbar.
const RES_STAGE: ResStage = typeof location === "undefined" ? "native" : resolveResStage();
const LOW_RES_W = RES_STAGES[RES_STAGE].w;
const LOW_RES_H = RES_STAGES[RES_STAGE].h;
const FOV = 25; // Leitfaden §5.3: 22–28°

// ---------------------------------------------------------------------------
// K1 (Lane m11-render3d-main-bossmirror-live): BossMirror → Boss-Banner-Felder
// ---------------------------------------------------------------------------

/** Announce-Fenster: so viele Sekunden vor dem Spawn zeigt das Banner „EIN
 * BOSS ERWACHT IN <n>S" mit dem echten Namen (render3d-seitige Kurve — die
 * Sim kennt keinen Announce-Zustand, siehe Lane-Doku K2). */
export const BOSS_ANNOUNCE_LEAD_S = 10;

/** Strukturelle Sicht auf den BossMirror (SimBindSource.bossView). Rein —
 * die Funktion braucht keine SimBindSource-Instanz und kein three/DOM. */
export interface BossMirrorFieldsView {
  readonly count: number;
  readonly bossIds: readonly string[];
  readonly hpRatio: ArrayLike<number>;
  readonly alive: ArrayLike<number>;
}

/**
 * BossMirror-Felder → Boss-Banner-Felder (K1, rein + deterministisch): Der
 * Frame-Loop ruft sie je Frame mit `bindSource.bossView` und der Sim-Zeit auf
 * (BossMirror = ECHTE Quelle, kein Demo-Doppelbau — Vertrag hud-boss-banner
 * Lane-Doku „Offene Punkte" Nr. 2). Ohne lebenden Boss zählt der Countdown
 * bis zur nächsten fälligen atSecond (300-s-Rhythmus, Endboss FINAL_BOSS_AT);
 * nur im Announce-Fenster trägt er den echten Namen (Phase announce). Sind
 * alle Bosse durch, bleibt es bei Phase none OHNE Countdown (nie „IN 0S"
 * erfinden — reviewer-Befund 4, Lane m11-render3d-hud-boss-banner).
 */
export function liveBossBannerFields(
  bossView: BossMirrorFieldsView,
  simTime: number,
): BossBannerFields {
  // 1) Aktiver Boss: erster lebender Slot (Slot i ≙ BOSSES[i], Vertrag
  //    simSource.ts bossView). HP-Ratio kommt tick-genau aus dem Mirror.
  for (let i = 0; i < bossView.count; i++) {
    if (bossView.alive[i] === 1) {
      return {
        bossPhase: "active",
        bossName: BOSSES[i].name,
        bossHpRatio: bossView.hpRatio[i],
      };
    }
  }
  // 2) Kein Boss aktiv: Countdown bis zum nächsten fälligen Schedule-Boss.
  for (let i = 0; i < BOSSES.length; i++) {
    const inS = BOSSES[i].atSecond - simTime;
    if (inS > 0) {
      const announce = inS <= BOSS_ANNOUNCE_LEAD_S;
      const fields: BossBannerFields = { bossPhase: announce ? "announce" : "none" };
      if (announce) fields.bossName = BOSSES[i].name;
      fields.nextBossIn_s = Math.ceil(inS);
      return fields;
    }
  }
  // 3) Alle Bosse durch: kein Banner.
  return { bossPhase: "none" };
}

/** Kamera-Vorschläge für die Sicht-Belege. overview/close/shore/ground sind die
 * Referenz-Kameras aus m11-world-ground-mood (preview.ts CAMERAS) — direkter
 * Vergleich mit den Abnahme-Shots der Welt-Lane. game = Spiel-Kamera (Spieler). */
type CamName = "game" | "closeup" | "overview" | "shore" | "ground";
interface CamSpec {
  /** Welt-feste Kamera (eye/target) ODER Spieler-relativ (dist/tilt/fov/lift). */
  eye?: [number, number, number];
  target?: [number, number, number];
  dist?: number;
  tiltDeg?: number;
  fov: number;
  lift?: number;
}
/** Kamera-Setups (Lane m11-render3d-kamera-zielbild K3: exportiert für den
 * gepinnten Band-Test — dist/fov/tilt sind Abnahme-relevant, Dom 09:45Z). */
export const CAM_SETUP: Record<CamName, CamSpec> = {
  // dist 25 (K2, Dom 09:45Z): Sichtfeld ≈ 19,7 m breit (Ziel 18-22 m) und
  // Größenbänder — Gegner 1,05-1,3 m ≈ 6,4-7,9 %, klein (0,72 m) ≈ 4,4 %,
  // Bosse 2,5-3 m ≈ 15,2-18,2 % Bildhöhe (Kalibration K1: frac ≈ h·1,52/dist,
  // docs/lanes/m11-render3d-kamera-zielbild.md).
  game: { dist: 25, tiltDeg: 50, fov: 25, lift: 0.6 },
  closeup: { dist: 7.5, tiltDeg: 36, fov: 25, lift: 0.8 },
  // K1 (Lane m11-render3d-main-overview-framing, Karte #22541): das Feld ist
  // mit dem Kulisse-Merge (956ba54b) 96 → 128 m gewachsen; die alte Framing
  // (dist 148,6, fov 26) fasst nur ~69 m Feldtiefe (Vorher-Probe hardMin
  // −4,13 NDC, Void 1,48 %). Der Kulisse-Lane-Patch (eye [117.8,138.6,123.2],
  // fov 42) schneidet die Nah-Feldecke weiterhin ab (Auge fast senkrecht über
  // (128,128) — Pitch ~89,5° passt nie in 42°, Probe hardMin −0,79). Sweep
  // (scripts/m11-render3d-overview-framing-probe.mjs, Tabelle in
  // ~/games/.evidence/m11-render3d-main-overview-framing/sweep.json):
  // Achsen-Blick (Blickrichtung −x, breite 16:9-Achse trägt die Feldbreite)
  // fov 55 / eye [136,100,64] / target [78,0,64] — alle 4 Feldkanten im
  // Frustum (min Margin 0,087 NDC), Kronen-/Klippenring drin, D 123 m →
  // Distanznebel 0,62 (alte Übersicht: 0,74). Nur die 2 Nah-Band-Ecken des
  // Totwalds liegen unter dem Frame — die Barriere an der Nahkante ist im
  // Bild, dahinter Außenboden/Nebel (keine Leere).
  overview: { eye: [136, 100, 64], target: [78, 0, 64], fov: 55 },
  shore: { eye: [26.9, 26, 81.6], target: [32.6, 0, 57.6], fov: 26 },
  ground: { eye: [40.3, 3.2, 49.9], target: [52.8, 0.6, 57.6], fov: 26 },
};

// ---------------------------------------------------------------------------
// K1 (m11-render3d-sight-lookat-hook): Look-at-Hook an der Sight-Kamera.
// Bedarf requests.md [m11-props-ruinen-gltf-404]: Nahband-Belegshots sollen das
// ZIEL-Prop gezielt framed zeigen (art-director-Stichprobe FAIL 3/5 — der
// Closeup folgt nur der Spieler-Pose, das Prop landet am Bildrand). NUR
// Render-/Probe-Hook (?sightLookAt=<rezept> / Probe-API sight.setLookAt),
// KEIN Spielverhalten: ohne Parameter bleiben alle Pfade bitgleich, der
// Sim-Pfad und die Spiel-Kamera (game) werden nie angetastet.
// ---------------------------------------------------------------------------

/** Rein: Y-Ziel des Look-at — mit Prop-Mitte (Zielhöhe/2, K1: nur so sind
 *  hohe Props mittig geframt), ohne Ziel setup.lift wie im Spieler-Pfad. */
export function sightLookAtY(
  heightM: number | null | undefined,
  lift: number,
): number {
  return heightM !== null && heightM !== undefined ? heightM / 2 : lift;
}

/** Rein: Anker der Spieler-relativen Kamera (Ergebnis in `out` schreiben —
 *  0 Allokation im Frame; `out` wird im Frame-Loop wiederverwendet). Mit Look-at-
 *  Ziel (NUR closeup — die Sight-/Beleg-Kamera) rückt der Anker auf das Ziel-Prop
 *  (dist/tilt/fov/lift aus CAM_SETUP unverändert); ohne Ziel exakt die
 *  Spieler-Pose (Bitgleichheits-Pin tests/render3d-sight-lookat.test.ts). */
export function sightCloseupAnchor(
  playerX: number,
  playerZ: number,
  lookProp: { x: number; z: number } | null,
  out: { x: number; z: number; fromProp: boolean },
): { x: number; z: number; fromProp: boolean } {
  if (lookProp) {
    out.x = lookProp.x;
    out.z = lookProp.z;
    out.fromProp = true;
    return out;
  }
  out.x = playerX;
  out.z = playerZ;
  out.fromProp = false;
  return out;
}

/** Rein: Look-at-Ziel gilt nur für die Sight-Kamera (closeup); alle anderen
 *  Kameras (inkl. Spiel-Kamera game) erhalten NIE ein Look-at-Ziel. */
export function sightLookAtForCamera(
  camName: CamName,
  lookProp: { name: string; x: number; z: number; heightM: number | null } | null,
): { name: string; x: number; z: number; heightM: number | null } | null {
  return camName === "closeup" ? lookProp : null;
}

// ---------------------------------------------------------------------------
// K3 (Lane m11-render3d-sicht-framing-boss-closeup): Shot-Framing des Closeups.
// Beleg: Vorher-Messung der Lane — die Truhe sitzt im Closeup 38 px (640) unter
// der Bildmitte (Fokus = Spieler-Lift 0,8 m, Truhen-Mitte ≈ 0,4 m) und nimmt
// nur 17 % des zentralen 40%-ROIs ein (83 % Hintergrund). Hebel ist NUR der
// Beleg-Shot (Sight-Kamera): Fokus-Höhe + Dolly. CAM_SETUP (dist/tilt/fov/lift)
// bleibt unverändert; Default (kein Fokus/Dolly) ist BITGLEICH zum Bestand.
// ---------------------------------------------------------------------------

/** Rein: Fokus-Höhe des Closeups — explizites Subjekt-Ziel (Mitte) ODER
 *  setup.lift (Default-Pfad, bitgleich). */
export function sightCloseupFocusY(
  focusY: number | null | undefined,
  lift: number,
): number {
  return focusY !== null && focusY !== undefined && Number.isFinite(focusY) ? focusY : lift;
}

/** Rein: effektive Aug-Distanz des Closeups. `dollyM` schiebt die Kamera
 *  entlang der Blickachse zum Ziel (NEGATIV = zoomen? nein: nur ≥ 0), ohne
 *  CAM_SETUP zu ändern; geklemmt auf [dist/3, dist] (nie ins Ziel/Subjekt).
 *  0 ⇒ dist (bitgleich). */
export function sightCloseupDolly(
  dollyM: number | null | undefined,
  dist: number,
): number {
  if (dollyM === null || dollyM === undefined || !Number.isFinite(dollyM) || dollyM <= 0) {
    return dist;
  }
  return Math.max(dist / 3, dist - dollyM);
}

// ---------------------------------------------------------------------------
// K2 (Lane m11-render3d-sight-hidehero): Held im Sight-Belegframe verstecken.
// Bedarf requests.md (aus Lane m11-render3d-wisp-ruinen-anker K4): der Held
// (Billboard am Sicht-Anker) verdeckt den Ankerpunkt in jedem Closeup —
// AD-FAIL 2/5 auf dem Kontaktbogen "Prop + Effekt". Lösung: Option
// ?sightHideHero=1 (URL) / RendererOptions.sightHideHero (programmatisch) /
// Probe-API sight.setHideHero(true) — im closeup-Frame wird der aktive
// HeroBillboard (mesh+shadow) unsichtbar gesetzt. NUR Render-/Probe-Pfad:
// die Spiel-Kamera (game) und alle Welt-Kameras zeigen den Held WEITERHIN,
// der Sim wird nie angetastet, der Default-Pfad (Option aus) bleibt bitgleich
// (heroLayer.update() setzt visible je Frame neu — kein Zustands-Leak).
// ---------------------------------------------------------------------------

/** Rein: Option aus URL-Parameter (?sightHideHero=1) oder RendererOptions. */
export function sightHideHeroEnabled(
  param: string | null,
  option: boolean | undefined,
): boolean {
  return param === "1" || option === true;
}

/** Rein: Ist der Held in der Kamera sichtbar? Die Hide-Option wirkt NUR an
 *  der Sight-Kamera (closeup) — Gameplay-Kameras zeigen den Held immer. */
export function sightHeroVisibleForCamera(camName: CamName, hideHero: boolean): boolean {
  return !(hideHero && camName === "closeup");
}

/** Rein: Zielhöhe eines Rezepts aus props.status.loaded — Format
 *  „recipe(12×, h=0.83→0.60m)“ → 0.60 (Zielhöhe nach Skalierung). null =
 *  unbekannt (Aufrufer fällt auf setup.lift zurück). */
export function propTargetHeightFromLoaded(
  name: string,
  loaded: readonly string[],
): number | null {
  for (const s of loaded) {
    if (s.startsWith(`${name}(`)) {
      const m = s.match(/→([0-9.]+)m\)$/);
      if (m) return Number(m[1]);
    }
  }
  return null;
}

/** Rein: Auflösung eines Rezept-Namens gegen den Prop-Feld-Status — MIT `pose`
 *  (K2 Lane m11-render3d-sight-lookat-naechste) die Instanz NÄCHST zur Pose
 *  (deterministisch: Gleichstand → frühere Listenreihenfolge gewinnt, kein
 *  Scan-Bias), OHNE `pose` unverändert die erste Instanz (Erhalt-Pin der
 *  Lane m11-render3d-sight-lookat-hook, tests/render3d-sight-lookat.test.ts).
 *  Zielhöhe (für den Look-at auf die vertikale Prop-Mitte) aus status.loaded.
 *  null = Rezept unbekannt/ohne Instanz. */
export function resolveSightLookAtFromStatus(
  name: string,
  status: Pick<PropsStatus, "samples" | "instances" | "loaded">,
  pose?: { x: number; z: number } | null,
): { name: string; x: number; z: number; heightM: number | null } | null {
  const heightM = propTargetHeightFromLoaded(name, status.loaded);
  if (pose) {
    // Kandidaten: Rezept-Samples + alle gelisteten Instanzen (Reihenfolge =
    // Status-Reihenfolge; Gleichstand bleibt bei der früheren Instanz, weil
    // nur bei STRIKT kleinerer Distanz gewechselt wird).
    const candidates: { x: number; z: number }[] = [
      ...status.samples.filter((s) => s.name === name).map((s) => ({ x: s.x, z: s.z })),
      ...(status.instances[name] ?? []),
    ];
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (const c of candidates) {
      const d = (c.x - pose.x) ** 2 + (c.z - pose.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (!best) return null;
    return { name, x: best.x, z: best.z, heightM };
  }
  const s = status.samples.find((s) => s.name === name);
  const pos = s ?? status.instances[name]?.[0];
  if (!pos) return null;
  return {
    name: s ? s.name : name,
    x: pos.x,
    z: pos.z,
    heightM,
  };
}

// ---------------------------------------------------------------------------
// K2 (Lane m11-render3d-sight-lookat-naechste): Anker-Übergabe an die Sight-
// Probe. Befund (K1, ~/games/.evidence/m11-render3d-sight-lookat-naechste/
// vorher.json): der Rezept-Look-at frammte das erste Rezept-Exemplar — 2,67–3,99 m
// neben dem details-Layer-Ruinen-Anker (wispRuinAnchors), den die Wisp-Gebindung
// nutzt; je Landmark-Rezept existiert zudem GENAU 1 Instanz (Nearest-Wahl allein
// wäre dort ein No-op). Fix: Option ?sightAnchor=<typeId> (URL) / Probe-API
// sight.setAnchor(id) — das Look-at-Ziel wird DIREKT auf den wispRuinAnchors-
// Anker gelegt (Zielhöhe = Rezept-Höhe aus props.status.loaded). NUR Render-/
// Probe-Hook an der Sight-Kamera (closeup), wispRuinAnchors wird nur LESEND
// importiert (keine Edits an details.ts/propsGltf.ts/worldfield.ts — fremd);
// ohne Parameter bleibt der Default-Pfad bitgleich, der Sim wird nie angetastet.
// ---------------------------------------------------------------------------

/** Rein: TypeId aus dem URL-Parameter ?sightAnchor=<typeId> (getrimmt;
 *  leer/fehlend → null = Default-Pfad). */
export function sightAnchorIdFromParam(param: string | null): string | null {
  const id = param?.trim();
  return id ? id : null;
}

/** Rein: Look-at-Ziel aus einem Ruinen-Anker (Quelle wispRuinAnchors — rohe
 *  placeProps-Position, dieselbe Basis wie die Wisp-Gebindung). Die Zielhöhe
 *  kommt aus dem Rezept des Typs (props.status.loaded); null = unbekannte
 *  TypeId (Aufrufer fällt auf den Default-Pfad zurück und warnt). */
export function resolveSightAnchorFromAnchors(
  id: string,
  anchors: readonly { typeId: string; x: number; y: number }[],
  loaded: readonly string[],
): { name: string; x: number; z: number; heightM: number | null } | null {
  const a = anchors.find((a) => a.typeId === id);
  if (!a) return null;
  const recipe = PROP_GLB_BINDINGS[id]?.recipe ?? id;
  return {
    name: `anchor:${id}`,
    x: a.x,
    z: a.y,
    heightM: propTargetHeightFromLoaded(recipe, loaded),
  };
}

/** K2 m11-render3d-sim-bind: Quellen-Injektion — `createRenderer` nimmt eine
 * SimSource (echte Sim-Kette, src/render3d/simSource.ts); ohne Injektion läuft
 * die Mock-Quelle als DEUTLICH markierter Fallback (Status „MOCK (fallback)“). */
export interface RendererOptions {
  simSource?: SimSource;
  /** K2 (m11-render3d-sight-hidehero): Held im Sight-Belegframe (closeup)
   *  verstecken — nur Render-/Probe-Pfad, Gameplay unangetastet. */
  sightHideHero?: boolean;
}

// ---------------------------------------------------------------------------
// K1 (Lane m11-render3d-ladezeit-v2): Lade-Pfad — GLB-Parallel-Vorwärmen.
// Befund Vorher-Messung (Host-iGPU, ~/games/.evidence/m11-render3d-ladezeit-v2/
// vorher-host.json): props-glb ist der dominante Lade-Posten (15 GLBs, ~30 MB,
// ~1,2 s von ~2,8 s bis „Assets settled“) — und PropFieldGltf.loadGlb
// (propsGltf.ts, fremd-Claim m11-render3d-mond-rim-bind) konsumiert SEQUENZIELL
// (await je Typ/Extra). Der Hebel hier: die GLB-Fetches laufen VOR dem
// sequenziellen Verbrauch parallel an (Batches fixer Größe) und füllen den
// HTTP-Cache — die späteren loadGlb-Fetches werden zu Cache-Treffern, die
// Wandzeit des Lade-Pfads fällt von der Summe Richtung Maximum. Reihenfolge,
// Platzierung und Verhalten der Szene bleiben unverändert (nur der Lade-Pfad).
// ---------------------------------------------------------------------------

/** Parallelität des Vorwärmens (fix, deterministisch — kein Auto-Tuning). */
export const PROP_GLB_PRELOAD_CONCURRENCY = 8;

/** Rein + deterministisch: dedupizierte, sortierte GLB-URL-Liste für alle
 * Rezepte der Worldgen-Bindungen + Extras (Vorher-Messung: genau die 15 GLBs,
 * die PropFieldGltf lädt — gilt, solange das Dreiecksbudget keinen gebundenen
 * Typ komplett überspringt; Test pinnt die Menge als Regression-Warnung). */
export function propGlbPreloadUrls(
  bindings: Record<string, { recipe: string }>,
  extras: readonly { name: string }[],
  baseUrl: string = PROP_BASE_URL,
): string[] {
  const recipes = new Set<string>();
  for (const key of Object.keys(bindings).sort()) recipes.add(bindings[key].recipe);
  for (const extra of extras) recipes.add(extra.name);
  return [...recipes].sort().map((recipe) => `${baseUrl}/${recipe}.glb`);
}

/** Rein: Batches fixer Größe, reihenfolgeerhaltend (Batch i vor i+1), keine
 * Doppel-URLs innerhalb eines Batches (Eingabe muss dedupliziert sein —
 * propGlbPreloadUrls garantiert das). */
export function planPreloadBatches(urls: readonly string[], concurrency: number): string[][] {
  const size = Math.max(1, Math.floor(concurrency));
  const batches: string[][] = [];
  for (let i = 0; i < urls.length; i += size) batches.push(urls.slice(i, i + size));
  return batches;
}

/** Rein: Fortschritt 0..1 — durch Clamping konstruiert monoton. */
export function preloadProgress(done: number, total: number): number {
  if (total <= 0) return 1;
  const p = done / total;
  return p <= 0 ? 0 : p >= 1 ? 1 : p;
}

/** Laufzeit: lädt die URLs parallel in Batches und liest die Response-Body
 * (füllt damit den HTTP-Cache für die sequenziellen loadGlb-Fetches). Fehler
 * werden geschluckt — Vorwärmen darf den Entry nie crashen oder blockieren.
 * onProgress feuert nach JEDEM Settle (Start inklusive) mit monotonen
 * Werten 0..1. Rückgabe: Diagnostik (geladen/gescheitert). */
export async function runPreload(
  urls: readonly string[],
  fetchImpl: (url: string) => Promise<Response>,
  onProgress?: (p: number) => void,
  concurrency: number = PROP_GLB_PRELOAD_CONCURRENCY,
): Promise<{ loaded: number; failed: number }> {
  let done = 0;
  let loaded = 0;
  let failed = 0;
  const report = (): void => onProgress?.(preloadProgress(done, urls.length));
  report();
  for (const batch of planPreloadBatches(urls, concurrency)) {
    await Promise.all(
      batch.map(async (url) => {
        try {
          const res = await fetchImpl(url);
          if (res.ok) {
            await res.arrayBuffer();
            loaded++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
        done++;
        report();
      }),
    );
  }
  return { loaded, failed };
}

// Lane m11-render3d-cheststage-live-wiring (K2/K3): Cursor-Konsum der Truhen-
// Beleg-Arrays der Bind-Quelle als pure Funktion (node-testbar, Muster
// liveBossBannerFields): je Frame die Indizes NACH dem letzten Stand
// nachziehen und die Bühne bespielen — Spawn aus chestSpawnEvents (Boss-Tod/
// Debug-Spawn), Öffnung aus chestOpenEvents (openChestAt → CHEST-Ereignis).
// 0 Allokation im Frame-Pfad: nur Index-Vergleiche, Cursor werden mutiert.
export interface ChestBindCursors {
  /** Zahl der konsumierten chestSpawnEvents. */
  spawn: number;
  /** Zahl der konsumierten chestOpenEvents. */
  open: number;
}

/** Beleg-Position (v1-px) der beiden Truhen-Ereignis-Arrays (Konsum-Menge). */
interface ChestBindEventPos {
  readonly x: number;
  readonly y: number;
}

/**
 * Konsumiert NEUE Truhen-Ereignisse (Index-Cursor) und bespielt die Bühne:
 * Spawn px→m über die units-SSOT (bit-exakt, wie powerupsLayer/pickups),
 * Öffnung am Slot der Ereignis-Position (ensureOpenAt — im Spiel bestimmt die
 * Spielernähe die Öffnungs-Reihenfolge, nicht der Spawn; fehlt der Bühnen-
 * Spawn — Debug-Kette debugOpenChest schreibt nur chestOpenEvents — hebt
 * ensure die Bühne an derselben Position). Reiner Konsum: verändert weder
 * die Beleg-Arrays noch die SSOT der Quelle (chestRewardTarget-Kette
 * unangetastet).
 */
export function wireChestBindEvents(
  stage: { spawn(xM: number, zM: number): number; ensureOpenAt(xM: number, zM: number): number },
  spawns: readonly ChestBindEventPos[],
  opens: readonly ChestBindEventPos[],
  cursors: ChestBindCursors,
): void {
  for (; cursors.spawn < spawns.length; cursors.spawn++) {
    stage.spawn(pxToM(spawns[cursors.spawn].x), pxToM(spawns[cursors.spawn].y));
  }
  for (; cursors.open < opens.length; cursors.open++) {
    stage.ensureOpenAt(pxToM(opens[cursors.open].x), pxToM(opens[cursors.open].y));
  }
}

/** Rein: Guard für `setResolution` (K1, Lane m11-render3d-main-probe-nan):
 * genau die Größen werden abgelehnt, die `w / h` zu NaN/Infinity machen oder
 * ein degeneriertes Frustum erzeugen würden (NaN/±Infinity/undefined/<1).
 * Akzeptierte Paare liefern ein FINITES `w / h` — `camera.aspect` kann durch
 * diesen Pfad nie NaN werden. */
export function validResolution(w: unknown, h: unknown): boolean {
  return typeof w === "number" && typeof h === "number"
    && Number.isFinite(w) && Number.isFinite(h) && w >= 1 && h >= 1;
}

// ---------------------------------------------------------------------------
// Waffen-VFX live (Lane m11-render3d-weapon-vfx-live K2)
// ---------------------------------------------------------------------------
//
// K1-Befund: Der SimEventRing trägt KEINE Waffen-Id (src/sim/events.ts) und die
// 3D-Ereignisbrücke leitet nur SPAWN/DEATH ab (simEventsBridge.ts) — es gibt
// keinen Waffen-Event. Die einzige beobachtbare Feuer-Quelle der Bind-Quelle ist
// ihr Projektilsatz (`spawnProjectile`, simSource.ts): jedes aktive Projektil
// trägt `weaponId` + Ursprung. Der Delta-Detektor hier (Muster SimEventsBridge)
// erkennt je Frame NEU aktive Projektile und meldet sie als Schuss — der
// Live-Pfad spawnt dann `weaponVfxPlan(id)` über `fx.spawnWeaponFx(...)`
// (Muster zielszene.ts:648-650, nur lesend übernommen).
//
// Der Projektilsatz ist ein privater Pool der Bind-Quelle; der Sim-Vertrag
// exponiert ihn nicht. Der Zugriff erfolgt bewusst NUR LESEND über diese
// strukturelle Teilmenge (defensiv: fehlt der Pool, bleibt der Pfad aus — 0
// Spawns). Kein Edit an simSource.ts/src/sim/**.

/** Nur-Lese-Form eines Bind-Projektils (Teilmenge von BindProjectile). */
export interface WeaponProjectileView {
  active: boolean;
  weaponId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/** Ein neu abgefeuerter Schuss (Slot = Projektilslot, stabil je Seed). */
export interface LiveWeaponShot {
  weaponId: string;
  slot: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Delta-Detektor über den Projektilsatz: ein Slot, der im vorigen Sample
 * inaktiv war und jetzt aktiv ist, wurde abgefeuert. Projektile leben ~2 s
 * (PROJECTILE_LIFE_S), ein Slot wird also nicht innerhalb eines Frames
 * wiederverwendet — der Vergleich je Frame ist eindeutig. Allokationsfrei:
 * `prev` ist vorab angelegt, `out` wird mutiert (Android-Regel).
 */
export class WeaponShotTracker {
  private prev: Uint8Array;
  private prevLife: Float32Array;
  private baselineDone = false;

  constructor(capacity = 512) {
    this.prev = new Uint8Array(capacity);
    this.prevLife = new Float32Array(capacity);
  }

  /** Baseline neu setzen (Szenen-Reset): der nächste Sample emittiert nicht. */
  reset(): void {
    this.prev.fill(0);
    this.prevLife.fill(0);
    this.baselineDone = false;
  }

  /**
   * Aktuellen Projektilsatz vergleichen; schreibt neue Schüsse in `out`
   * (vorallokierte Objekte, Mutation) und liefert deren Anzahl. Der ERSTE
   * Aufruf etabliert nur die Baseline (Anschluss an eine laufende Sim = kein
   * Feuer-Burst beim Bind).
   */
  detect(projectiles: readonly WeaponProjectileView[], out: LiveWeaponShot[]): number {
    // Pool kann (theoretisch) über die Konstruktor-Kapazität wachsen: einmalig
    // nachziehen statt still abzuschneiden (Reviewer-Befund 4).
    if (projectiles.length > this.prev.length) {
      const next = new Uint8Array(projectiles.length);
      next.set(this.prev);
      this.prev = next;
      const nextLife = new Float32Array(projectiles.length);
      nextLife.set(this.prevLife);
      this.prevLife = nextLife;
    }
    if (!this.baselineDone) {
      for (let i = 0; i < projectiles.length; i++) {
        this.prev[i] = projectiles[i].active ? 1 : 0;
        this.prevLife[i] = projectiles[i].life;
      }
      this.baselineDone = true;
      return 0;
    }
    let n = 0;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      const was = this.prev[i] === 1;
      // NEU oder WIEDERVERWENDET: inaktiver Slot, oder ein Slot, dessen
      // Lebenszeit gegenüber dem Vortick SPRINGT (find(q=>!q.active) belegt
      // Slots sofort neu — mehrere Sim-Ticks je Frame; Reviewer-Befund 5).
      const reused = was && p.active && p.life > this.prevLife[i] + 0.5;
      if (p.active && (!was || reused) && n < out.length) {
        const o = out[n];
        o.weaponId = p.weaponId;
        o.slot = i;
        o.x = p.x;
        o.y = p.y;
        o.vx = p.vx;
        o.vy = p.vy;
        n++;
      }
      this.prev[i] = p.active ? 1 : 0;
      this.prevLife[i] = p.life;
    }
    return n;
  }
}

// ---------------------------------------------------------------------------
// Live-Evo-Signaturen (K4c-Nachzug nach art-director FAIL 2/5)
// ---------------------------------------------------------------------------
//
// Befund der AD-Abnahme: der Live-Pfad zeigte nur die blitzhaften SCHUSS-
// Sprites (ttl 0.14 s, ~1 m) — die gemalten Evo-Signaturen (Phönix, Zornpendel,
// ewiger Winter …) waren im echten Entry gar nicht sichtbar. Der Bot der
// Bind-Quelle führt aber genau diese 6 Evolutionswaffen (simSource.buildWeapons
// baut EVOLUTIONS auf L8). Deshalb spiegelt der Live-Pfad sie wie die
// Referenz-Zielszene (m25): 6 Signaturen als Fächer rechts des Spielers,
// TTL-gegatet (kein Dauer-Spawn, kein White-out), fester Salt je Index.
//
// ids aus dem BESTEHENDEN Vertrag abgeleitet (kein Daten-Klon): alle Pläne mit
// evolution=true. Winkel/Radius = ZIELSZENE_M25_EVO_* (bewusst als lokale
// Konstanten gespiegelt, damit main.ts nicht das schwere zielszene-Modul lädt).

/** Die 6 Evo-Signatur-Ids (SSOT weaponsVfx, evolution=true). */
export const LIVE_EVO_SIGNATURE_IDS: readonly string[] = WEAPON_VFX_IDS.filter(
  (id) => weaponVfxPlan(id)?.evolution === true,
);

/**
 * Evo-Fächer-Auswahl je Kampf-Modus (K2c m11-render3d-entry-spielerkampf).
 *
 * Befund K1: der Fächer war an den BOT-Build gekoppelt (der führte alle 6
 * Evolutionswaffen und spiegelte sie als Signaturen). Im Spielermodus besitzt
 * der Held anfangs nur seine Startwaffe — ohne Evolution darf auch keine
 * Signatur erscheinen („keine Evo-Fächer ohne Evolution", AD-Kriterium K4).
 *
 * - `"bot"` → alle Signaturen (bisheriges Verhalten, bitgleich).
 * - sonst (player/null) → nur angenommene Evolutionen, Reihenfolge wie
 *   LIVE_EVO_SIGNATURE_IDS; leere Liste → kein Fächer.
 */
export function liveEvoSignatureIdsFor(
  mode: BindCombatMode | null,
  accepted: readonly { id: string }[],
): readonly string[] {
  if (mode === "bot") return LIVE_EVO_SIGNATURE_IDS;
  if (accepted.length === 0) return [];
  return LIVE_EVO_SIGNATURE_IDS.filter((id) => accepted.some((a) => a.id === id));
}

/** Signatur-Fächer rechts des Spielers (Grad, 0 = +x) — Spiegel der m25-Referenz. */
export const LIVE_EVO_ANGLE_DEG: readonly number[] = [-60, -36, -12, 12, 36, 60];

/** Ring-Radius (m) + Versatz je zweitem Index — Spiegel der m25-Referenz. */
export const LIVE_EVO_RADIUS_M = 2.6;
export const LIVE_EVO_RADIUS_STEP_M = 0.8;

/** Höchstens so viele Evo-Signaturen gleichzeitig (Lesbarkeit im Chaos;
 *  6 parallel stapelten sich im 2,6-m-Fächer zur Wasch-Schliere — AD R2). */
export const LIVE_EVO_MAX_LIVE = 2;

/** Mündungs-Offset (m) der Schuss-Sprites in Flugrichtung — verhindert, dass
 *  alle 6 Waffen auf dem Helden übereinander ausbrennen (AD-Befund). */
export const LIVE_SHOT_MUZZLE_OFFSET_M = 1.0;

// ── Spieler-Eingabe (K2 m11-render3d-entry-spielerinput) ─────────────────────

/**
 * Anteil der kurzen Bildseite, bei dem ein Zeiger-Drag den VOLLEN Ausschlag
 * (Achse 1,0) erreicht. Darunter skaliert linear, darüber wird geklemmt.
 */
export const POINTER_AXIS_RADIUS_FRACTION = 0.35;

/**
 * Tasten → Weltachsen des Binds. Die Spielkamera steht bei −z und schaut nach
 * +z (`hero.ts:63-67`, `main.ts` game-Kamera): **oben am Bildschirm = +z**,
 * **rechts am Bildschirm = −x** (Kamera-Basis x = −1). Damit „W/D nach oben/
 * rechts" auch auf dem Schirm oben/rechts heißt, ist die x-Achse gespiegelt.
 *
 * Rückgabe in WELT-Achsen (ungeschnitten): W (+z), S (−z), A (+x), D (−x),
 * Pfeile gleich. Gegenläufige Tasten heben sich auf. Normalisierung/Deadzone
 * macht der EINE Kanal `SimBindSource.setPlayerInput` (`normalizePlayerInput`).
 */
export function playerAxesFromKeys(keys: Iterable<string>): { x: number; z: number } {
  return playerAxesFromKeysInto(keys, { x: 0, z: 0 });
}

/** Allokationsfreie Form (Frame-Pfad): schreibt in `out` und gibt es zurück. */
export function playerAxesFromKeysInto(
  keys: Iterable<string>,
  out: { x: number; z: number },
): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (const raw of keys) {
    switch (raw.toLowerCase()) {
      case "w":
      case "arrowup":
        z += 1;
        break;
      case "s":
      case "arrowdown":
        z -= 1;
        break;
      case "a":
      case "arrowleft":
        x += 1;
        break;
      case "d":
      case "arrowright":
        x -= 1;
        break;
      default:
        break;
    }
  }
  out.x = x;
  out.z = z;
  return out;
}

/** Ist der Tastencode eine Bewegungs-Taste dieser Lane? */
export function isPlayerMoveKey(key: string): boolean {
  switch (key.toLowerCase()) {
    case "w":
    case "a":
    case "s":
    case "d":
    case "arrowup":
    case "arrowdown":
    case "arrowleft":
    case "arrowright":
      return true;
    default:
      return false;
  }
}

/**
 * Zeiger-Drag → Weltachsen. Client-Pixel werden wie beim Panel-Pick
 * (`main.ts` pointerdown) über die Anzeige-Skala in die Low-Res-Content-
 * Auflösung gerechnet; der Vektor zeigt von der Spielfeldmitte zum Zeiger.
 * Die Bildschirm-Achsen werden auf Welt-Achsen gedreht (oben = +z,
 * rechts = −x, siehe `playerAxesFromKeys`) und auf ±1 geklemmt.
 */
export function pointerAxesFromClient(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
  radiusFraction = POINTER_AXIS_RADIUS_FRACTION,
): { x: number; z: number } {
  if (rect.width <= 0 || rect.height <= 0 || width <= 0 || height <= 0) return { x: 0, z: 0 };
  const bx = ((clientX - rect.left) * width) / rect.width;
  const by = ((clientY - rect.top) * height) / rect.height;
  const r = Math.max(1, Math.min(width, height) * radiusFraction);
  const clamp1 = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);
  // Bildschirm: rechts = +, unten = +. Welt: rechts = −x, oben = +z.
  const x = clamp1(-(bx - width / 2) / r);
  const z = clamp1(-(by - height / 2) / r);
  return { x: x === 0 ? 0 : x, z: z === 0 ? 0 : z };
}


export function createRenderer(options: RendererOptions = {}): void {
  const q = new URLSearchParams(location.search);
  const probe = q.get("probe") === "1";
  // K2 (Lane m11-render3d-res-stufen-auto): Debug-Status nur mit `?debug=1`.
  // Default bleibt #lf3d-status unsichtbar (index.html: display none) — K0 maß
  // 158-1560 px² Ueberlappung mit der linken HUD-Ecke in jedem Roh-Lauf.
  const statusEl = document.getElementById("lf3d-status");
  if (statusEl && q.get("debug") === "1") statusEl.style.display = "block";
  const canvas = document.createElement("canvas");
  // K2: Bühne — WebGL-Canvas + HUD-2D-Canvas exakt übereinander (Leitfaden §9:
  // HUD als Pixel-Overlay in derselben Low-Res-Auflösung), ganzzahlige Skalierung.
  // #lf3d-status bleibt als fixes Element darüber (z-index 10).
  const stage = document.createElement("div");
  stage.style.position = "relative";
  document.body.appendChild(stage);
  stage.appendChild(canvas);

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

  // Debug (Probe): ?dbg=nowater|noterrain|nodetails|nograss blendet Ebenen aus.
  // nograss greift am Gras-Aufbau unten (Ebene entsteht erst nach dem Props-
  // Aufbau — props.status.samples ist vorher leer, belegt main.ts:1328-1334).
  const dbg = q.get("dbg");

  // Weltfeld + Details + Requisiten (K1): Weltraum [0,96)², Anker auf begehbarem Boden.
  const anchor = findWalkableAnchor();
  const world = new WorldField(dbg);
  // K1 (m11-render3d-main-attribution-hooks): Layer-Namen je Top-Level-Szenen-
  // Kind — Attribution namentlich statt per scene.add-Reihenfolge (Fix-
  // Empfehlung 3, docs/lanes/m11-v2-endurance-guard.md). Nur Namensstrings,
  // kein Verhalten-Change.
  world.group.name = "world";
  scene.add(world.group);
  if (dbg === "nowater") world.group.children[1].visible = false;
  if (dbg === "noterrain") world.group.children[0].visible = false;
  const details = new DetailLayer();
  details.group.name = "details";
  scene.add(details.group);
  if (dbg === "nodetails") details.group.visible = false;

  /** Ganzzahlige Hochskalierung: kurze Seite füllen, Rest als Rand (Leitfaden §5.3). */
  const canvas2 = canvas;
  // Aktuelle Render-Auflösung (setResolution stellt um — Reviewer-Befund 2:
  // resize() und setResolution dürfen NICHT unterschiedliche Auflösungen
  // für WebGL-CSS und HUD-Backing verwenden; daher EIN resize() für alles).
  const lowRes: { w: number; h: number } = { w: LOW_RES_W, h: LOW_RES_H };
  // K4-Nachbesserung (AD R1): HUD-Backing in Anzeige-Geraetepixeln (nicht im
  // Szenen-Backing) — sonst wird das HUD mit dem Szenen-Fit heruntergerechnet
  // (0,9-Nearest-Downscale, Glyphen verlieren Zeilen/Spalten). resize() haelt
  // hudRes aktuell; auf dem Zielgeraet (dpr 2, Backing = Anzeige-Geraetepixel)
  // ist der Wert bitgleich zum Szenen-Backing.
  const hudRes: { w: number; h: number } = { w: LOW_RES_W, h: LOW_RES_H };
  // K2: HUD-Overlay (ViewModel aus src/ui/hud.ts — framework-frei, nur gelesen)
  // über dem WebGL-Canvas; gleiche Low-Res-Auflösung, gleiche ganzzahlige Skala.
  const hudOverlay = createHudOverlay();
  stage.appendChild(hudOverlay.canvas);
  function resize(): void {
    const { w: rw, h: rh } = lowRes;
    const { scale } = hudDisplaySize(window.innerWidth, window.innerHeight, rw, rh);
    // K1 (m11-render3d-entry-hud): Ist die ganzzahlige Geraete-Stufe 0 — also
    // das Backing GROESSER als der Viewport (z. B. Default `res`=native
    // 2560x1600 in einem 1280x720-Fenster) — liefert hudDisplaySize bewusst
    // die Legacy-CSS-Stufe 1 (hud.ts hudDprStep/hudDisplayScale, Bestands-Pin).
    // Die Buehne waere dann groesser als das Fenster; `body` zentriert sie
    // (index.html: flex center), und der oben am Frame verankerte HUD-Kern
    // (Strip y=0, HP y=15, Level/Timer y=1) liegt komplett AUSSERHALB des
    // Viewports (K0-Befund: 0 sichtbare Pixel, obwohl 61440 Strip-Pixel
    // gezeichnet werden). Deshalb wird die Anzeige hier auf den exakten
    // Viewport-Fit geklemmt: Szene und HUD behalten EINE Skala und bleiben
    // deckungsgleich, der Kern sitzt an der Fenster-Oberkante. Ganzzahlige
    // Stufen (>= 1, Geraetegroesse) sind unveraendert — der Pfad greift nur
    // im Stufe-0-Fall.
    const shown = hudShownScale(window.innerWidth, window.innerHeight, rw, rh, scale);
    const hud = hudOverlaySize(rw, rh, shown);
    hudRes.w = hud.w;
    hudRes.h = hud.h;
    canvas2.style.width = `${rw * shown}px`;
    canvas2.style.height = `${rh * shown}px`;
    stage.style.width = canvas2.style.width;
    stage.style.height = canvas2.style.height;
    // HUD-Backing = Anzeige-Geraetepixel, CSS-Skala so, dass das HUD-Canvas
    // exakt auf dem Szenen-Rechteck sitzt (w * scale === rw * shown).
    hudOverlay.resize(hud.w, hud.h, hud.scale);
  }
  window.addEventListener("resize", resize);
  resize();

  // K2 (m11-render3d-main-levelup-anschluss): Eingangsverkabelung des Level-up-
  // Panels — Tastatur (1-3 = Angebot wählen, Pfeile = Fokus, Enter/Leer =
  // fokussiertes Angebot) über den pick()-Vertrag des Feeds (v1 pickLevelUp:
  // Panel schließt sofort). Griffe NUR bei offenem Panel (levelupFeed.open) —
  // sonst null Verhalten-Change für Debug/Mock-Pfade.
  // K3 (m11-render3d-levelup-wahl-echt): MAUS/TOUCH wählt ebenfalls — echter
  // pointerdown auf das Canvas, Koordinaten über die Anzeige-Skala in die
  // Content-Auflösung gerechnet und gegen DIESELBEN Kartenrechtecke geprüft,
  // die das Panel rendert (hud.ts levelupCardIndexAtClient). Kein DOM-Hit-Test,
  // keine zweite Geometrie; Treffer außerhalb der Karten = -1 (ignoriert).
  window.addEventListener("keydown", (e: KeyboardEvent) => {
    if (!levelupFeed.open) return;
    const n = lastLevelupFields?.offers.length ?? 0;
    if (n === 0) return;
    if (e.key >= "1" && e.key <= "3") {
      const index = Number(e.key) - 1;
      if (index < n) {
        levelupFocus = index;
        levelupFeed.pick(index);
        e.preventDefault();
      }
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      levelupFocus = (levelupFocus + n - 1) % n;
      e.preventDefault();
    } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      levelupFocus = (levelupFocus + 1) % n;
      e.preventDefault();
    } else if (e.key === "Enter" || e.key === " ") {
      levelupFeed.pick(Math.min(levelupFocus, n - 1));
      e.preventDefault();
    }
  });
  window.addEventListener("pointerdown", (e: PointerEvent) => {
    if (!levelupFeed.open) return;
    // K3c (Reviewer-Befund): nur die primäre linke Taste/erster Finger wählt.
    if (e.button !== 0 || !e.isPrimary) return;
    const canvasEl = hudOverlay.canvas;
    // K3c: Client → Backing → CONTENT (k) in EINER reinen Funktion (hud.ts),
    // geprüft gegen dieselben Kartenrechtecke, die das Panel rendert.
    const idx = levelupCardIndexAtClient(
      e.clientX, e.clientY, canvasEl.getBoundingClientRect(),
      canvasEl.width, canvasEl.height,
      lastLevelupFields?.offers.length ?? 0,
    );
    if (idx < 0) return;
    levelupFocus = idx;
    levelupFeed.pick(idx);
    e.preventDefault();
  });

  // Quelle (K2): injizierte SimSource. K1 (m11-render3d-mocksim-entry-fallback):
  // KEIN stiller Mock-Fallback mehr — ohne Injektion läuft der Entry nur noch
  // mit ausdrücklichem Debug-Flag (?mock=1) auf debugCreateMockSource; sonst
  // wird der Start VERWEIGERT (harter throw). Der Mock darf nicht mehr still
  // wie eine echte Quelle durchgehen. Bei Injektion treibt die Quelle Spieler
  // UND Gegner selbst (echter Takt aus der Sim-Kette) — die Sicht-Hooks
  // (walk/pose) sind Mock-Debug-Verhalten und greifen dann nicht.
  const injected = options.simSource ?? null;
  const mockDebug = q.get("mock") === "1";
  if (!injected && !mockDebug) {
    throw new Error(
      "[lf3d] Keine SimSource: Entry verweigert den Start — ?sim=bind (echte Sim-Kette) oder ?mock=1 (Debug-Mock) erforderlich.",
    );
  }
  const source: SimSource = injected ?? debugCreateMockSource();
  const sim = source.view;
  const isMockSource = source.kind === "mock";
  // K1 (Lane m11-render3d-main-bossmirror-live): Bind-Referenz VOR der HUD-
  // Zustandsquelle (war unten beim FX-Ring) — der Live-Pfad liest den
  // BossMirror je Frame, deshalb muss die Referenz hier bereitstehen.
  // K1 (mocksim-entry-fallback): Bindung nur für die ECHTE Quelle (kind=sim) —
  // ein Debug-Mock hat keinen BossMirror und bleibt beim Demo-HUD-Zustand
  // (bitgleich zum alten Fallback-Verhalten).
  const bindSource = injected !== null && !isMockSource ? (injected as SimBindSource) : null;
  // K3 (m11-render3d-levelup-wahl-echt): Nur der SPIELERMODUS wählt — er hält
  // die Sim an, bis die Wahl steht, und grantet das gewählte Panel-Angebot.
  // Bot/ohne Modus behalten den Sofort-Grant im Ereignis (consumeLevelUp,
  // Angebot 0) — bitgleich.
  const playerCombat = bindSource?.combatMode === "player";

  // K2 (m11-render3d-entry-spielerinput): Eingangsverkabelung des SPIELERMODUS.
  // Beide Quellen (Tasten + Zeiger-Drag) laufen in EINEN Kanal
  // (`bindSource.setPlayerInput`) — Normalisierung/Deadzone dort, hier nur
  // Tastenzustand bzw. Zeigervektor. Ohne Eingabe (0,0) bleibt der Bot-Pfad.
  //
  // - Tasten: kontinuierlicher ZUSTAND (Set), keine Flanke — Gedrückthalten
  //   bewegt, keine Key-Repeat-Abhängigkeit.
  // - Zeiger: Drag ab pointerdown AUF dem Spielfeld, Vektor von der Mitte
  //   (Low-Res-Koordinaten wie der Panel-Pick); Loslassen/Abbrechen = 0.
  // - Panel offen: die Sim steht (`levelupPaused`) — die Eingabe wird im Frame
  //   auf 0 gesetzt und die Handler ignorieren Presses (kein Doppel-Griff mit
  //   dem Panel-Pick aus `m11-render3d-levelup-wahl-echt`).
  const pressedKeys = new Set<string>();
  const pointerDrag = { active: false, pointerId: -1, x: 0, z: 0 };
  /** Scratch der Tastenachsen (kein Allokat im Frame-Pfad, AGENTS.md). */
  const keyAxes = { x: 0, z: 0 };
  if (playerCombat && bindSource) {
    window.addEventListener("keydown", (e: KeyboardEvent) => {
      // Browser-/OS-Kürzel (Ctrl/Cmd/Alt+S, +D, +A …) nie schlucken und nicht
      // als Bewegung lesen.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isPlayerMoveKey(e.key)) return;
      if (levelupFeed.open) return; // Panel-Pick gewinnt (eigener Handler)
      pressedKeys.add(e.key.toLowerCase());
      e.preventDefault(); // Pfeile sollen die Seite nicht scrollen
    });
    window.addEventListener("keyup", (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    });
    // Fokusverlust (Tab-Wechsel, Panel öffnet per Maus): Tasten lösen sich,
    // sonst liefe der Spieler mit einem „klemmenden" Key weiter. Bei Android
    // kommt dabei nicht immer blur — visibilitychange(hidden) ist der zweite
    // Griff (AGENTS.md: Sichtbarkeit pausiert).
    const releaseAll = (): void => {
      pressedKeys.clear();
      pointerDrag.active = false;
      pointerDrag.pointerId = -1;
      pointerDrag.x = 0;
      pointerDrag.z = 0;
      bindSource.setPlayerInput(0, 0);
    };
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") releaseAll();
    });
    const updatePointer = (e: PointerEvent): void => {
      const rect = canvas2.getBoundingClientRect();
      const a = pointerAxesFromClient(e.clientX, e.clientY, rect, lowRes.w, lowRes.h);
      pointerDrag.x = a.x;
      pointerDrag.z = a.z;
    };
    window.addEventListener("pointerdown", (e: PointerEvent) => {
      // Der Panel-Pick-Handler ist ZUERST registriert und schließt das Panel
      // (levelupFeed.open ist hier danach schon false) — er markiert seinen
      // Treffer mit preventDefault. Ohne diesen Guard startete der Karten-Pick
      // einen Drag und der Spieler liefe in Richtung Karte.
      if (e.defaultPrevented) return;
      if (levelupFeed.open) return;
      // Nur Presses auf dem Spielfeld starten einen Drag (HUD-Klickflächen
      // liegen im selben Rechteck — der Vektor folgt dann dem Zeiger).
      const rect = canvas2.getBoundingClientRect();
      if (
        e.clientX < rect.left || e.clientX > rect.right ||
        e.clientY < rect.top || e.clientY > rect.bottom
      ) {
        return;
      }
      pointerDrag.active = true;
      pointerDrag.pointerId = e.pointerId;
      // Capture: pointermove/up kommen auch außerhalb des Canvas/Viewports an
      // (sonst bliebe der Drag bei einem Release außerhalb „hängen").
      try {
        canvas2.setPointerCapture(e.pointerId);
      } catch {
        // Pointer ohne Capture-Unterstützung (z. B. synthetisch) — ignorieren.
      }
      updatePointer(e);
      e.preventDefault();
    });
    window.addEventListener("pointermove", (e: PointerEvent) => {
      if (!pointerDrag.active || e.pointerId !== pointerDrag.pointerId) return;
      updatePointer(e);
    });
    const endDrag = (e: PointerEvent): void => {
      if (!pointerDrag.active || e.pointerId !== pointerDrag.pointerId) return;
      pointerDrag.active = false;
      pointerDrag.pointerId = -1;
      pointerDrag.x = 0;
      pointerDrag.z = 0;
      bindSource.setPlayerInput(0, 0); // Loslassen = sofort Input 0 (kein Nachlauf)
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  }

  // Zustandsquelle (Seam, K1): MIT echter Sim-Bindung liest das HUD die Boss-
  // Banner-Felder je Frame aus dem BossMirror (liveBossBannerFields, K2) —
  // Name/HP/Countdown sind dann echte Sim-Werte, NICHT Demo-Daten. OHNE
  // Bindung (Mock-Fallback) bleibt der deterministische Demo-Zustand —
  // getrennt erkennbar, kein Vermischen (Vertrag hud-boss-banner Lane-Doku
  // „Offene Punkte" Nr. 2; demoHudCoreState liefert weiterhin den HUD-Kern).
  // K2 (diese Lane m11-render3d-evo-hint-wiring): Evo-Hint-Zone verdrahten —
  // bereite Evolutionen kommen NICHT aus Demo-Daten, sondern aus der echten
  // Build-SSOT (evolutionReadyList über powerupsLayer.build, Muster
  // m11-render3d-main-levelup-anschluss). Signatur-Cache wie v1 UI.ts
  // (hudCache.buildSig, src/scenes/UI.ts:1164): Neuberechnung nur bei Build-
  // Änderung — keine NEUBERECHNUNG im stehenden Frame (die Signatur selbst
  // kostet wie im v1-Muster UI.ts zwei kleine Joins je Frame; die teure
  // evolutionReadyList läuft nur bei Build-Änderung). Reset vertraglich ABGELEITET:
  // nach der Annahme (applyEvolution ersetzt die Basiswaffe) verschwindet der
  // Pfad aus evolvableList → Zeilen weg — kein erfundener Timeout, kein
  // Ghost-Zustand (Vertrag hud-core: fehlt/leer → keine Zeilen).
  let evoReadySig = "";
  let evoReadyItems: EvoReadyItem[] = [];
  const liveEvoReadyItems = (): EvoReadyItem[] => {
    const sig = powerupsLayer.build.weapons.map((w) => `${w.id}:${w.level}`).join(",")
      + "|" + powerupsLayer.build.passives.map((p) => `${p.id}:${p.level}`).join(",");
    if (sig !== evoReadySig) {
      evoReadySig = sig;
      evoReadyItems = evolutionReadyList(
        powerupsLayer.build.weapons, powerupsLayer.build.passives,
      ).map((e) => ({ name: e.name }));
    }
    return evoReadyItems;
  };
  // K2: Demo-Override NUR für den Demo-Pfad (?mock=1) — Probe-Hook
  // __lf3d.evoHint.set/clear (Präzedenz grantXp: Debug-Inszenierung, kein
  // Spielverhalten). Ohne Setzen bitgleich zum alten Zustand (Zone leer); im
  // Bind-Pfad greift der Override NICHT (echte Build-SSOT gewinnt — kein
  // Vermischen, keine Ghost-Zustände). Anwendung am EINZIGEN Verbrauchspunkt
  // (Frame-Loop unten), damit der Demo-Fallback der hudSource unverändert
  // bleibt (Wächter tests/main-bossmirror-live.test.ts).
  let demoEvolutionReady: EvoReadyItem[] | null = null;
  const hudSource: HudStateSource = bindSource
    ? () => ({
        ...demoHudCoreState(sim.time),
        ...liveBossBannerFields(bindSource.bossView, sim.time),
        evolutionReady: liveEvoReadyItems(),
      })
    : () => demoHudCoreState(sim.time);
  // K1 (m11-render3d-main-levelup-anschluss): Level-up-Panel an die ECHTE
  // Quelle binden — der eigene Ereignisring der Bind-Quelle (bindSource.events,
  // Kapazität SIM_LEVELUP_EVENT_CAPACITY) wird je Frame in den LevelupPanelFeed
  // drainiert (unten im Frame-Loop, VOR dem HUD-Update); die Panel-Quelle liest
  // den Feed (Angebote = Run-Logik generateOffers, deterministisch aus dem
  // Level, gepinnt in tests/render3d-hud-levelup-panel.test.ts). Die Demo-
  // Quelle bleibt NUR ohne Bindung (?mock=1) aktiv: levelupPanelSource bleibt
  // dort null → Default demoLevelupPanelSource (Praxis mocksim-Gate).
  // Ownership-Anschluss (diese Lane K1): der PowerupsLayer liegt jetzt im
  // Spiel-Entry und ist die SSOT des ProgressionBuild — die Panel-Quelle liest
  // die Besitz-Arrays direkt aus `powerupsLayer.build` (ersetzt die leeren
  // LEVELUP_BIND_WEAPONS/PASSIVES-Konstanten der Verkabelungs-Lane). Modul-
  // level Referenzen, keine Allokation im Frame-Pfad (Muster hud.ts).
  const levelupFeed = new LevelupPanelFeed();
  const powerupsLayer = new PowerupsLayer(scene, { offerSeed: POWERUP_OFFER_SEED });
  // K1 (Attribution): Layer-Name für die namentliche Layer-A/B-Attribution.
  powerupsLayer.mesh.name = "powerups";
  /** K3-Beleg: letzter Panel-Zustand (von der Quelle je Frame geschrieben). */
  let lastLevelupFields: LevelupPanelFields | null = null;
  /** K3: letzte Entscheidung (gewaehlt/Timeout) — Beleg-Hook __lf3d.levelup.resolution. */
  let lastLevelupResolution: { level: number; index: number; timeout: boolean; offerId: string } | null = null;
  /**
   * K3 (m11-render3d-levelup-wahl-echt): Panel-UHR — läuft auf der Render-Zeit
   * weiter, auch wenn die Sim steht (Spielermodus pausiert die Welt, solange
   * das Panel offen ist). Ohne eigene Uhr würde der 20-s-Timeout mit der Sim
   * einfrieren und das Panel bliebe für immer stehen.
   */
  let panelClockS = 0;
  // K2 (Eingangsverkabelung): Fokus (v1 selected, Start 0) + Evolutionspfad-
  // Namen — berechnet im EREIGNIS-MOMENT (Fan-out, vor dem Grant des Layers,
  // wie v1: Run-Zustand beim Level-Up); Stichwort-Reset je Ereignis.
  let levelupFocus = 0;
  let levelupHints: string[] = [];
  // EIN drain je Frame (Ring-Vertrag: drain leert den Ring), ZWEI Consumer —
  // Fan-out in Grant-Panel-Reihenfolge: der Layer zieht den Grant (consumeLevelUp
  // → Build-Änderung), der Feed registriert dasselbe Ereignis für das Panel.
  // K3 (m11-render3d-levelup-wahl-echt): im SPIELERMODUS zieht der Layer NICHT
  // mehr sofort — der Feed eröffnet mit den echten Angeboten (Angebots-SSOT)
  // und der Grant läuft erst nach der Wahl (pick/Timeout, unten im Frame-Loop).
  const levelupFanout: SimEventHandler = {
    onSimEvent(event: Readonly<SimEvent>): void {
      if (event.kind === SIM_EVENT.LEVEL_UP) {
        // K2: Evo-Pfad-Zeilen aus dem echten Besitz IM Ereignis-Moment (vor
        // dem Grant — evolutionReadyList über die Build-SSOT, je Ereignis
        // EINMAL, keine Frame-Allokation); Fokus-Reset Start 0 (v1 selected).
        levelupHints = evolutionReadyList(
          powerupsLayer.build.weapons, powerupsLayer.build.passives,
        ).map((e) => e.name);
        levelupFocus = 0;
        if (playerCombat) {
          levelupFeed.begin(event.aux, powerupsLayer.build.weapons, powerupsLayer.build.passives);
          return;
        }
      }
      powerupsLayer.onSimEvent(event);
      levelupFeed.onSimEvent(event);
    },
  };
  if (bindSource) {
    // K2c (m11-render3d-entry-spielerkampf): Start-Build des Spielermodus in
    // die Build-SSOT legen, BEVOR das Annahme-Ziel registriert wird — sonst
    // zeigt Level-up-Panel/HUD einen leeren Build und der Spielermodus startet
    // ohne Waffe. Bot/null bleiben unverändert (bitgleich).
    if (bindSource.combatMode === "player") powerupsLayer.build = bindSource.playerStartBuild();
    // K2 (m11-render3d-main-chest-reward-target): Annahme-Ziel der Truhen-Kette
    // an die Build-SSOT binden (Muster ChestRewardTarget-Kommentar in
    // simSource.ts, Folgebedarf m11-sim-evo-chest-bind K4). Die Bind-Quelle
    // ruft beim Öffnen SOFORT consumeChestEvent — Rewards (evolution →
    // applyEvolution) laufen direkt auf powerupsLayer.build: dieselbe SSOT, die
    // HUD-Evo-Hint (liveEvoReadyItems) und Level-up-Panel lesen. OHNE
    // Registrierung ist die Annahme im Live-Pfad ein dokumentierter No-op
    // (Vorher-Beleg K1, Probe-JSON). Eine Bindung, kein Umbau: kein zweiter
    // Drain, keine zweite SSOT (der Quellen-Ring bleibt beim LEVEL_UP-Fanout,
    // CHEST wird nicht über den Ring gezogen — simSource.ts consumeChestEvent).
    bindSource.chestRewardTarget = {
      getBuild: () => powerupsLayer.build,
      setBuild: (b) => { powerupsLayer.build = b; },
    };
    // Felder je Frame EINMAL erzeugen und für den Beleg-Hook (K3-Probe)
    // mitschreiben — ein Call je Frame, keine Dopplung. K2: Fokus + Evo-Namen
    // (im Fan-out je Ereignis berechnet) hängt die Quelle an.
    setLevelupPanelSource(() => {
      const f = levelupFeed.fields(panelClockS, powerupsLayer.build.weapons, powerupsLayer.build.passives);
      if (!f) return null;
      const out = { ...f, focusIndex: levelupFocus, evoReady: levelupHints };
      lastLevelupFields = out;
      return out;
    });
  }
  if (isMockSource) {
    // Spieler auf den Weltfeld-Anker setzen (Mock startet um (0,0)) —
    // bitgleich zum alten stille-Fallback-Verhalten, nur noch im ?mock=1-Debug.
    sim.playerX = anchor.x;
    sim.playerZ = anchor.z;
    for (let i = 0; i < sim.count; i++) {
      sim.x[i] += anchor.x;
      sim.z[i] += anchor.z;
    }
  }
  // K1 (m11-render3d-ladezeit-v2): GLB-Fetches parallel ANWERFEN, bevor der
  // sequenzielle Verbrauch von PropFieldGltf startet (Feuer-und-vergessen —
  // Vorwärmen blockiert den Entry nie; Fehler geschluckt). Fortschritt/Zustand
  // lesbar über __lf3d.propsPreload (Probe/Abnahme, K3-Test pinnt den Vertrag).
  const propsPreloadState = {
    urls: propGlbPreloadUrls(PROP_GLB_BINDINGS, PROP_GLB_EXTRAS),
    progress: 0,
    loaded: 0,
    failed: 0,
  };
  const propsPreloadJob = runPreload(propsPreloadState.urls, (url) => fetch(url), (p) => {
    propsPreloadState.progress = p;
  });
  void propsPreloadJob.then((r) => {
    propsPreloadState.loaded = r.loaded;
    propsPreloadState.failed = r.failed;
  }).catch(() => { /* defensiv: runPreload darf nie als unhandled rejection enden */ });
  const props = new PropFieldGltf(
    injected !== null && !isMockSource ? sim.playerX : anchor.x,
    injected !== null && !isMockSource ? sim.playerZ : anchor.z,
  );
  scene.add(props.group);
  // K1 (Attribution): Layer-Name (Fix-Empfehlung 3, endurance-guard).
  props.group.name = "props";

  // K1 (Lane m11-render3d-grasebene-einbau): Gras-Ebene als eigene Szene-Ebene
  // (Muster DetailLayer). Konstruktion NACH scene.add(props.group): die
  // Prop-Ring-Anker kommen aus props.status.samples, das erst im GLB-Ladepfad
  // gefuellt wird (propsGltf.ts push, ~Z.1424-1524). Das Array wird per
  // Referenz uebergeben; grass.update() baut die Chunks neu, sobald die
  // Ankerzahl waechst (late Prop-Ringe, Reviewer-Befund K5).
  // Lichtung = Spieler-Start (wie der PropField-Mittelpunkt).
  const grass = createGrassField({
    props: props.status.samples,
    clearing: {
      x: injected !== null && !isMockSource ? sim.playerX : anchor.x,
      z: injected !== null && !isMockSource ? sim.playerZ : anchor.z,
    },
  });
  scene.add(grass.group);
  // ?dbg=nograss wirkt einmal beim Aufbau (Draw-Call-Gegenprobe); Umschalten
  // zur Laufzeit nur ueber den Mess-Hook __lf3d.grass.setVisible.
  if (dbg === "nograss") grass.group.visible = false;
  // EINMAL alloziert, pro Frame mutiert (kein Objekt-Literal im Frame-Block;
  // Muster attachGrassProbe in grass.ts). Startwerte = echte Laternenposition.
  const grassLamp: GrassLantern = {
    x: lights.lantern.position.x,
    y: lights.lantern.position.y,
    z: lights.lantern.position.z,
    gain: 1,
    radius: 5.6,
  };

  // K1 (m11-render3d-sight-lookat-hook): Look-at-Ziel der Sight-Kamera —
  // Rezept-Name aus ?sightLookAt=<rezept> (Auflösung nach dem Prop-Feld-Laden)
  // oder Probe-API sight.setLookAt(name). null = Default (bitgleich).
  // K2 (m11-render3d-sight-lookat-naechste): ?sightAnchor=<typeId> / Probe-API
  // sight.setAnchor(id) legt das Ziel DIREKT auf den wispRuinAnchors-Anker
  // (Priorität vor ?sightLookAt — der Rezept-Look-at frammte das falsche
  // Exemplar, K1-Befund).
  let sightLookAtName: string | null = q.get("sightLookAt");
  let sightLookAtTarget: { name: string; x: number; z: number; heightM: number | null } | null = null;
  let sightAnchorId = sightAnchorIdFromParam(q.get("sightAnchor"));
  // K2 (m11-render3d-sight-hidehero): Hide-Option (URL/RendererOptions) + im
  // Lauf umschaltbar über die Probe-API sight.setHideHero. Default false
  // (bitgleich).
  let sightHideHero = sightHideHeroEnabled(q.get("sightHideHero"), options.sightHideHero);
  // K3 (Lane m11-render3d-sicht-framing-boss-closeup): Shot-Framing des
  // Closeups — Fokus-Höhe (Subjekt-Mitte) und Dolly (Blickachse) aus
  // ?sightFocusY / ?sightDolly bzw. Probe-API. Default null/0 = Bestand
  // (bitgleich; CAM_SETUP bleibt unverändert).
  const numParam = (v: string | null): number | null => {
    if (v === null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  let sightFocusY: number | null = numParam(q.get("sightFocusY"));
  let sightDollyM: number | null = numParam(q.get("sightDolly"));
  // Scratch für sightCloseupAnchor im Frame-Loop (0 Allokation je Frame).
  const camAnchorScratch = { x: 0, z: 0, fromProp: false };
  void props.ready.then(() => {
    if (sightAnchorId) {
      sightLookAtTarget = resolveSightAnchorFromAnchors(sightAnchorId, wispRuinAnchors(), props.status.loaded);
      if (!sightLookAtTarget) {
        console.warn(`[lf3d] ?sightAnchor=${sightAnchorId} unbekannt — Default-Pfad (Spieler-Pose)`);
        sightAnchorId = null;
      }
      return;
    }
    if (sightLookAtName) {
      sightLookAtTarget = resolveSightLookAtFromStatus(sightLookAtName, props.status, { x: sim.playerX, z: sim.playerZ });
      if (!sightLookAtTarget) {
        console.warn(`[lf3d] ?sightLookAt=${sightLookAtName} unbekannt — Default-Pfad (Spieler-Pose)`);
      }
    }
  });
  const billboards = new BillboardLayer(sim, scene);
  // K1 (Attribution): Layer-Namen (Fix-Empfehlung 3, endurance-guard).
  billboards.mesh.name = "billboards";
  billboards.shadows.name = "billboards-shadows";

  // Lane m11-render3d-fx-main-anschluss (K1+K2): Effekt-Licht-Ebene am Game-Entry —
  // Anschluss-Punkt der Lane m11-render3d-fx-layer (docs/lanes/m11-render3d-fx-layer.md,
  // „Anschluss-Punkt“). K2 Ring-Quelle: bei gebundener Sim hängt die
  // S2-Ereignis-Brücke (simEventsBridge.ts, Delta-Detektor SPAWN/DEATH je
  // Tick) an der SoA-Sicht der Quelle; ihr Ring drainiert die FxLayer je
  // Frame. Ohne Bindung (Mock-Fallback) bleibt der Ring leer (FxLayer dann
  // unsichtbar, 0 Draw-Calls). Die Brücke emittiert heute nur SPAWN/DEATH —
  // HIT/CHEST/BOSS/LEVEL_UP entstehen erst mit den Sim-Systemen (Kampf/Boss/
  // Level); sie fließen durch denselben Ring, sobald deren Produzenten pusht
  // (Probe K4 belegt sie über __lf3d.fx.ring im ECHTEN Rendepfad).
  const fxRing = new SimEventRing();
  // K1: bindSource steht seither VOR der HUD-Zustandsquelle (oben).

  // K6 (m11-render3d-scene-abnahme): Boss-Billboards im Spiel-Entry verkabeln —
  // das Versprechen aus dem bosses.ts-Header (m11-bosses-v2-integrate: „Verkabelung
  // in main.ts folgt als Follow-up"). Zustaende kommen aus dem BossMirror der
  // gebundenen Quelle (SimBindSource.bossView, K2/K3 m11-render3d-boss-sim-bind);
  // ohne Bindung (Mock-Fallback) gibt es keinen BossMirror → Schicht bleibt weg
  // (kein Demo-Doppelbau, Bosse sind ein ?sim=bind-Feature). Textures laden async
  // aus public/v2/bosses/<id>/ (Austausch NUR dort — keine Rezept-Claims).
  let bossLayer: BossBillboardLayer | null = null;
  const bossLoad = bindSource
    ? loadBossTextures("/v2/bosses")
        .then(({ sets }) => {
          bossLayer = new BossBillboardLayer(sets, scene);
          // K1 (m11-render3d-boss-spawn-intro): Spawn-Inszenierung AN — Anbindung
          // der gepinnten Komposition aus m11-render3d-boss-spawn-komposition
          // (Anker front 0,5 / side 2,6, Banner-Union frei, AD PASS 4/5). Der Boss
          // erscheint im Spawn-Moment im game-Sichtfenster statt auf der
          // Sim-Ringposition (11,9 m, oben aus dem Bild) und gleitet im Korridor
          // 4→2 m auf die sim-getriebene Position (syncMirror unverändert).
          bossLayer.spawnIntro = true;
          // K2 (#30442, Lane m11-render3d-sicht-framing-boss-closeup): Spawn-
          // Anker EXPLIZIT aus den gepinnten Konstanten verdrahten statt auf
          // den Layer-Default zu vertrauen — Framing-Vertrag im Spiel-Entry.
          // Messung K1 (bone_lord, 640×360 und 1280×720): 0 px² Überlappung
          // mit der HUD-Boss-Leiste und 214 px Abstand zum oberen Bildrand
          // (der Anker selbst wurde in m11-render3d-boss-spawn-komposition
          // vermessen/gepinnt; hier ist er gegen Default-Drift gesichert).
          bossLayer.spawnAnchorFrontM = BOSS_SPAWN_ANCHOR_FRONT_M;
          bossLayer.spawnAnchorSideM = BOSS_SPAWN_ANCHOR_SIDE_M;
          // K1 (Attribution): Layer-Namen (Fix-Empfehlung 3, endurance-guard).
          bossLayer.group.name = "bosses";
          bossLayer.shadows.name = "bosses-shadows";
          return { loaded: sets.map((s) => s.manifest.id), failed: [] as string[] };
        })
        .catch((e) => {
          // Defekter Atlas darf den Spiel-Entry nicht crashen (Muster Mock-Fallback).
          console.warn("[main] Boss-Layer nicht geladen:", e);
          bossLayer = null;
          return { loaded: [], failed: ["bossLayer"] };
        })
    : null;
  const fxProducer = bindSource?.simView
    ? new SimEventsBridge(bindSource.simView.enemies, fxRing)
    : null;
  fxProducer?.markBaseline();
  // Lane m11-render3d-pickups-live-wiring (K2): Pickup-Ebene im Spiel-Entry —
  // Gem-XP (Gem-Glint) kommt jetzt im ECHTEN Frame an (Offener Punkt 1 der
  // Lane-Doku m11-render3d-gem-glint-optik; der Layer renderte bisher nur im
  // Probe-Entry). EIGENER Ring + EIGENE Brücke auf derselben SoA-Sicht (Muster
  // fxRing): zwei Brücken halten je eigene Delta-Snapshots (Vertrag
  // simEventsBridge.ts), ein Ring pro Consumer (Vertrag events.ts: drain
  // leert) — so verlieren FxLayer und PickupsLayer keine DEATH-Ereignisse
  // aneinander. DEATH → Gem-Drops am echten GemDirectorSoA; CHEST/BOSS
  // (Herzen) fließen, sobald deren Produzenten pushen (Interim wie beim
  // fx-Ring). Sicht-/Rezept-Pfad pickups.ts UNVERÄNDERT (Sparkle GENAU 1 px,
  // candleWhite, ~30 % Duty — Rezept-Muss dieser Lane).
  const pickups = new PickupsLayer(scene);
  // K1 (Attribution): Layer-Name (Fix-Empfehlung 3, endurance-guard).
  pickups.mesh.name = "pickups";
  // K4-Fix (Diagnose, diese Lane): die Instanz-Quads stehen via Rezept auf +Z
  // (q = Identität in pickups.render — pickups.ts UNVERÄNDERT, Rezept-Muss).
  // Die Spiel-/Sight-Kameras blicken von Süden nach Norden (eye z = sz −
  // cos(tilt)·dist) und sehen damit die RÜCKSEITEN der Quads → FrontSide-
  // Culling hat ALLE Fragmente entfernt (Diagnose: Draw +6 tris, 0 Pixel im
  // Frame, auch mit konstantem Fragment-Shader und ohne Post-Pipeline; im
  // Probe-Entry waren die Gems sichtbar, weil dessen Kamera von Norden (+z)
  // blickt). DoubleSide macht die Ebene kameraunabhängig sichtbar — der
  // Oktahedron-Körper ist links-rechts-symmetrisch, der Sparkle bleibt GENAU
  // 1 px (Spiegelung erhält die Pixelzahl), Rezept-Atlas unberührt.
  (pickups.mesh.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
  const pickupsRing = new SimEventRing();
  const pickupsProducer = bindSource?.simView
    ? new SimEventsBridge(bindSource.simView.enemies, pickupsRing)
    : null;
  pickupsProducer?.markBaseline();
  // Lane m11-render3d-cheststage-live-wiring (K2): Truhe-Bühne im Spiel-Entry —
  // das Versprechen aus dem chest.ts-Header (m11-render3d-chest-stage:
  // „Spawn-Zelle/-Takt liefert der HOST … später der Run-Adapter") und der
  // FOLGEBEDARF aus der hud-native-skalierung-Lane (debugOpenChest feuert die
  // echte fairChestSpawn-/Öffnungs-Kette, aber kein Truhen-Mesh im Live-Frame).
  // Ring: fxRing — bei Deckel-Moment pusht die Bühne das CHEST-Ereignis in
  // denselben Ring, den die FxLayer je Frame drainiert (FX_CHEST_RAMP-Puls;
  // Push passiert im Frame-Pfad VOR fx.update, nie während des Drains —
  // Vertrag events.ts). Ohne Bindung bleibt die Bühne geparkt (Skala 0,
  // kein Draw) — Mock-Pfad unverändert. Optik (Rezept/Bake/Shader) UNVERÄNDERT.
  const chestStage = new ChestStage(scene, { ring: fxRing });
  // K1 (Attribution): Layer-Namen (Fix-Empfehlung 3, endurance-guard).
  chestStage.mesh.name = "chest";
  chestStage.shadows.name = "chest-shadows";
  // Konsum-Cursor der Beleg-Arrays (je Frame nachgezogen, siehe Frame-Pfad).
  const chestBindCursors: ChestBindCursors = { spawn: 0, open: 0 };
  // K1 (m11-render3d-hero-gameentry-bind): Held im Spiel-Entry — der Stub
  // ("rendered: false", offener Punkt m11-assets-mira-bind) ist damit erledigt:
  // hero.ts liefert den SSOT-Lade-Pfad (FIGURE_SHEET_SOURCES inklusive der
  // Quellen-Patches HERO_SOURCE_PATCHES — Mira-Stiefel) und die Bindung aus
  // der Sim-Sicht. Muster Boss-Layer: async Laden feuern und vergessen, ein
  // fehlgeschlagenes Sheet crasht den Entry NICHT (Warnung + Beleg über ready);
  // ohne geladenen Held bleibt die Ebene ein No-Op (sichtbar ab erster Bindung).
  const heroLayer = new HeroLayer(scene);
  // K1 (Attribution): Hero-Meshes sind in HeroLayer privat (heroes-Map,
  // HeroBillboard.mesh/shadow) — von main.ts aus NICHT benennbar ohne Edit an
  // der fremden Datei (hero.ts). Bedarf steht in
  // ~/games/.dispatch/requests.md (Namens-Hook hero.ts); bis dahin bleiben
  // die Hero-Kinder in der Attribution unbenannt (Muster vor Fix 3).
  void heroLayer.ready.then((r) => {
    if (r.failed.length) {
      console.warn(`[main] Hero-Layer unvollständig geladen: ${r.failed.join("; ")}`);
    }
  });
  // K3: LEVEL_UP-Anker (Vertrag fx.ts FxLayerOptions): veränderliches {x,z}-
  // Objekt, das im Frame-Loop auf der Spielerposition gehalten wird — der
  // dokumentierte Fallback „Ring am Ursprung“ ist damit ersetzt.
  const levelUpAnchor = { x: sim.playerX, z: sim.playerZ };
  const fx = new FxLayer(scene, fxRing, { levelUpAnchor });
  // K1 (Attribution): Layer-Name (Fix-Empfehlung 3, endurance-guard).
  fx.group.name = "fx";

  // -------------------------------------------------------------------------
  // K2 (Lane m11-render3d-weapon-vfx-live): Waffen-VFX am echten Waffenfeuer.
  // Der FxLayer-Drain (fx.update) verarbeitet nur Ring-Ereignisse (SPAWN/DEATH/
  // CHEST); gemalte Schuss-Sprites entstehen über den plan-getriebenen
  // spawnWeaponFx-Vertrag. Ohne diese Verdrahtung blieb spawnWeaponFx in main.ts
  // ungenutzt (K1-Zähler = 0) — Waffen waren im echten Entry unsichtbar.
  // ?fx=0 schaltet die Spawns ab (0 Aufrufe), Default = an.
  // -------------------------------------------------------------------------
  const fxWeaponEnabled = q.get("fx") !== "0";
  const LIVE_PROJECTILE_CAP = 512; // = MAX_PROJECTILES der Bind-Quelle
  const weaponShotTracker = new WeaponShotTracker(LIVE_PROJECTILE_CAP);
  const weaponShotBuf: LiveWeaponShot[] = new Array(LIVE_PROJECTILE_CAP);
  for (let i = 0; i < LIVE_PROJECTILE_CAP; i++) {
    weaponShotBuf[i] = { weaponId: "", slot: 0, x: 0, y: 0, vx: 0, vy: 0 };
  }
  // Nur-Lese-Sicht auf den Projektilsatz der Bind-Quelle (K1: kein Waffen-Event
  // im Ring; privater Pool, defensiv geprüft). Mock-Pfad → null → Pfad aus.
  const projectilePool: readonly WeaponProjectileView[] | null = bindSource
    ? (((bindSource as unknown as { projectiles?: readonly WeaponProjectileView[] }).projectiles) ?? null)
    : null;
  let weaponVfxSpawns = 0;
  let weaponVfxSkipped = 0;
  /** K1: Renderer-Spawns je Waffe (Beleg; `spawns()` bleibt die Summe). */
  const weaponVfxSpawnsByWeapon: Record<string, number> = {};

  /**
   * K3-Fortsetzung (AD-Empfehlung 2026-12-02): `flail` rendert nur das
   * Boden-Decal — `fx.spawnWeaponFx` kehrt bei `plan.ground` zurueck
   * (`fx.ts:1449`), die Kette/Kopf-Quads aus `SHOT_QUAD_SPECS.flail` wurden
   * nie gezeichnet (AD 2,0/5). Zusaetzlich zum Decal spawnen wir deshalb einen
   * Plan-Klon OHNE `ground` und OHNE `sprite` (das Sprite haengt an quads[0]
   * und waere eine zweite Sichel in der Luft) — drei prozedurale Glow-Quads
   * = Kette + Flegelkopf. Kein neues Asset, kein Balance-Touch.
   * Die Bausteine liegen als WELT-dx/dz vor (`fx.ts:1489`), deshalb werden sie
   * je Schuss in Schussrichtung gedreht (Mutation vor dem Spawn; writeQuad
   * kopiert die Werte sofort → kein Frame-Allokat).
   */
  type MutableQuad = { -readonly [K in keyof WeaponVfxQuadSpec]: WeaponVfxQuadSpec[K] };
  const flailChainPlan: WeaponVfxPlan | null = (() => {
    const base = weaponVfxPlan("flail");
    if (!base || !base.ground) return null;
    const chain = base.quads.slice(1); // [Ring, Ring, Kopf-Radial]
    if (chain.length < 3) return null;
    const quads = chain.map((q) => ({ ...q, dx: 0, dz: 0 })) as MutableQuad[];
    return { ...base, ground: null, sprite: null, quads } as WeaponVfxPlan;
  })();
  let weaponVfxChainSpawns = 0;
  /** Kette/Kopf je Schuss in Schussrichtung setzen und den Klon spawnen. */
  function spawnFlailChain(dirX: number, dirY: number, x: number, z: number, salt: number): void {
    if (!flailChainPlan) return;
    const q = flailChainPlan.quads as readonly MutableQuad[];
    // Quads: Kettenglied 0,25 m / 0,50 m, Kopf 0,75 m voraus (Spec-Offsets).
    if (q[0]) { q[0].dx = dirX * 0.25; q[0].dz = dirY * 0.25; }
    if (q[1]) { q[1].dx = dirX * 0.5; q[1].dz = dirY * 0.5; }
    if (q[2]) { q[2].dx = dirX * 0.75; q[2].dz = dirY * 0.75; }
    fx.spawnWeaponFx(flailChainPlan, x, z, salt);
    weaponVfxChainSpawns++;
  }

  // Evo-Signaturen (K4c/R2): NUR EINE gleichzeitig lesbare Signatur (AD-Befund:
  // alle 6 im 2,6-m-Fächer stapelten sich zu einer Wasch-Schliere). Ein
  // zyklischer Cursor dreht je registriertem Schuss genau einen Index weiter,
  // sobald die vorige Signatur ihre TTL erreicht hat (alle 6 live, abwechselnd).
  const liveEvoLastSpawn: number[] = LIVE_EVO_SIGNATURE_IDS.map(() => Number.NEGATIVE_INFINITY);
  const liveEvoTtl: number[] = LIVE_EVO_SIGNATURE_IDS.map(() => 0);
  /** Erlaubte Raster-Positionen im aktuellen Build (Scratch, kein Frame-Allokat). */
  const liveEvoAllowed: number[] = [];
  let liveEvoCursor = 0;
  let liveEvoTime = 0;
  let liveEvoSpawns = 0;

  /** Je Frame: neue Projektile → Schuss-Sprites (Mündungs-Offset in Flug-
   *  richtung gegen das Ausbrennen auf dem Helden, AD-Befund 2/5). */
  function feedLiveWeaponVfx(dt: number): void {
    if (!fxWeaponEnabled) return;
    liveEvoTime += dt;
    if (projectilePool) {
      const n = weaponShotTracker.detect(projectilePool, weaponShotBuf);
      for (let i = 0; i < n; i++) {
        const s = weaponShotBuf[i];
        const plan = weaponVfxPlan(s.weaponId);
        if (!plan) {
          weaponVfxSkipped++;
          continue;
        }
        // Mündung = SPIELERPOSITION + 1 m in Flugrichtung (kadenzunabhängig;
        // p.x/p.y sind nach stepProjectileKinematics schon geflogen — Reviewer-
        // Befund 10). Die Richtung trennt die 6 Waffen, statt sie auf dem
        // Helden auszubrennen (AD-Befund).
        // sim.playerX/Z sind bereits METER (simSource.syncPlayer: pxToM) — nicht
        // nochmal umrechnen. p.x/p.y (Projektil) sind v1-Pixel, nur die
        // Richtung (vx/vy) wird hier gebraucht.
        const vlen = Math.hypot(s.vx, s.vy) || 1;
        const mx = sim.playerX + (s.vx / vlen) * LIVE_SHOT_MUZZLE_OFFSET_M;
        const mz = sim.playerZ + (s.vy / vlen) * LIVE_SHOT_MUZZLE_OFFSET_M;
        // Seed-Salt deterministisch aus dem Projektilslot (Muster zielszene i+1).
        fx.spawnWeaponFx(plan, mx, mz, s.slot + 1);
        if (s.weaponId === "flail") spawnFlailChain(s.vx / vlen, s.vy / vlen, mx, mz, s.slot + 1);
        weaponVfxSpawns++;
        weaponVfxSpawnsByWeapon[s.weaponId] = (weaponVfxSpawnsByWeapon[s.weaponId] ?? 0) + 1;
      }
    }
    // K1 (Lane m11-render3d-waffen-schuss-live): Direkt-Schüsse OHNE Treffer
    // (flail/frost) tragen keinen Sicht-Schuss im Pool — die Bind-Quelle legt
    // dafür ein tick-gestempeltes Fire-Event ab (simSource.pushMissedShotEvent).
    // EIN Drain je Frame, gleiche Mündungs-Formel wie oben, gleiche Signatur.
    if (bindSource) {
      const events = bindSource.fireEvents;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const plan = weaponVfxPlan(ev.weaponId);
        if (!plan) {
          weaponVfxSkipped++;
          continue;
        }
        const mx = sim.playerX + ev.dirX * LIVE_SHOT_MUZZLE_OFFSET_M;
        const mz = sim.playerZ + ev.dirY * LIVE_SHOT_MUZZLE_OFFSET_M;
        fx.spawnWeaponFx(plan, mx, mz, (ev.tick % 97) + 1);
        if (ev.weaponId === "flail") spawnFlailChain(ev.dirX, ev.dirY, mx, mz, (ev.tick % 97) + 2);
        weaponVfxSpawns++;
        weaponVfxSpawnsByWeapon[ev.weaponId] = (weaponVfxSpawnsByWeapon[ev.weaponId] ?? 0) + 1;
      }
      // Drain: die Events sind je Frame frisch (Sim pusht im Tick-Pfad).
      events.length = 0;
    }
    // Evo-Signaturen: der Bot-Build führt die 6 Evolutionswaffen (K1/AD-Befund);
    // Fächer rechts des Spielers wie die m25-Referenz. R2: genau EINE Signatur
    // gleichzeitig — der Cursor dreht je Schuss weiter, aber nur wenn die
    // vorige TTL abgelaufen ist (keine gestapelte Waschfläche).
    maybeSpawnLiveEvoSignature();
  }

  /** Höchstens EINE lesbare Evo-Signatur; rückt den Index zyklisch weiter. */
  function maybeSpawnLiveEvoSignature(): void {
    if (!bindSource || LIVE_EVO_SIGNATURE_IDS.length === 0) return;
    if ((bindSource.enemyCount?.() ?? 0) <= 0) return;
    // K2c: im Spielermodus nur Angenommenes (Bot: alle 6, bitgleich), siehe
    // liveEvoSignatureIdsFor. Leere Liste → kein Fächer ohne Evolution.
    const allowedIds = liveEvoSignatureIdsFor(
      bindSource.combatMode,
      bindSource.evolutionsAccepted,
    );
    if (allowedIds.length === 0) return;
    // Erlaubte Positionen im LIVE_EVO_*-Raster (Winkel/Radius/TTL bleiben je
    // Index stabil; kein Allokat im Frame — Scratch-Array wird geleert).
    liveEvoAllowed.length = 0;
    for (let k = 0; k < LIVE_EVO_SIGNATURE_IDS.length; k++) {
      if (allowedIds.includes(LIVE_EVO_SIGNATURE_IDS[k])) liveEvoAllowed.push(k);
    }
    if (liveEvoAllowed.length === 0) return;
    // Lesbarkeits-Deckel (AD R2): nie alle 6 parallel. Höchstens
    // LIVE_EVO_MAX_LIVE Signaturen gleichzeitig, der Cursor dreht je Schuss
    // weiter (alle 6 kommen über die Zeit dran).
    let live = 0;
    for (let k = 0; k < LIVE_EVO_SIGNATURE_IDS.length; k++) {
      if (liveEvoTime - liveEvoLastSpawn[k] < liveEvoTtl[k]) live++;
    }
    if (live >= LIVE_EVO_MAX_LIVE) return;
    const i = liveEvoAllowed[liveEvoCursor % liveEvoAllowed.length];
    const plan = weaponVfxPlan(LIVE_EVO_SIGNATURE_IDS[i]);
    if (!plan) return;
    const a = (LIVE_EVO_ANGLE_DEG[i] * Math.PI) / 180;
    const r = LIVE_EVO_RADIUS_M + (i % 2) * LIVE_EVO_RADIUS_STEP_M;
    // sim.playerX/Z = METER (simSource.syncPlayer), direkt verwenden.
    fx.spawnWeaponFx(plan, sim.playerX + Math.cos(a) * r, sim.playerZ + Math.sin(a) * r, i + 1);
    liveEvoLastSpawn[i] = liveEvoTime;
    liveEvoTtl[i] = plan.ttl;
    liveEvoSpawns++;
    liveEvoCursor = (i + 1) % LIVE_EVO_SIGNATURE_IDS.length;
  }

  /** K1 Dispose-Pfad (Muster fx.ts: Geo/Material disposen, Gruppe aus der Szene). */
  function disposeFx(): void {
    scene.remove(fx.group);
    for (const child of fx.group.children) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
  }

  const status = document.getElementById("lf3d-status");
  let camName: CamName = "game";
  let pose: { x: number; z: number } | null = null;
  let walk: { t0: number; seconds: number } | null = null;
  const WALK_LEG_M = 5;

  // Debug/Probe-Schalter (Spike): ?post=0 überspringt die Post-Pipeline.
  const usePost = q.get("post") !== "0";

  // Budget-Beleg (K4): info über beide Pässe (Szene + Post) akkumulieren.
  renderer.info.autoReset = false;

  let last = performance.now();
  // Biom-Tint (K2): Scratch-Gewichte — 0 Allokationen im Frame (Leitfaden §10).
  const biomeScratch = new Float32Array(3);
  let jsMsAvg = 0;
  let jsMsMax = 0;
  // K2 (m11-render3d-main-attribution-hooks, Fix-Empfehlung 4 endurance-guard):
  // Rolling-ms je System (Muster jsMs/post.renderMs) für billboards/details/
  // worldfield — schließt die letzte Attribution-Lücke (Rest-JS ≈ gesamt −
  // sim − fx − post − diese drei ≈ 0). Messwerte, KEIN Verhalten-Change.
  let billboardsMsAvg = 0;
  let billboardsMsMax = 0;
  let detailsMsAvg = 0;
  let detailsMsMax = 0;
  let worldMsAvg = 0;
  let worldMsMax = 0;
  /** K2-Nachtrag (Attribution, Abnahme Rest-JS ≤ 0,2 ms): der HUD-Draw ist
   * der größte verbleibende unattribuierte Posten — eigener Rolling-ms-Hook
   * im selben Muster. Messwert, KEIN Verhalten-Change. */
  let hudMsAvg = 0;
  let hudMsMax = 0;
  /** K1-Beleg: JS-ms der Effekt-Ebene je Frame (fx.update allein, Probe-Tor < 0.5 ms). */
  let fxJsMsAvg = 0;
  let fxJsMsMax = 0;
  /** K2-Beleg: Op-Anzahl des letzten HUD-Frames (Hook für Probe/Verify). */
  let hudOpsCount = 0;
  /** K1-Beleg: letzter HUD-Zustand (Probe/Abnahme — Live-Felder ≠ Demo-Felder). */
  let lastHudState: ReturnType<HudStateSource> | null = null;
  /** K2-Beleg: Boss-Banner-ViewModel des letzten HUD-Frames (null = kein Banner). */
  let lastHudBanner: BossBannerViewModel | null = null;
  /** K3 (post.render-tSec): Sim-Sekunden (tSec) zum post.render-Aufruf des
   * letzten Frames + Dauer des Post-Passes (ms) — MESSWERTE, kein Verhalten-
   * Change; Probe/Verify liest sie über __lf3d.post. */
  let postTSec = 0;
  let postRenderMsAvg = 0;
  let postRenderMsMax = 0;

  function camRightVector(out: THREE.Vector3): THREE.Vector3 {
    return out.set(1, 0, 0).applyQuaternion(camera.quaternion);
  }
  const camRight = new THREE.Vector3();

  function frame(now: number): void {
    const t0 = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    renderer.info.reset();

    const tSec = source.animTime();
    // K3 (m11-render3d-levelup-wahl-echt): Panel-Uhr auf Render-Zeit (läuft auch
    // bei stehender Sim weiter — der 20-s-Timeout muss greifen können).
    panelClockS += dt;
    // K3: Spielermodus — die WAHL vor dem Sim-Schritt granten, damit der Build
    // im ersten weiterlaufenden Tick schon steht (gewählt == angewendet, kein
    // zweiter RNG-Zug). Danach: Solange das Panel offen ist, steht die Welt
    // (kein advance → keine Ticks, Tick-Delta 0); die Render-/Panel-Uhr läuft.
    if (playerCombat) {
      const res = levelupFeed.takeResolution();
      if (res) {
        powerupsLayer.grantLevelUp(res.offers, res.index);
        const chosen = res.offers[res.index];
        lastLevelupResolution = {
          level: res.level, index: res.index, timeout: res.timeout,
          offerId: chosen ? `${chosen.kind}:${chosen.id}:${chosen.level}` : "",
        };
        // K3: weitere Stufen aus demselben Tick mit dem JETZT aktuellen Build
        // eröffnen (Panel bleibt dafür offen, Sim bleibt angehalten).
        levelupFeed.resume(powerupsLayer.build.weapons, powerupsLayer.build.passives);
      }
    }
    const levelupPaused = playerCombat && levelupFeed.open;
    // K2: Eingabe in den EINEN Kanal schreiben — Panel offen ⇒ 0 (die Sim steht
    // ohnehin; so kann ein gehaltener Key nach dem Schließen nicht „nachfeuern",
    // weil erst der nächste Frame wieder Achsen setzt). Tasten + Drag werden
    // addiert, `setPlayerInput` normalisiert.
    if (playerCombat && bindSource) {
      if (levelupPaused) {
        bindSource.setPlayerInput(0, 0);
      } else {
        const k = playerAxesFromKeysInto(pressedKeys, keyAxes);
        const px = pointerDrag.active ? pointerDrag.x : 0;
        const pz = pointerDrag.active ? pointerDrag.z : 0;
        bindSource.setPlayerInput(k.x + px, k.z + pz);
      }
    }
    // Quelle weiterspielen (K2): bei Injektion gehört der Spieler der Quelle
    // (echter Sim-Takt), der Mock-Fallback behält die Sicht-Hooks.
    // K2 (m11-render3d-hitstop-lokal): Den lokalen Impact-Stop kapselt die
    // Quelle selbst (SimBindSource.advance spielt bei aktiver Stop-Uhr keine
    // Ticks, kein dt-Nachholen) — Render/Kamera/HUD/Partikel laufen weiter.
    if (!levelupPaused) source.advance(dt);
    if (injected) {
      // Spielerposition/-richtung kommt aus der Sim — nichts überschreiben.
    } else if (walk) {
      const wt = (now - walk.t0) / 1000;
      const leg = ((Math.floor(wt / (walk.seconds / 4)) % 4) + 4) % 4; // +4: JS-% bleibt bei Negativwerten negativ (Timing-Randfall wt<0)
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
    // K2: S2-Brücke NACH dem Sim-Schritt bedienen (Delta-Detektor, Vertrag
    // simEventsBridge.ts). advance() spielt mehrere Ticks je Frame — das
    // Delta wird je Frame gebatcht (Interim, Lane-Doku); Tick-Stempel ist
    // der SIM-Tick, nie die Wanduhr. Drain passiert in fx.update (unten).
    if (fxProducer) fxProducer.observeTick(source.tickNow?.() ?? 0);
    // K2 (m11-render3d-pickups-live-wiring): Pickup-Brücke NACH dem Sim-Schritt
    // bedienen (Delta-Detektor, dieselbe Tick-Quelle wie fxProducer).
    if (pickupsProducer) pickupsProducer.observeTick(source.tickNow?.() ?? 0);
    // K3: LEVEL_UP-Anker je Frame aktuell halten (FxLayer liest ihn in update).
    levelUpAnchor.x = sim.playerX;
    levelUpAnchor.z = sim.playerZ;

    lights.update(sim.playerX, sim.playerZ, tSec);
    // Biom-Tint (K2, m11-world-biome): Nebel-/Hintergrund-/Hemisphere-Farben aus
    // den Zonen-Gewichten an der Spielerposition (0 Allokationen — Scratch-Puffer).
    // Grundfarben des Bodens bleiben beim WorldField-Splat (m11-world-ground-mood);
    // die Zonen wirken in der Hauptszene über Fog/Himmel/Hemisphere.
    lights.setBiome(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED, biomeScratch));
    // K2 (Attribution): Rolling-ms billboards (Messhaken, kein Verhalten-Change).
    const tBillboards = performance.now();
    billboards.update(sim, lights.lantern.position, tSec);
    const billboardsJs = performance.now() - tBillboards;
    billboardsMsAvg = billboardsMsAvg * 0.95 + billboardsJs * 0.05;
    if (billboardsJs > billboardsMsMax) billboardsMsMax = billboardsJs;
    // K1 (m11-render3d-main-levelup-anschluss): Powerup-Ebene im Frame-Pfad —
    // Pop-Alter (stepSim, deterministisch) + Mirror in die Instanzen (render,
    // Spielerposition in Metern via pxToM, dieselbe Laterne wie Gegner/Boss).
    // Ohne Grants bleibt mesh.count 0 (PARK-Slots) → kein Draw, kein Verhalten-
    // Change für den Mock-Pfad.
    powerupsLayer.stepSim(dt);
    powerupsLayer.render(pxToM(sim.playerX), pxToM(sim.playerZ), lights.lantern.position, tSec);
    // K2 (m11-render3d-pickups-live-wiring): Pickup-Ebene im Frame-Pfad —
    // EIN drain je Frame (DEATH → Drops an der Todesposition, Vertrag
    // events.ts: Push passiert nur in observeTick, nie während des Drains),
    // dann EIN Sim-Schritt mit der ECHTEN Spielerposition (Meter → v1-Pixel,
    // wie powerupsLayer) und der Mirror in die Instanzen (dieselbe Laterne wie
    // Gegner/Held). Ohne Tode bleibt mesh.count 0 (PARK-Slots) → kein Draw,
    // kein Verhalten-Change (auch im Mock-Pfad ohne Brücke).
    pickups.drainEvents(pickupsRing);
    pickups.stepSim(dt, pxToM(sim.playerX), pxToM(sim.playerZ));
    pickups.render(lights.lantern.position, tSec);
    // Lane m11-render3d-cheststage-live-wiring (K2): Truhe-Bühne aus der
    // echten Truhen-Kette — Cursor-Konsum der Beleg-Arrays (wireChestBindEvents)
    // + EIN Bühnenschritt je Frame (Muster pickups.stepSim: echte dt; die
    // SSOT-Maschine stepChestOpenings läuft in der Bühne). VOR fx.update:
    // der lid-Moment pusht das CHEST-Ring-Ereignis in den fxRing, den
    // fx.update im SELBEN Frame drainiert (FX_CHEST_RAMP-Puls). Ohne Bindung
    // (Mock) keine Events und kein Schritt — Bühne bleibt geparkt (Skala 0,
    // kein Draw, Mock-Pfad bitgleich).
    if (bindSource) {
      wireChestBindEvents(chestStage, bindSource.chestSpawnEvents, bindSource.chestOpenEvents, chestBindCursors);
      chestStage.step(dt * 1000, lights.lantern.position, source.tickNow?.() ?? 0, tSec);
    }
    // K6: Boss-Slots je Frame aus dem BossMirror (tick-genau, PARK_M-Slots
    // bleiben unsichtbar — syncMirror-Vertrag bosses.ts). Laterne = dieselbe
    // Warm-Quelle wie für Gegner/Requisiten.
    if (bossLayer && bindSource) {
      bossLayer.setLantern(lights.lantern.position);
      bossLayer.syncMirror(bindSource.bossView, lights.lantern.position, source.tickNow?.() ?? 0);
    }
    // K1 (m11-render3d-hero-gameentry-bind): Held je Frame aus der SIM-Sicht
    // binden (Pose/Facing/Frame — bindHeroFromView; Laterne = dieselbe Warm-
    // Quelle wie für Gegner/Bosse). No-Op, bis der erste Sheet geladen ist.
    heroLayer.update(sim, lights.lantern.position);
    // K2 (m11-render3d-sight-hidehero): im Sight-Belegframe (closeup) den
    // aktiven Held verstecken — NUR mit Option und NUR an der Sight-Kamera.
    // update() setzt visible je Frame neu → kein Zustands-Leak, der Default-
    // Pfad (Option aus / andere Kamera) bleibt bitgleich.
    const heroBb = heroLayer.active;
    if (heroBb && !sightHeroVisibleForCamera(camName, sightHideHero)) {
      heroBb.mesh.visible = false;
      heroBb.shadow.visible = false;
    }

    // Kamera: Spieler-relativ (game/closeup, am Texelraster eingerastet) oder
    // Welt-feste Referenz-Kamera (overview/shore/ground).
    const setup = CAM_SETUP[camName];
    if (setup.eye && setup.target) {
      camera.fov = setup.fov;
      camera.updateProjectionMatrix();
      camera.position.set(...setup.eye);
      camera.lookAt(...setup.target);
    } else {
      // K1 (m11-render3d-sight-lookat-hook): Look-at-Ziel NUR an der Sight-
      // Kamera (closeup) — der Anker rückt auf das Ziel-Prop (dist/tilt/fov/
      // lift unverändert); ohne Ziel exakt der bisherige Pfad (bitgleich).
      // lookProp/Scratch je Frame einmal ziehen (reviewer-Nits: kein Doppel-
      // aufruf, 0 Allokation — Scratch wird wiederverwendet).
      const lookProp = sightLookAtForCamera(camName, sightLookAtTarget);
      sightCloseupAnchor(sim.playerX, sim.playerZ, lookProp, camAnchorScratch);
      const groundY = heightNearest(camAnchorScratch.x, camAnchorScratch.z);
      const tilt = ((setup.tiltDeg ?? 50) * Math.PI) / 180;
      const dist = setup.dist ?? 14;
      // K3: Shot-Dolly nur an der Sight-Kamera (closeup), 0/null ⇒ dist.
      const eyeDist = sightCloseupDolly(camName === "closeup" ? sightDollyM : null, dist);
      const focusY = camName === "closeup" ? sightFocusY : null;
      const texel = (2 * dist * Math.tan((setup.fov * Math.PI) / 360)) / LOW_RES_H;
      const sx = Math.round(camAnchorScratch.x / texel) * texel;
      const sz = Math.round(camAnchorScratch.z / texel) * texel;
      camera.position.set(sx, groundY + Math.sin(tilt) * eyeDist, sz - Math.cos(tilt) * eyeDist);
      camera.fov = setup.fov;
      camera.updateProjectionMatrix();
      // K1: mit Look-at-Ziel auf die vertikale PROP-MITTE zielen (Zielhöhe aus
      // props.status.loaded; unbekannt → setup.lift wie beim Spieler-Pfad) —
      // nur so sind hohe Props (Ruinen-Wand 3,6 m) mittig geframt. Distanz/
      // Neigung/FOV unverändert.
      // K3 (#30443): ohne Look-at-Ziel trägt der Shot-Fokus (Subjekt-Mitte) die
      // Bildmitte; Default (null) = setup.lift (bitgleich).
      camera.lookAt(sx, groundY + sightLookAtY(lookProp?.heightM, sightCloseupFocusY(focusY, setup.lift ?? 0.6)), sz);
    }

    // K2 (m11-render3d-mond-rim-anbindung): Mond-Rim an Requisiten NACH dem
    // Kamera-Update (Vertrag propsGltf.ts/updateMoonRim, Lane-Doku
    // m11-render3d-mond-rim-bind) — uCamPos der Rim-Ebenen folgt sonst nicht
    // der echten Kamera (Vorher-Probe K1: Abweichung 0.191, Beleg in
    // docs/lanes/m11-render3d-mond-rim-anbindung.md).
    props.updateMoonRim(camera);

    // K2 (m11-render3d-weapon-vfx-live): neue Projektile dieses Frames als
    // gemalte Waffen-Shot-Sprites in die bestehende FxLayer schreiben — VOR
    // dem Drain/Update, damit die Quads im SELBEN Frame mitrendern.
    feedLiveWeaponVfx(dt);

    // K1: Effekt-Ebene nach der Kamera, VOR world.update (Kamera-Uniforms
    // stimmen — Anschluss-Punkt fx-layer-Doku Punkt 3); EIN drain je Frame
    // (Vertrag events.ts) geschieht in fx.update.
    const tFx = performance.now();
    fx.update(dt, camera);
    const fxJs = performance.now() - tFx;
    fxJsMsAvg = fxJsMsAvg * 0.95 + fxJs * 0.05;
    if (fxJs > fxJsMsMax) fxJsMsMax = fxJs;

    // K2 (Attribution): Rolling-ms worldfield/details (Messhaken).
    const tWorld = performance.now();
    world.update(camera.position, lights.lantern.position, tSec);
    const worldJs = performance.now() - tWorld;
    worldMsAvg = worldMsAvg * 0.95 + worldJs * 0.05;
    if (worldJs > worldMsMax) worldMsMax = worldJs;
    const tDetails = performance.now();
    details.update(camera.position, camRightVector(camRight), tSec);
    const detailsJs = performance.now() - tDetails;
    detailsMsAvg = detailsMsAvg * 0.95 + detailsJs * 0.05;
    if (detailsJs > detailsMsMax) detailsMsMax = detailsJs;

    // K1 (Lane m11-render3d-grasebene-einbau): Gras-Ebene je Frame — Fenster/
    // Wind/Laterne. lamp wird mutiert, nicht neu alloziert.
    const lp = lights.lantern.position;
    grassLamp.x = lp.x;
    grassLamp.y = lp.y;
    grassLamp.z = lp.z;
    grass.update(camera.position, tSec, grassLamp);

    // K3 (post.render-tSec, Lane m11-render3d-main-bossmirror-live): tSec des
    // Frames + Dauer des Post-Passes je Frame erfassen (Messwert, KEIN
    // Verhalten-Change — die Pipeline rendert unverändert). Die eigentliche
    // tSec-Übergabe an post.render (dawn-cycle-Bedarf: uTime/Exposure aus der
    // Sim-Zeit statt Wanduhr) braucht einen post.ts-Export
    // (`render(scene, camera, tSec?)`) — fremde Datei, Bedarf in requests.md.
    const tPost = performance.now();
    if (usePost) {
      post.render(scene, camera);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
    postTSec = tSec;
    const postJs = performance.now() - tPost;
    postRenderMsAvg = postRenderMsAvg * 0.95 + postJs * 0.05;
    if (postJs > postRenderMsMax) postRenderMsMax = postJs;

    // K1 (m11-render3d-main-levelup-anschluss): EIN drain des echten Level-Up-
    // Rings je Frame, VOR dem HUD-Update (Vertrag events.ts: kein Push während
    // des Drains — die Bind-Quelle pusht in stepTick/grantXp, der Drain liegt
    // hier im Frame-Pfad; der Fx-Ring bleibt davon getrennt, siehe oben).
    // Fan-out (siehe oben): Grant zieht der Layer, das Panel-Ereignis der Feed.
    bindSource?.events.drain(levelupFanout);

    // K2: HUD-Update pro Frame aus der Zustandsquelle (ViewModel -> Ops ->
    // Canvas). Glyphen kommen aus dem Cache — bei stehendem HUD kein Re-Render
    // (Muster m10-ui-text-cost); nur fillRect/drawImage je Frame. Der Einstieg
    // ist seit K2 (Lane m11-render3d-main-bossmirror-live) hudViewModelWithBoss
    // (Vertrag hud-boss-banner „Offene Punkte" Nr. 2): planHudOverlay liest
    // vm.boss automatisch mit — ohne Boss-Felder bleibt der Plan op-identisch,
    // mit Live-Feldern (K1) zeichnet das Banner echten Namen/HP/Countdown.
    lastHudState = hudSource();
    // K2 (diese Lane): Demo-Override für die Evo-Hint-Zone — NUR Demo-Pfad
    // (?mock=1, ohne Bindung), nur wenn __lf3d.evoHint.set() gesetzt hat;
    // ohne Override bitgleich zum alten Zustand (Wächter
    // tests/main-bossmirror-live.test.ts: Demo-Fallback bleibt getrennt).
    lastHudState = !bindSource && demoEvolutionReady
      ? { ...lastHudState, evolutionReady: demoEvolutionReady }
      : lastHudState;
    const hudVm = hudViewModelWithBoss(hudRes.w, hudRes.h, lastHudState);
    lastHudBanner = hudVm.boss;
    // K2-Nachtrag (Attribution): Rolling-ms HUD-Draw (Messhaken).
    const tHud = performance.now();
    hudOpsCount = hudOverlay.draw(hudVm);
    const hudJs = performance.now() - tHud;
    hudMsAvg = hudMsAvg * 0.95 + hudJs * 0.05;
    if (hudJs > hudMsMax) hudMsMax = hudJs;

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
        `render3d sight | sim ${source.label} | ${sim.count} enemies | calls ${info.render.calls} tris ${info.render.triangles}`;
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
    // K1 (Lane m11-render3d-main-probe-nan, Root-Cause): nicht-finite/
    // undefinierte Größen werden VERWORFEN — vorher schrieb die ungeschützte
    // aspect-Schreibung `w / h` bei `setResolution(undefined, undefined)` NaN
    // in die Projektionsmatrix (makePerspective left/right = NaN) und culledte
    // damit die GESAMTE Szene (schwarze Frames) — ohne Selbstheil, weil der
    // Frame-Loop die aspect nie neu schreibt. Gültige Aufrufe bleiben bytegleich.
    if (!validResolution(w, h)) {
      console.warn(`[lf3d] setResolution verworfen (nicht-finit/<1): ${String(w)}x${String(h)}`);
      return;
    }
    renderer.setSize(w, h, false);
    post.resize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lowRes.w = w;
    lowRes.h = h;
    // Reviewer-Befund 2: EIN resize() für WebGL-CSS, Stage und HUD-Backing —
    // kein Desync mehr zwischen setResolution und späterem window-resize.
    resize();
  }

  // Beleg-Hook für scripts/verify-3d.mjs (K4) + Sicht-Belege (K2).
  // K1 (m11-render3d-hero-gameentry-bind): gemeinsame Projektion für den
  // kamera.hero-Hook (figures() hat ihre eigene, unverändert) — Projektion
  // liest nur den Kamerazustand des letzten Frames (Probe-Hook, kein Frame-Pfad).
  const kameraProject = (x: number, y: number, z: number) =>
    new THREE.Vector3(x, y, z).project(camera).clone();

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
    // K2-Beleg (Lane m11-render3d-grasebene-einbau): A/B der Gras-Ebene am
    // SELBEN Frame (Cross-Run-Vergleich ist wegen Sim-Animationsrauschen
    // ungueltig, belegt: 2 identische Laeufe 11-16 % AE bei fuzz 5 %).
    // Nur Mess-Hook, kein Spielverhalten (Default sichtbar).
    grass: {
      setVisible: (v: boolean) => {
        grass.group.visible = v;
        return grass.group.visible;
      },
      visible: () => grass.group.visible,
      count: () => grass.count,
      meshName: grass.mesh.name,
    },
    resStage: RES_STAGE,
    /**
     * K5-Beleg (m11-render3d-entry-spielerinput): Weltpunkt (m) → Pixel in der
     * Low-Res-Content-Auflösung. Nur Mess-Hook (Probe prüft „rechts am Schirm"
     * gegen die echte Kamera), kein Spielverhalten.
     */
    projectToScreen: (x: number, z: number, y = 0.8) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return { x: (v.x + 1) * 0.5 * lowRes.w, y: (1 - v.y) * 0.5 * lowRes.h };
    },
    simSource: {
      kind: source.kind,
      label: source.label,
      injected: injected !== null,
      count: () => sim.count,
      player: () => ({ x: sim.playerX, z: sim.playerZ }),
      animTime: () => source.animTime(),
      tick: source.tickNow ?? null,
    },
    // K1/K2 (m11-render3d-hitstop-lokal): Beleg-Hook der Stop-Uhr — enabled
    // (?hitstop=0), Restlaufzeit und Zaehler; nur Mess-Hook, kein Verhalten.
    hitStop: {
      enabled: () => bindSource?.hitStopOn ?? false,
      activeMs: (nowMs?: number) => (bindSource ? bindSource.hitStopActiveMs(nowMs ?? performance.now()) : 0),
      stats: () => bindSource?.hitStopStats ?? null,
    },
    setResolution,
    // K1 (m11-render3d-hud-levelup-verkabelung): deterministischer XP-Hook für
    // Probe/Abnahme — echter Level-Up-Moment (grantXp → applyXp-SSOT → Ring →
    // drain → Feed → Panel), Muster bosses.spawn (Debug-Inszenierung, kein
    // Spielverhalten). Rückgabe: Level nach dem Grant (null ohne Bindung).
    grantXp: (amount: number) => {
      bindSource?.grantXp(amount);
      return bindSource?.level ?? null;
    },
    // Lane m11-render3d-cheststage-live-wiring (K2/K3): Beleg-Hook der Truhe-
    // Bühne (Muster __lf3d.fx/__lf3dSimBind) — Zustand + Slot-Positionen für
    // Probe/Abnahme (meshPresent + Position nahe Sim-Event). Mess-Hook, kein
    // Spielverhalten.
    chest: {
      stage: chestStage,
      state: () => ({
        live: chestStage.logic.liveCount(),
        metrics: { ...chestStage.logic.metrics },
      }),
      slots: () => {
        const out: ({ slot: number; x: number; z: number; active: boolean; closed: boolean } | null)[] = [];
        for (let i = 0; i < chestStage.logic.capacity; i++) {
          const s = chestStage.logic.slotState(i);
          out.push(s ? { slot: s.slot, x: s.x, z: s.z, active: s.active, closed: s.closed } : null);
        }
        return out;
      },
    },
    // K2 (diese Lane m11-render3d-evo-hint-wiring): Evo-Hint-Hook — set/clear
    // setzt den Demo-Override NUR im Demo-Pfad (?mock=1, Präzedenz grantXp:
    // Debug-Inszenierung); im Bind-Pfad bleibt set() wirkungslos (echte
    // Build-SSOT gewinnt). ready() liest den WIRKSAMEN Zustand (Bind: echte
    // Liste; Demo: Override) — Beleg für Probes.
    evoHint: {
      set: (names: string[]) => {
        demoEvolutionReady = names.map((n) => ({ name: n }));
      },
      clear: () => {
        demoEvolutionReady = null;
      },
      ready: () =>
        bindSource
          ? liveEvoReadyItems().map((e) => e.name)
          : (demoEvolutionReady?.map((e) => e.name) ?? []),
    },
    level: () => bindSource?.level ?? null,
    // K1/K3 (m11-render3d-main-levelup-anschluss): Panel-/Build-Beleg-Hook —
    // die Probe vergleicht Panel-Offerten mit der Build-SSOT (powerupsLayer.
    // build) und tippt über pick() (K2-Eingangsverkabelung). dropped = Watch
    // auf den Ring-Überlauf (Kapazität 16, Vertrag simSource.ts).
    levelup: {
      build: () => ({
        weapons: powerupsLayer.build.weapons.map((w) => ({ ...w })),
        passives: powerupsLayer.build.passives.map((p) => ({ ...p })),
      }),
      fields: () => (lastLevelupFields ? { ...lastLevelupFields } : null),
      open: () => levelupFeed.open,
      dropped: () => bindSource?.events.dropped ?? 0,
      pick: (index: number) => levelupFeed.pick(index),
      /** K3-Beleg (gewaehlt == angewendet): die zuletzt grantete Entscheidung. */
      resolution: () => (lastLevelupResolution ? { ...lastLevelupResolution } : null),
      // K3-Beleg (SSOT-Vergleich): Offerten/Hints aus dem JETZTigen Build
      // neu berechnet — die Probe vergleicht sie mit dem GERENDERTEN Panel
      // (hud vm cards/hints). expectedOffers nutzt denselben Vertrag wie die
      // Panel-Quelle (generateOffers + levelupOfferSeed(level)).
      expectedOffers: () =>
        lastLevelupFields
          ? generateOffers(
              powerupsLayer.build.weapons, powerupsLayer.build.passives,
              new SeededRng(levelupOfferSeed(lastLevelupFields.level)),
            ).map((o) => ({ ...o }))
          : null,
      expectedHints: () => [...levelupHints],
      // K3-Beleg (Eingangsverkabelung/Evolutionspfad): echte Grants über die
      // Layer-API applyOffer (Waffe ODER Passiv, Progressions-API — Debug-
      // Inszenierung, Muster bosses.spawn; macht den Evolutionspfad für den
      // hint-Beleg deterministisch erreichbar).
      applyOffer: (offer: Offer) => powerupsLayer.applyOffer(offer),
    },
    jsMs: () => ({ avg: jsMsAvg, max: jsMsMax }),
    // K2 (m11-render3d-main-attribution-hooks): Rolling-ms je System (Fix-
    // Empfehlung 4 endurance-guard) — Lesung für Probe/Verify. Rest-JS =
    // jsMs − post.renderMs − fx.jsMs − ms.billboards − ms.details − ms.world.
    ms: {
      billboards: () => ({ avg: billboardsMsAvg, max: billboardsMsMax }),
      details: () => ({ avg: detailsMsAvg, max: detailsMsMax }),
      world: () => ({ avg: worldMsAvg, max: worldMsMax }),
      hud: () => ({ avg: hudMsAvg, max: hudMsMax }),
    },
    pending: null as [number, number][] | null,
    last: null as number[][] | null,
    anchor,
    fieldProbe: (x: number, z: number) => ({ cell: cellAt(x, z), h: heightNearest(x, z) }),
    // K1 (m11-render3d-ladezeit-v2): Zustand des GLB-Parallel-Vorwärmens
    // (Lade-Pfad-Hebel) — progress 0..1 monoton, loaded/failed aus dem Job.
    propsPreload: propsPreloadState,
    propsReady: props.ready as Promise<PropsStatus>,
    // K6 (m11-render3d-scene-abnahme): Boss-Schicht-Zustand für Probe/Abnahme —
    // laden/failed aus dem Async-Ladepfad, Debug-Spawn (v1-Hook) für Shot-
    // Inszenierung, Sichtzähler ohne Leichen-Slots.
    bosses: bossLoad
      ? {
          ready: () => bossLoad,
          spawn: (i: number) => {
            bindSource?.debugSpawnBoss(i);
            return bindSource?.bossAliveCount() ?? 0;
          },
          alive: () => bindSource?.bossAliveCount() ?? 0,
          visible: () => bossLayer?.visibleCount ?? -1,
          layer: () => bossLayer,
        }
      : null,
    // K2 (m11-render3d-scene-abnahme): Szenen-Zustand für Probe/Abnahme —
    // Requisiten-Proben (Nah-Shot-Inszenierung), Licht-Bindung, Biom-Gewichte.
    sceneInfo: () => ({
      propSamples: props.status.samples,
      glbInstances: props.status.glbInstances,
      fallbackInstances: props.status.fallbackInstances,
      lanternAccents: lights.accents.length,
      moodBound: lights.moodBoundToTerrain,
      biome: Array.from(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED)),
    }),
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
      // K1 (m11-render3d-sight-lookat-hook): Probe-API — Look-at-Ziel der
      // Sight-Kamera setzen/lesen (Rezept-Name gegen props.status aufgelöst;
      // null = Default Spieler-Pose, bitgleich). Rückgabe: aufgelöstes Ziel
      // oder null (unbekanntes Rezept wird NICHT gesetzt).
      setLookAt: (name: string | null) => {
        sightLookAtName = name;
        sightAnchorId = null;
        sightLookAtTarget = name
          ? resolveSightLookAtFromStatus(name, props.status, { x: sim.playerX, z: sim.playerZ })
          : null;
        return sightLookAtTarget;
      },
      lookAt: () => sightLookAtTarget,
      // K2 (m11-render3d-sight-lookat-naechste): Probe-API — Look-at-Ziel
      // DIREKT auf einen wispRuinAnchors-Anker legen (TypeId, Quelle
      // details.ts nur lesend). null = zurück auf den Rezept-/Default-Pfad.
      // Rückgabe: aufgelöstes Ziel oder null (unbekannte TypeId wird NICHT
      // gesetzt).
      setAnchor: (id: string | null) => {
        sightAnchorId = sightAnchorIdFromParam(id);
        sightLookAtName = null;
        sightLookAtTarget = sightAnchorId
          ? resolveSightAnchorFromAnchors(sightAnchorId, wispRuinAnchors(), props.status.loaded)
          : null;
        return sightLookAtTarget;
      },
      // K2 (m11-render3d-sight-hidehero): Probe-API — Held im Sight-Belegframe
      // verstecken/zeigen (nur closeup-Pfad, siehe sightHeroVisibleForCamera).
      setHideHero: (on: boolean) => {
        sightHideHero = on;
        return sightHideHero;
      },
      hideHero: () => sightHideHero,
      // K3 (#30443): Shot-Framing des Closeups — Fokus-Höhe (Subjekt-Mitte)
      // und Dolly auf der Blickachse; null/0 = Bestand (bitgleich).
      setFocusY: (y: number | null) => {
        sightFocusY = y !== null && Number.isFinite(y) ? y : null;
        return sightFocusY;
      },
      focusY: () => sightFocusY,
      setDolly: (m: number | null) => {
        sightDollyM = m !== null && Number.isFinite(m) && m > 0 ? m : null;
        return sightDollyM;
      },
      dolly: () => sightDollyM,
    },
    // Lane m11-render3d-kamera-zielbild (K1/K3): reines Mess-Hook — projiziert
    // die GERENDERTEN Billboard-Quadrate (Instanz-Matrizen; Position = Füße,
    // Y-Skalierung = Welthöhe aus dem Atlas) in NDC → Anteil an der Bildhöhe.
    // Nur LESEN (billboards/bosses unangetastet), kein Verhalten-Change.
    kamera: {
      spec: () => {
        const dist = CAM_SETUP.game.dist ?? 0;
        const halfExtentM = dist * Math.tan((CAM_SETUP.game.fov * Math.PI) / 360);
        return {
          camName,
          fovDeg: CAM_SETUP.game.fov,
          tiltDeg: CAM_SETUP.game.tiltDeg ?? 50,
          distM: dist,
          lowResW: LOW_RES_W,
          lowResH: LOW_RES_H,
          // Sichtfeld in Metern an der Spieler-Ebene (§5.3-Ziel: 18-22 m breit):
          widthM: 2 * halfExtentM * (LOW_RES_W / LOW_RES_H),
          heightM: 2 * halfExtentM,
        };
      },
      // Diagnose (K1): lebende Slots laut Quelle + Sim-Tick — erklärt die
      // Dichte nahe dem Spieler (Spawn-Ring, Bot-Tempo).
      sim: () => ({
        aliveCount: bindSource?.enemyCount?.() ?? null,
        tick: source.tickNow?.() ?? null,
        player: { x: sim.playerX, z: sim.playerZ },
        meshCount: billboards.mesh.count,
      }),
      figures: () => {
        const v = new THREE.Vector3();
        // .clone(): project() wird zweimal je Figur gerufen — sonst würden
        // feet/head dasselbe Vektor-Objekt teilen (NDC-Delta = 0).
        const project = (x: number, y: number, z: number) => v.set(x, y, z).project(camera).clone();
        interface Fig {
          kind: "enemy" | "boss";
          classId: string;
          heightM: number;
          heightFrac: number;
          ndcX: number;
          ndcY: number;
          camDistM: number;
        }
        const out: Fig[] = [];
        // Gegner: Instanz-Matrizen des echten Renders (Kompakt-Slots 0..count-1).
        const mesh = billboards.mesh;
        const mat = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scl = new THREE.Vector3();
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, mat);
          mat.decompose(pos, quat, scl);
          const h = Math.abs(scl.y);
          if (!(h > 0)) continue;
          const feet = project(pos.x, pos.y, pos.z);
          const head = project(pos.x, pos.y + h, pos.z);
          out.push({
            kind: "enemy",
            classId: TYPE_CLASS_IDS[sim.type[i]] ?? `type${sim.type[i]}`,
            heightM: h,
            heightFrac: Math.abs(head.y - feet.y) / 2,
            ndcX: feet.x,
            ndcY: feet.y,
            camDistM: camera.position.distanceTo(pos),
          });
        }
        // Bosse: BossMirror-Slots (x/z Meter, PARK_M wenn inaktiv) + Welthöhe.
        if (bindSource) {
          const bv = bindSource.bossView;
          for (let i = 0; i < bv.count; i++) {
            if (!bv.alive[i]) continue;
            const h = (WORLD_HEIGHT_M as Record<string, number>)[bv.bossIds[i]] ?? 2;
            const gy = heightNearest(bv.x[i], bv.z[i]);
            const feet = project(bv.x[i], gy, bv.z[i]);
            const head = project(bv.x[i], gy + h, bv.z[i]);
            out.push({
              kind: "boss",
              classId: bv.bossIds[i],
              heightM: h,
              heightFrac: Math.abs(head.y - feet.y) / 2,
              ndcX: feet.x,
              ndcY: feet.y,
              camDistM: camera.position.distanceTo(v.set(bv.x[i], gy, bv.z[i])),
            });
          }
        }
        return out;
      },
      // K1 (m11-render3d-hero-gameentry-bind): der Held IST verkabelt — der
      // Hook liest das aktive HeroBillboard (Projektion wie figures(); ohne
      // geladenen Held ehrlich rendered: false). Bildhöhe-Band 8-10 % ist der
      // Probe-Punkt (K3, Grafik-Todo 0.2).
      hero: () => {
        const hb = heroLayer.active;
        if (!hb) return { rendered: false, id: null, heightM: null, heightFrac: null, visible: false };
        const y = hb.mesh.position.y;
        const feet = kameraProject(hb.mesh.position.x, y, hb.mesh.position.z);
        const head = kameraProject(hb.mesh.position.x, y + hb.heightM, hb.mesh.position.z);
        return {
          rendered: true,
          id: hb.id,
          heightM: hb.heightM,
          heightFrac: Math.abs(head.y - feet.y) / 2,
          // K2 (m11-render3d-sight-hidehero): Sichtbar-Zustand — mit der
          // Hide-Option meldet der Hook rendered:true (Billboard existiert),
          // aber visible:false (im closeup-Frame nicht gezeichnet).
          visible: hb.mesh.visible,
        };
      },
      // K1: Probe-API — aktiven Held wechseln (kael/mira) + Lade-Beleg.
      heroId: () => heroLayer.id,
      setHero: (id: string) => {
        const ok = heroLayer.setHero(id as HeroId);
        return ok ? heroLayer.id : null;
      },
      heroReady: heroLayer.ready,
    },
    // K2/K3-Beleg: HUD-Overlay-Zustand für Probe/Verify (Ops ganzzahlig,
    // Raster-Zähler = Glyph-Rebuilds; stehendes HUD -> konstant). lastState/
    // banner (K1/K2, Lane m11-render3d-main-bossmirror-live): letzter HUD-
    // Zustand + Boss-Banner-ViewModel — Beleg Live-Felder ≠ Demo-Felder.
    hud: {
      opsCount: () => hudOpsCount,
      ops: () => hudOverlay.ops(),
      rasters: () => hudOverlay.cache().rasterCount(),
      lastState: () => lastHudState,
      banner: () => lastHudBanner,
      // K3 (m11-render3d-main-levelup-anschluss): Panel-ViewModel für die
      // SSOT-Probe (gerenderte Karten/Hints vs. build-SSOT).
      levelup: () => hudOverlay.levelup(),
    },
    // K3 (post.render-tSec): Sim-Sekunden zum post.render-Aufruf des letzten
    // Frames + Post-Pass-Dauer (ms, avg/max) — Messwerte, kein Verhalten-Change.
    post: {
      tSec: () => postTSec,
      renderMs: () => ({ avg: postRenderMsAvg, max: postRenderMsMax }),
    },
    // Biom-Tint (K2, m11-world-biome): Position + Zonen-Gewichte für Probe/Verify.
    probePos: () => ({
      x: sim.playerX,
      z: sim.playerZ,
      biome: Array.from(biomeWeights(sim.playerX, sim.playerZ, WORLD_SEED)),
    }),
    // K1/K4: Effekt-Ebene für Probe/Verify — Ring ist DIE echte Quelle des
    // Rendepfads (FxLayer drainiert ihn je Frame), Zustand liest die Slots.
    fx: {
      ring: fxRing,
      metrics: fx.metrics,
      jsMs: () => ({ avg: fxJsMsAvg, max: fxJsMsMax }),
      state: () => ({
        liveQuads: fx.metrics.liveQuads,
        liveRings: fx.metrics.liveRings,
        consumed: fx.metrics.consumed,
        quadKinds: Array.from(new Set(fx.quads.filter((s) => s.active).map((s) => s.kind))),
        ringKinds: Array.from(new Set(fx.rings.filter((s) => s.active).map((s) => s.kind))),
      }),
      dispose: disposeFx,
    },
    // K2 (Lane m11-render3d-weapon-vfx-live): Beleg-Hook des Live-Waffen-VFX —
    // spawns zählt die echten spawnWeaponFx-Aufrufe des Frame-Pfads, projectiles
    // den beobachteten Projektilsatz, enabled den ?fx=0-Schalter. resetCounters
    // nullt NUR die Zähler (Baseline der Delta-Erkennung bleibt stehen).
    weaponVfx: {
      enabled: () => fxWeaponEnabled,
      spawns: () => weaponVfxSpawns,
      /** K3: zusaetzliche Kette/Kopf-Billboards (flail) — Schuss-Sprite bleibt 1 je Schuss. */
      chainSpawns: () => weaponVfxChainSpawns,
      /** K1: Renderer-Spawns je Waffe (Beleg K2, exakt statt Frame-Sampler). */
      spawnsByWeapon: () => ({ ...weaponVfxSpawnsByWeapon }),
      /**
       * K3-Beleg (Fortsetzung): Boden-Decal-Telemetrie von `fx.ground` /
       * `fx.groundLight` (flail/frost laufen NICHT über den Billboard-Zweig).
       * Nur Mess-Hook — `metrics` ist das Live-Objekt der GroundFxLayer.
       */
      groundMetrics: () => ({
        decal: { ...fx.ground.metrics },
        light: { ...fx.groundLight.metrics },
      }),
      /**
       * A/B am SELBEN Frame (K3): schaltet beide Boden-Ebenen sichtbar/unsichtbar.
       * Default sichtbar — kein Spielverhalten, nur Mess-Hook.
       */
      setGroundVisible: (v: boolean) => {
        fx.ground.group.visible = v;
        fx.groundLight.group.visible = v;
        return fx.ground.group.visible;
      },
      skipped: () => weaponVfxSkipped,
      evoSpawns: () => liveEvoSpawns,
      evoIds: () => [...LIVE_EVO_SIGNATURE_IDS],
      projectiles: () => projectilePool?.length ?? 0,
      atlas: () => fx.spriteAtlas,
      /** Aktive Quads (Probe: Position/Größe/Sprite — Beleg statt Vermutung). */
      quads: () => fx.quads
        .map((q, i) => (q.active ? {
          i, kind: q.kind, x: +q.x.toFixed(2), z: +q.z.toFixed(2),
          size: +q.size.toFixed(2), age: +q.age.toFixed(3), ttl: q.ttl,
          spriteTile: q.spriteTile, spriteFrames: q.spriteFrames,
        } : null))
        .filter((q): q is NonNullable<typeof q> => q !== null),
      resetCounters: () => {
        weaponVfxSpawns = 0;
        weaponVfxChainSpawns = 0;
        weaponVfxSkipped = 0;
        liveEvoSpawns = 0;
        for (const id of Object.keys(weaponVfxSpawnsByWeapon)) delete weaponVfxSpawnsByWeapon[id];
      },
    },
  };
}

// K3/K5: ?sim=bind bindet die ECHTE Sim-Kette (SimBindSource, fester Seed
// 90210) statt des Mock-Fallbacks — Startpunkt des M11-port.
//
// K1 (Lane m11-render3d-main-bossmirror-live): Browser-Boot nur im Browser —
// in node (Tests, K4) bleibt das Modul side-effect-frei, damit die puren
// Verkabelungs-Helfer (liveBossBannerFields) direkt importierbar sind. Im
// Browser ist das Verhalten bitgleich zum bisherigen Auto-Boot.
if (typeof window !== "undefined") {
  // K1 (m11-render3d-mocksim-entry-fallback): Boot verweigert den Start ohne
  // ausdrückliche Quelle — ?sim=bind (echte Sim-Kette, Seed 90210) oder
  // ?mock=1 (Debug-Mock, erzeugt im Quellen-Gate von createRenderer).
  // Kein stiller Auto-Boot auf dem Mock mehr.
  const q = new URLSearchParams(location.search);
  // Lane m11-render3d-main-moorkoenig-bind (K2, Folgebedarf Punkt 1 der Lane
  // m11-render3d-moorkoenig-procanim-bind): ?propProbe=moor-queen bootet NUR den
  // Moorkönig-Prop/ProcAnim-Probelauf (bootMoorQueenPropProbe, bosses.ts — gleiche
  // Szene/Licht-Welt wie bootBellGolemPropProbe) statt des Spiel-Renders. NUR
  // Render-/Probe-Pfad: ohne Param (oder mit anderem Wert) bitgleich, kein
  // Spielverhalten geändert.
  // Lane m11-render3d-boot-bellgolem-probe (K2, Mini-Karte aus dem K4-Folgebedarf
  // der Moorkönig-Lane): ?propProbe=bell-golem bootet NUR den bell_golem-Prop/
  // ProcAnim-Probelauf (bootBellGolemPropProbe, bosses.ts — gleiche Szene/Licht-
  // Welt). Gleiche Vertraglichkeit: ohne Param bitgleich, kein Spielverhalten
  // geändert.
  const propProbe = q.get("propProbe") === "moor-queen";
  const propProbeBellGolem = q.get("propProbe") === "bell-golem";
  const simBind = q.get("sim") === "bind";
  const mockDebug = q.get("mock") === "1";
  // K2 (m11-render3d-hitstop-lokal): Default AN; ?hitstop=0 schaltet den
  // Trigger-Hook samt Stop-Uhr restlos ab (A/B und Tests).
  const hitStopEnabled = q.get("hitstop") !== "0";
  // Vor dem Quellen-Bau setzen (createSimBindSource() bleibt unveraendert).
  setHitStopDefault(hitStopEnabled);
  if (propProbe) {
    bootMoorQueenPropProbe();
  } else if (propProbeBellGolem) {
    bootBellGolemPropProbe();
  } else if (!simBind && !mockDebug) {
    throw new Error(
      "[lf3d] Keine Quelle beim Boot: ?sim=bind (echte Sim-Kette) oder ?mock=1 (Debug-Mock) erforderlich.",
    );
  } else {
    // Lane m11-render3d-entry-spielerkampf K2c (Dom 2026-12-01): Der Entry
    // startet mit dem SPIELER-BUILD (Startwaffe des sichtbaren Helden auf L1,
    // v1-HP-Skalierung) — der Guard-Bot der Bind-Quelle (6 Evo-Waffen L8)
    // one-shottete Tier-0 und ließ kaum Gegner ins Bild (K1-Probe).
    // Ausdrückliche Bot-Anforderung bleibt bitgleich: ?combat=bot. Aus: ?combat=0.
    if (simBind && q.get("combat") !== "0") enableBindCombat(q.get("combat") === "bot" ? "bot" : "player");
    createRenderer(simBind ? { simSource: createSimBindSource() } : {});
  }
}
