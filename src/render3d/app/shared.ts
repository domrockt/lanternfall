/** Reine Helfer (Kamera-Sicht, Preload, Truhen-Bindung, Waffen-VFX-Plan, Eingabe). */
/** Reine Helfer (Kamera-Sicht, Preload, Truhen-Bindung, Waffen-VFX-Plan, Eingabe). */
import * as THREE from "three";
import { BOSSES } from "../../data/bosses";
import { biomeWeights } from "../../worldgen/biome";
import { WORLD_SEED } from "../terrain";
import { propModelCandidates } from "../propTable";
import { propModelEntry } from "../propTable";
import { propModelYaw } from "../propTable";
import { PONDS } from "../landmarks";
import { PROP_GLB_BINDINGS, PROP_GLB_EXTRAS, PROP_BASE_URL } from "../propsGltf";
import { WEAPON_VFX_IDS, weaponVfxPlan } from "../weaponsVfx";
import type { WeaponVfxPlan, WeaponVfxQuadSpec } from "../weaponsVfx";
import type { BossBannerFields, BossBannerViewModel, HudStateSource, LevelupPanelFields } from "../hud";
import type { PropsStatus } from "../propsGltf";
import type { SimSource } from "../mockSim";
import { TYPE_CLASS_IDS } from "../billboards";
import { cellAt, findWalkableAnchor, heightNearest, setGroundReliefEnabled } from "../worldfield";
import { wispRuinAnchors } from "../details";
import { BOSS_SPAWN_ANCHOR_FRONT_M, BOSS_SPAWN_ANCHOR_SIDE_M, WORLD_HEIGHT_M } from "../bosses";
import { createSimBindSource, enableBindCombat, setHitStopDefault, SimBindSource, SIM_BIND_SEED, type BindBotMode } from "../simSource";
import type { BindChestOpenEvent, BindChestSpawnEvent, BindCombatMode } from "../simSource";
import { SIM_EVENT, type SimEvent, type SimEventHandler } from "../../sim/events";
import { pxToM } from "../../sim/units";
import { generateOffers, type Offer } from "../../logic/levelup";
import { SeededRng } from "../../logic/rng";
import { evolutionReadyList } from "../../logic/evolution";
import type { EvoReadyItem } from "../../ui/hud-core";
import type { CharacterId } from "../../data/types";
import type { OrtDef } from "../orte/types";
import type { GameFlow } from "../../game/flow3d";
import { createGameFlow } from "../../game/flow3d";
import { applyGameCamera, effectiveFovDeg } from "../gameCamera";
import { GAME_CAM_SPEC, type GameCamSpec } from "../cameraSpec";
import { createHudOverlay, demoHudCoreState, hudViewModelWithBoss, LevelupPanelFeed, levelupCardIndexAtClient, levelupOfferSeed, setLevelupPanelSource } from "../hud";
import { BOSS_IDS, BossBillboardLayer, bootBellGolemPropProbe, bootMoorQueenPropProbe, loadBossTextures } from "../bosses";
import { createCameraRig } from "../cameraRig";
import { createSimBindSource as _cbs } from "../simSource";

export const FOV = 25; // Leitfaden §5.3: 22–28°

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
export type CamName = "game" | "closeup" | "overview" | "shore" | "ground";
interface CamSpec {
  /** Welt-feste Kamera (eye/target) ODER Spieler-relativ (dist/tilt/fov/lift). */
  eye?: [number, number, number];
  target?: [number, number, number];
  dist?: number;
  tiltDeg?: number;
  fov: number;
  lift?: number;
  shiftNdc?: number;
}
/** v3 Spielkamera (neuer Stil, STIL.md): EINE Quelle in cameraSpec.ts.
 *  Seit 24.12.2026 (Vorgabe): 50° Draufsicht aus 17 m, fov 45, lift 0,6;
 *  Himmel/Horizont sind im Spiel nicht im Bild, Sichtfeld ≈ 25 m breit (16:9),
 *  Held ≈ 6,9 %, 1,1-m-Gegner ≈ 5,4 %, Bosse ≈ 12,3-14,7 % der Bildhoehe. */
export { GAME_CAM_SPEC };
/** Kamera-Setups (Lane m11-render3d-kamera-zielbild K3: exportiert für den
 * gepinnten Band-Test — dist/fov/tilt sind Abnahme-relevant, Vorgabe 09:45Z). */
export const CAM_SETUP: Record<CamName, CamSpec> = {
  game: GAME_CAM_SPEC,
  closeup: { dist: 7.5, tiltDeg: 36, fov: 25, lift: 0.8 },
  // K1 (Lane m11-render3d-main-overview-framing, Karte #22541): das Feld ist
  // mit dem Kulisse-Merge (956ba54b) 96 → 128 m gewachsen; die alte Framing
  // (dist 148,6, fov 26) fasst nur ~69 m Feldtiefe (Vorher-Probe hardMin
  // −4,13 NDC, Void 1,48 %). Der Kulisse-Lane-Patch (eye [117.8,138.6,123.2],
  // fov 42) schneidet die Nah-Feldecke weiterhin ab (Auge fast senkrecht über
  // (128,128) — Pitch ~89,5° passt nie in 42°, Probe hardMin −0,79). Sweep
  // (scripts/m11-render3d-overview-framing-probe.mjs, Tabelle in
  // (interner Beleg)):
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
// Probe. Befund (K1, (interner Beleg)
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
  /** M2-Szenenablauf: "title" startet im Titel, "run" direkt im Run. */
  flowMode?: "title" | "run";
  initialCharacter?: CharacterId;
  seed?: number;
  /** Fester Ort (Standard Friedhof); null = alte prozedurale Welt. */
  ort?: OrtDef | null;
}

// ---------------------------------------------------------------------------
// K1 (Lane m11-render3d-ladezeit-v2): Lade-Pfad — GLB-Parallel-Vorwärmen.
// Befund Vorher-Messung (Host-iGPU, (interner Beleg)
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
  preferV3 = false,
  lod: "near" | "mittel" | "fern" = "near",
): string[] {
  const recipes = new Set<string>();
  for (const key of Object.keys(bindings).sort()) recipes.add(bindings[key].recipe);
  for (const extra of extras) recipes.add(extra.name);
  const urls = [...recipes].map((recipe) => {
    if (baseUrl === PROP_BASE_URL) {
      const c = propModelCandidates(recipe, preferV3, lod);
      if (c.length > 0) return c[0];
    }
    return `${baseUrl}/${recipe}.glb`;
  });
  return [...new Set(urls)].sort();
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

/**
 * Schwebender Stick: Zeiger-Delta relativ zum Aufsetzpunkt (nicht zur
 * Bildmitte). dx/dy sind Client-Pixel seit pointerdown; die Skala ist
 * dieselbe wie bei pointerAxesFromClient (kurze Bildseite * radiusFraction).
 */
export function pointerAxesFromDrag(
  dx: number,
  dy: number,
  width: number,
  height: number,
  radiusFraction = POINTER_AXIS_RADIUS_FRACTION,
): { x: number; z: number } {
  if (!(width > 0) || !(height > 0)) return { x: 0, z: 0 };
  const r = Math.max(1, Math.min(width, height) * radiusFraction);
  const clamp1 = (v: number): number => (v < -1 ? -1 : v > 1 ? 1 : v);
  const x = clamp1(-dx / r);
  const z = clamp1(-dy / r);
  return { x: x === 0 ? 0 : x, z: z === 0 ? 0 : z };
}

/** Schwebender Stick aus Aufsetz- und aktuellem Client-Punkt (Delta in
 *  Client-Pixeln -> Content-Pixel ueber das Canvas-Rechteck). */
export function pointerAxesFromTouchDrag(
  startX: number,
  startY: number,
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
  radiusFraction = POINTER_AXIS_RADIUS_FRACTION,
): { x: number; z: number } {
  if (!(rect.width > 0) || !(rect.height > 0) || !(width > 0) || !(height > 0)) return { x: 0, z: 0 };
  const dx = (clientX - startX) * (width / rect.width);
  const dy = (clientY - startY) * (height / rect.height);
  return pointerAxesFromDrag(dx, dy, width, height, radiusFraction);
}



