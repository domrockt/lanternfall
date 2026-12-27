/**
 * Truhe-Bühne für den HD-2D-Renderer (Lane m11-render3d-chest-stage, K2–K4).
 *
 * Isoliert wie bosses.ts: diese Datei ändert NICHTS an main.ts/billboards.ts/
 * sprites.ts/props.ts/fx.ts — sie KONSUMIERT nur bestehende Export-API:
 * - Rezept `assets/recipes/pickups/chest.json` (m11-pickups-recipes, States
 *   closed/open mit Deckel-Rotation rotDeg/pivotM) → Bake in eine DataTexture
 *   (2 Zellen à CELL px, gleiche Bake-Konvention wie sprites.ts: Ortho-Front,
 *   Toon 3 Stufen, emissive Parts ungeschwächt).
 * - Öffnungs-Zustandsmaschine BITGLEICH zur Sim-Referenz, weil die Sim-SSOT
 *   direkt konsumiert wird: `stepChestOpenings` (src/sim/systems-chest.ts)
 *   je Tick; Übergänge lid|burst|finish treiben Textur, Glow und Despawn
 *   (TTL = CHEST_OPENING_TTL_MS, LID/BURST aus der 2D-Öffnungs-Sequenz,
 *   src/logic/chest-reveal.ts — nur Konsum der Konstanten).
 * - Glow-Phase je Instanz über `chestGlowPhase` (SSOT); die Helligkeits-
 *   Rampe liest `FX_CHEST_RAMP` (fx.ts, Export) — derselbe Hebel, den die
 *   FxLayer für den CHEST-Glow-Puls nutzt. Der Ring-Puls selbst kommt aus
 *   der FxLayer: bei Deckel-Moment pusht die Bühne (optional) ein
 *   CHEST-Ereignis (`SimEventRing.pushChest`) → FxLayer rendert den
 *   FX_CHEST_RAMP-Glow. Kein Edit an fx.ts.
 * - Kontakt-Ellipse über `makeShadowTexture` (sprites.ts-Export), Boden-
 *   Höhe über `heightNearest` (worldfield.ts-Export).
 *
 * Spawn-Zelle/-Takt liefert der HOST (Probe/Test: feste Ticks; später der
 * Run-Adapter) — K1-Befund: SimView/SimBindSource exponieren die Truhe
 * nicht (docs/lanes/m11-render3d-chest-stage.md).
 *
 * Rein logischer Kern (`ChestStageLogic`) ist three-frei und node-testbar
 * (tests/render3d-chest-stage.test.ts, tick-genau bitgleich).
 */
import * as THREE from "three";
// @ts-expect-error Vite-?raw-Import ohne resolveJsonModule (Rezept außerhalb src)
import chestRaw from "../../assets/recipes/pickups/chest.json?raw";
import { C, PAL } from "../palette";
import { heightNearest } from "./worldfield";
import { makeShadowTexture } from "./sprites";
import {
  CHEST_OPENING_TTL_MS,
  CHEST_OPEN_BURST_MS,
  CHEST_OPEN_LID_MS,
  chestGlowPhase,
  stepChestOpenings,
  type ChestOpeningSim,
  type ChestOpenEvent,
  type ChestOpenEventName,
} from "../sim/systems-chest";
import { FX_CHEST_RAMP } from "./fx";
import { mToPx } from "../sim/units";
import type { SimEventRing } from "../sim/events";

/** Zell-Pixel der Bake (Konvention Billboard-Atlas, sprites.ts CELL). */
export const CHEST_CELL_PX = 128;
/** Instanz-Kapazität der Bühne (Truhen überlappen nur kurz — TTL 1600 ms). */
export const CHEST_STAGE_CAPACITY = 4;

/** Rezept-Typen (chest.json — States closed/open, Deckel mit rotDeg/pivotM). */
export interface ChestPartJson {
  shape: string;
  sizeM: [number, number, number];
  offsetM: [number, number, number];
  colorRole: string;
  rotDeg?: [number, number, number];
  pivotM?: [number, number, number];
}
export interface ChestStateJson {
  heightM: number;
  parts: ChestPartJson[];
}
export interface ChestRecipe {
  id: string;
  states: { closed: ChestStateJson; open: ChestStateJson };
}

/** Rezept-JSON (Werte, keine Logik). */
export function chestRecipe(): ChestRecipe {
  return JSON.parse(chestRaw) as ChestRecipe;
}

/** Palettenrolle ("flameBright (Deckel-Krone …)") → Hexwert (Muster sprites.ts). */
export function chestRoleColorHex(colorRole: string): number {
  const name = colorRole.split(/[\s(]/)[0];
  const idx = (C as Record<string, number | undefined>)[name];
  return PAL[idx ?? 0] ?? PAL[0];
}

/** Emissive Parts (Rezept-Vertrag: „…, emissive“) leuchten ungeschwächt. */
export function chestPartEmissive(colorRole: string): boolean {
  return colorRole.includes("emissive");
}

/** Framing-Höhe der Bake (Muster sprites.ts bakeClassCells: *1.08 + 0.1). */
export function chestBakeWorldHeight(recipe: ChestRecipe): number {
  const h = Math.max(recipe.states.closed.heightM, recipe.states.open.heightM);
  return h * 1.08 + 0.1;
}

// ---------------------------------------------------------------------------
// Rein logischer Kern (three-frei, node-testbar)
// ---------------------------------------------------------------------------

/** Sichtzustand eines Instanz-Slots (vom Renderer gelesen). */
export interface ChestSlotState {
  slot: number;
  /** Welt-Position in Metern. */
  x: number;
  z: number;
  /** true = Zelle closed, false = Zelle open. */
  closed: boolean;
  /** false = geparkt (keine Leichen-Instanz: Skala 0, nicht gerendert). */
  active: boolean;
  /** Öffnungs-Alter (SSOT `ageMs`) oder -1 ohne Öffnung. */
  ageMs: number;
  /** chestGlowPhase(ageMs) (0 ohne Öffnung). */
  glowPhase: number;
  /** true, wenn eine SSOT-Öffnung läuft. */
  opening: boolean;
}

/** Übergang eines Schritts mit Slot-Bezug (vom Renderer ausgeführt). */
export interface ChestStageEvent {
  slot: number;
  event: ChestOpenEventName;
  /** SSOT-Alter zum Ereignis-Zeitpunkt (Finish: Stand vor dem Despawn). */
  ageMs: number;
}

export interface ChestStageMetrics {
  spawned: number;
  opened: number;
  despawned: number;
}

interface ChestSlot extends ChestSlotState {
  /** SSOT-Öffnung oder null (geschlossen, noch nicht geöffnet). */
  ssot: ChestOpeningSim | null;
}

/**
 * Zustandsmaschine der Bühne: Spawn → Öffnung (SSOT `stepChestOpenings`) →
 * Despawn. Allokationsfrei im Hot-Path (vorallokierte Snapshot-Arrays,
 * Muster m11-sim-boss-chest-bind K3/D). Bitgleich zur Sim-Referenz, weil
 * Alter/Deckel/Burst/TTL AUSSCHLIESSLICH über die Sim-SSOT laufen.
 */
export class ChestStageLogic {
  readonly capacity: number;
  readonly metrics: ChestStageMetrics = { spawned: 0, opened: 0, despawned: 0 };

  private readonly slots: (ChestSlot | null)[];
  /** SSOT-Öffnungen (an stepChestOpenings durchgereicht). */
  private readonly openings: ChestOpeningSim[] = [];
  /** Slot-Bezug je Öffnung, Stand VOR dem Schritt (Snapshot, wiederverwendet). */
  private readonly openingSlots: (ChestSlot | null)[];
  /** SSOT-Übergangs-Ausgabe (vorallokiert, an stepChestOpenings). */
  private readonly simEvents: ChestOpenEvent[] = [];
  /** Übergänge des letzten Schritts mit Slot-Bezug (vorallokiert). */
  private readonly stageEvents: ChestStageEvent[] = [];

  constructor(capacity = CHEST_STAGE_CAPACITY) {
    this.capacity = capacity;
    this.slots = new Array<ChestSlot | null>(capacity).fill(null);
    this.openingSlots = new Array<ChestSlot | null>(capacity).fill(null);
    for (let i = 0; i < capacity; i++) {
      this.simEvents.push({ index: -1, event: "lid" });
      this.stageEvents.push({ slot: -1, event: "lid", ageMs: 0 });
    }
  }

  /** Belegt Slot i mit einer geschlossenen Truhe. Rückgabe: Slot oder -1 (voll). */
  spawn(x: number, z: number): number {
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (s && s.active) continue;
      this.slots[i] = { slot: i, x, z, closed: true, active: true, ageMs: -1, glowPhase: 0, opening: false, ssot: null };
      this.metrics.spawned++;
      return i;
    }
    return -1;
  }

  /** Öffnet die älteste aktive geschlossene Truhe. Rückgabe: Slot oder -1. */
  open(): number {
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s || !s.active || !s.closed || s.ssot) continue;
      return this.openSlot(s);
    }
    return -1;
  }

  /**
   * Öffnet den geschlossenen Slot AN der Ereignis-Position (Live-Anbindung,
   * Lane m11-render3d-cheststage-live-wiring K2): die Bind-Quelle stempelt die
   * Chest-Director-Position ins Öffnungs-Ereignis (chestOpenEvents.x/y, px) —
   * die Öffnungs-Reihenfolge im Spiel folgt der Spielernähe, nicht der Spawn-
   * Reihenfolge, deshalb Position statt „älteste“ (open()). Bit-exakter Match:
   * Spawn und Öffnung lesen denselben chestDirector-Wert, pxToM ist bit-exakt
   * (units.ts). Fallback (Position nicht gefunden, z. B. Slot voll/TTL):
   * älteste geschlossene Truhe — never lose an Öffnung. Rückgabe: Slot oder -1.
   */
  openAt(x: number, z: number): number {
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s || !s.active || !s.closed || s.ssot) continue;
      if (s.x === x && s.z === z) return this.openSlot(s);
    }
    return this.open();
  }

  /** true, wenn ein aktiver geschlossener Slot an der Position liegt. */
  hasClosedAt(x: number, z: number): boolean {
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (s && s.active && s.closed && !s.ssot && s.x === x && s.z === z) return true;
    }
    return false;
  }

  /**
   * Öffnung NACHZIEHEN, wenn der Spawn der Bühne fehlt (ensure — Live-Anbindung
   * K3): im regulären Spiel kam der Spawn vorher über chestSpawnEvents (Boss-
   * Tod, stepCombat 3b) und dieser Pfad ist bitgleich zu openAt. Die Debug-
   * Kette (debugSpawnChestNearPlayer/debugOpenChest) schreibt dagegen NUR das
   * Öffnungs-Ereignis (chestSpawnEvents bleibt leer) — hier hebt ensure die
   * Bühne an derselben Position (spawn + openSlot in einem Schritt), sonst
   * bliebe die Debug-Truhe unsichtbar. Rückgabe: Slot oder -1 (voll).
   */
  ensureOpenAt(x: number, z: number): number {
    if (!this.hasClosedAt(x, z)) this.spawn(x, z);
    return this.openAt(x, z);
  }

  /** Startet die SSOT-Öffnung an einem konkreten Slot (gemeinsamer Kern). */
  private openSlot(s: ChestSlot): number {
    s.ssot = { ageMs: 0, lidDone: false, burstDone: false };
    s.opening = true;
    this.openings.push(s.ssot);
    this.metrics.opened++;
    return s.slot;
  }

  /**
   * EIN fester Schritt (dtMs = Tick-Festwert): SSOT-Schritt + Übergänge.
   * Rückgabe: Zahl der Übergänge (in events() — wiederverwendet, gültig bis
   * zum nächsten step()-Aufruf; vom Renderer auszuführen: Textur/Ring/Despawn).
   */
  step(dtMs: number): number {
    // Snapshot: Öffnungsliste VOR dem Schritt ↔ Slot-Bezug (Index = Stand vor
    // dem Schritt, wie stepChestOpenings ihn schreibt).
    const openings = this.openings;
    for (let i = 0; i < openings.length; i++) {
      let owner: ChestSlot | null = null;
      for (let s = 0; s < this.capacity; s++) {
        const slot = this.slots[s];
        if (slot && slot.ssot === openings[i]) {
          owner = slot;
          break;
        }
      }
      this.openingSlots[i] = owner;
    }
    const n = stepChestOpenings(openings, dtMs, this.simEvents);
    // Übergänge anwenden (Reihenfolge der SSOT) + Slot-Bezug mitschreiben.
    for (let e = 0; e < n; e++) {
      const sim = this.simEvents[e];
      const slot = this.openingSlots[sim.index];
      this.stageEvents[e].slot = slot ? slot.slot : -1;
      this.stageEvents[e].event = sim.event;
      this.stageEvents[e].ageMs = slot ? slot.ssot!.ageMs : -1;
      if (!slot) continue;
      if (sim.event === "lid") slot.closed = false;
      if (sim.event === "finish") {
        slot.active = false; // Despawn: geparkt, keine Leichen-Instanz
        slot.ssot = null;
        slot.opening = false;
        slot.ageMs = -1;
        slot.glowPhase = 0;
        this.metrics.despawned++;
      }
    }
    // Sichtzustand der aktiven Öffnungen nachziehen (Alter/Glow).
    for (let s = 0; s < this.capacity; s++) {
      const slot = this.slots[s];
      if (!slot || !slot.ssot) continue;
      slot.ageMs = slot.ssot.ageMs;
      slot.glowPhase = chestGlowPhase(slot.ssot.ageMs);
    }
    return n;
  }

  /** Übergänge des letzten step() (Slot-Bezug, wiederverwendetes Array). */
  events(): readonly ChestStageEvent[] {
    return this.stageEvents;
  }

  /** Sichtzustand Slot i (Kopie-frei: Objekt selbst oder null). */
  slotState(i: number): Readonly<ChestSlotState> | null {
    return this.slots[i];
  }

  /** STRUKTUR L6: alle Truhen-Slots fuer einen Neustart leeren. */
  resetRun(): void {
    for (let i = 0; i < this.capacity; i++) this.slots[i] = null;
    this.openings.length = 0;
    this.openingSlots.fill(null);
    this.metrics.spawned = 0;
    this.metrics.opened = 0;
    this.metrics.despawned = 0;
  }

  /** Zahl aktiver (nicht geparkter) Instanzen. */
  liveCount(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (s && s.active) n++;
    }
    return n;
  }
}

/** Glow-Boost einer Instanz aus der Phase (FX_CHEST_RAMP-Hebel, wie fx.ts). */
export function chestGlowBoost(glowPhase: number, timeSec: number, seed: number): number {
  const ramp = FX_CHEST_RAMP.floor + FX_CHEST_RAMP.span * glowPhase;
  const pulse = 1 - FX_CHEST_RAMP.pulseDepth + FX_CHEST_RAMP.pulseDepth * Math.sin(timeSec * FX_CHEST_RAMP.pulseFreq + seed);
  return ramp * pulse;
}

// ── Öffnungs-Moment (Lane m11-render3d-chest-open-moment, K2/K3) ────────────

/**
 * Hebel des Öffnungs-Moments (Near-White-Band: alle Werte ≤ 1, keine
 * Vollweiß-Clips). Rein aus der Sim-SSOT (`ageMs`) bestimmt — kein
 * Wallclock, damit derselbe Tick dasselbe Bild liefert.
 */
export const CHEST_OPEN_ACCENT = {
  /** Scale-Pop-Amplitude (Anteil der Bake-Welthöhe, kurz um den Deckel). */
  popScale: 0.09,
  /** Glanz-Blitz am Deckel-Moment (0..1, Near-White-Deckel). */
  shinePeak: 0.55,
  /** Dauer des Glanz-Blitzes (ms) ab Deckel-Moment. */
  shineMs: 180,
} as const;

/**
 * Glow/Emissive-Kurve über die Öffnungsdauer (K2): Anstieg mit der
 * SSOT-Glow-Phase bis zum Burst-Peak (1 beim Loot-Moment), dann quadratisches
 * Ausklingen bis zum Despawn bei CHEST_OPENING_TTL_MS — kein harter Schnitt
 * am Ende mehr (K1-Befund), keine flache Rampe nach dem Deckel.
 */
export function chestOpenRamp(ageMs: number): number {
  if (ageMs < 0 || ageMs >= CHEST_OPENING_TTL_MS) return 0;
  const rise = chestGlowPhase(ageMs); // SSOT-Hebel: 0..1 bis LID
  if (ageMs <= CHEST_OPEN_BURST_MS) return rise;
  const decay = (ageMs - CHEST_OPEN_BURST_MS) / (CHEST_OPENING_TTL_MS - CHEST_OPEN_BURST_MS);
  return rise * (1 - decay) * (1 - decay);
}

/** Scale-Pop (K3): Sinus-Bump, Peak GENAU beim Deckel-Moment (LID), zurück
 *  auf 0 bei 2·LID — kurz, deterministisch, außerhalb der Öffnung 0. */
export function chestOpenPop(ageMs: number): number {
  if (ageMs < 0 || ageMs >= CHEST_OPEN_LID_MS * 2) return 0;
  return Math.sin((Math.PI * ageMs) / (CHEST_OPEN_LID_MS * 2));
}

/** Glanz-Blitz (K3): kurzer Weiß-Glanz ab dem Deckel-Moment, Dauer
 *  CHEST_OPEN_ACCENT.shineMs, Amplitude ≤ shinePeak (Near-White-Deckel). */
export function chestOpenShine(ageMs: number): number {
  const t = ageMs - CHEST_OPEN_LID_MS;
  if (t < 0 || t >= CHEST_OPEN_ACCENT.shineMs) return 0;
  return (Math.sin((Math.PI * t) / CHEST_OPEN_ACCENT.shineMs) * CHEST_OPEN_ACCENT.shinePeak);
}

/** Glow-Treiber einer Öffnung (K2+K3 kombiniert): Ramp-Kurve über die Dauer
 *  × FX_CHEST_RAMP-Puls, plus Glanz-Blitz am Deckel-Moment — geklemmt auf
 *  ≤ 1.0 (Near-White-Band). Deterministisch: nur ageMs + fester Sim-Tick. */
export function chestOpenGlow(ageMs: number, glowPhase: number, timeSec: number, seed: number): number {
  const curve = chestOpenRamp(ageMs);
  if (curve <= 0) return 0;
  return Math.min(1, chestGlowBoost(glowPhase, timeSec, seed) * curve + chestOpenShine(ageMs));
}

// ---------------------------------------------------------------------------
// THREE-Teil: Bake + Bühne (InstancedMesh, Muster BillboardLayer)
// ---------------------------------------------------------------------------

/** 3-Stufen-Toon-Gradient (Kopie der Konvention sprites.ts toonGradientMap). */
function chestToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([115, 115, 115, 255, 179, 179, 179, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const DEG = Math.PI / 180;

// ── Bake-Detail-Pass (Karte K2/K3, Lane m11-render3d-chest-kern-geometrie) ──
//
// AD-Befund am Kern (Spielgeschehen, 3/5): der Kern war ein flaches
// `BoxGeometry`-Rechteck 32×29 px #FFFFFF (MeshBasicMaterial = 100 % Deckung),
// die Deckel-Oberkante hatte keinen Rim, die Lichtrichtung las sich invertiert
// (Oberkante dunkelste Flaeche), Plankenfugen/Eisenbaender waren nicht lesbar.
//
// Hebel: ein deterministischer Detail-Pass auf der GEBAKENEN Zelle
// (128 px = 164 px/m ≈ 6 mm/px — 1-px-Fugen/Rims sind genau die Zielgroesse
// aus dem AD-Befund; auf Mesh-Ebene waeren sie < 1 px und wuerden wegfallen).
// Kein Sampling-Zufall, keine Zeitabhaengigkeit, nur Pixelregeln + Palette.
//
// Silhouette des Kerns: 3 Stufen (unten breit → oben schmal) mit Falloff
// amber → lantern → lanternWhite; nur die schmale Spitze bleibt > 250 Luma
// (Ziel: Anteil > 250 im Kern-ROI ≤ 2 %, AD-Vorgabe).
export const CHEST_DETAIL = {
  /** Deckel-Rim: 1-2 Zeilen an der Oberkante (hellster Wert der Truhe). */
  rimRows: 2,
  /** Plankenfugen als Anteil der Truhenhoehe (2 Fugen, Rezept-Konvention). */
  seamAt: [0.70, 0.84],
  /** Kern-Stufen: u = 0 unten … 1 oben (Anteil der Kern-BBox). */
  coreMidFrom: 0.55,
  coreTopFrom: 0.86,
  coreMidWidth: 0.5,
  coreTopWidth: 0.14,
  /** Deckelflaeche (geoeffnet) Richtung Lichtseite mischen: der Bake zeigt die
   *  Schattenseite (AD-Befund c: Deckel 76 Luma < Koerperfront 96). Mischung
   *  nach `flameBright` statt Multiplikation, damit R nicht clippt (sonst
   *  liest die Flaeche als gluehende Platte statt als beleuchtetes Holz). */
  lidLitMix: 0.6,
} as const;

/** Palettenfarben des Detail-Passes (Rollen wie im Rezept). */
const DETAIL_COLORS = {
  rim: PAL[C.lantern],
  seam: PAL[C.emberShadow],
  band: PAL[C.mist],
  coreLow: PAL[C.amber],
  coreMid: PAL[C.lantern],
  coreTop: PAL[C.lanternWhite],
  coreEdge: PAL[C.flame],
  lidLit: PAL[C.flameBright],
} as const;
function putPx(d: Uint8ClampedArray, w: number, x: number, y: number, hex: number, a = 255): void {
  const i = (y * w + x) * 4;
  d[i] = (hex >> 16) & 255;
  d[i + 1] = (hex >> 8) & 255;
  d[i + 2] = hex & 255;
  d[i + 3] = a;
}

/**
 * Detail-Pass auf einer gebackenen Zelle (`data` = RGBA, `w`×`h`), rein und
 * deterministisch (node-testbar ohne WebGL): Kern-Silhouette, Deckel-Rim,
 * Plankenfugen, Eisenband-Hellkante. Nur Pixel, die schon zur Truhe gehoeren
 * (Alpha > 0,5) werden angefasst — die Silhouette waechst nie.
 */
export function applyChestDetail(data: Uint8ClampedArray, w: number, h: number, state: "closed" | "open" = "closed"): void {
  const alpha = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 127;
  // 1) Truhen-BBox bestimmen.
  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!alpha(x, y)) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return;
  const height = maxY - minY + 1;

  // 2) Kern (emissiver Lichtstrahl) finden: die Bake schreibt ihn als flaches
  //    lanternWhite (MeshBasicMaterial) — exakt (255,248,230).
  let kx0 = w, kx1 = -1, ky0 = h, ky1 = -1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const i = (y * w + x) * 4;
      if (data[i] >= 250 && data[i + 1] >= 235 && data[i + 2] >= 215 && data[i + 3] > 127) {
        if (x < kx0) kx0 = x; if (x > kx1) kx1 = x;
        if (y < ky0) ky0 = y; if (y > ky1) ky1 = y;
      }
    }
  }
  if (kx1 >= kx0 && ky1 >= ky0) {
    // 3a) Lichtrichtung: der geoeffnete Deckel zeigt dem Bake seine
    //     Schattenseite (Sonne von oben-vorn trifft die Unterseite) — deshalb
    //     war die Deckelflaeche die dunkelste Flaeche (AD-Befund c). Die
    //     Deckelflaeche (ueber der Kern-Unterkante, ausserhalb des Kerns) wird
    //     mit dem benannten Faktor auf den Holzton der Lichtseite gehoben.
    const mixTo = DETAIL_COLORS.lidLit;
    const mixK = CHEST_DETAIL.lidLitMix;
    for (let y = minY + CHEST_DETAIL.rimRows; y <= ky1 && y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!alpha(x, y)) continue;
        if (y >= ky0 && x >= kx0 && x <= kx1) continue; // Kern steht davor
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (!(r > 55 && r > g + 20 && g >= b)) continue; // nur Holz
        const tr = (mixTo >> 16) & 255, tg = (mixTo >> 8) & 255, tb = mixTo & 255;
        data[i] = Math.round(r + (tr - r) * mixK);
        data[i + 1] = Math.round(g + (tg - g) * mixK);
        data[i + 2] = Math.round(b + (tb - b) * mixK);
      }
    }
    // 3b) Gestufte Flamme mit Falloff: Zeile fuer Zeile Breite + Farbe aus u,
    //    ausserhalb der Stufe wird der Bereich mit dem DECKEL-HOLZ hinterlegt
    //    (der Bake hat dort nur den Strahl gerastert — Alpha 0 waere ein Loch).
    const kh = ky1 - ky0 + 1;
    const kw = kx1 - kx0 + 1;
    const cx = (kx0 + kx1) / 2;
    const lidTone = PAL[C.emberBrown];
    for (let y = ky0; y <= ky1; y++) {
      // Holzton derselben Zeile als Hintergrund (Strahl steht vor dem Deckel).
      let back: number = lidTone;
      for (let x = kx0 - 1; x >= minX; x--) {
        const i = (y * w + x) * 4;
        if (data[i + 3] > 127) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (r > 55 && r > g + 20 && g >= b) { back = (r << 16) | (g << 8) | b; break; }
        }
      }
      const u = kh <= 1 ? 1 : (ky1 - y) / (kh - 1);
      const isTop = u >= CHEST_DETAIL.coreTopFrom;
      const isMid = !isTop && u >= CHEST_DETAIL.coreMidFrom;
      const frac = isTop ? CHEST_DETAIL.coreTopWidth : isMid ? CHEST_DETAIL.coreMidWidth : 1;
      const half = Math.max(0.5, (kw * frac) / 2);
      const hex = isTop ? DETAIL_COLORS.coreTop : isMid ? DETAIL_COLORS.coreMid : DETAIL_COLORS.coreLow;
      for (let x = kx0; x <= kx1; x++) {
        if (!alpha(x, y)) continue;
        const dx = Math.abs(x + 0.5 - cx);
        if (dx <= half) {
          putPx(data, w, x, y, Math.abs(dx - half) < 1 ? DETAIL_COLORS.coreEdge : hex);
        } else {
          putPx(data, w, x, y, back);
        }
      }
    }
  }

  // 4) Deckel-Rim: die obersten 1-2 Zeilen der Silhouette (Oberkante).
  for (let y = minY; y < minY + CHEST_DETAIL.rimRows; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (alpha(x, y)) putPx(data, w, x, y, DETAIL_COLORS.rim);
    }
  }
  // 4b) Fase: 1 px unter dem Rim dunkel (klare Kante, kein Farbbrei).
  for (let x = minX; x <= maxX; x++) {
    const y = minY + CHEST_DETAIL.rimRows;
    if (y <= maxY && alpha(x, y)) putPx(data, w, x, y, DETAIL_COLORS.seam);
  }

  // 5) Plankenfugen: 2 Zeilen quer ueber das Holz (Metall/Beschlag aussparen).
  for (const f of CHEST_DETAIL.seamAt) {
    const y = Math.round(minY + f * (height - 1));
    if (y <= minY + CHEST_DETAIL.rimRows + 1 || y >= maxY) continue;
    for (let x = minX + 1; x < maxX; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] <= 127) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const wood = r > 55 && r > g + 20 && g >= b; // emberBraun/-Orange
      if (wood) putPx(data, w, x, y, DETAIL_COLORS.seam);
    }
  }

  // 6) Eisenbaender: senkrechte blueGrey-Laeufe, linke Kante 1 px mist-hell
  //    (Licht von oben links) — Materialkontrast statt schwarzer Streifen.
  const isMetal = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return data[i + 3] > 127 && data[i + 2] > data[i] && data[i + 2] > data[i + 1] + 4;
  };
  for (let x = minX + 1; x < maxX; x++) {
    let metal = 0, total = 0;
    for (let y = minY; y <= maxY; y++) {
      if (!alpha(x, y)) continue;
      total++;
      if (isMetal(x, y)) metal++;
    }
    if (total > height * 0.25 && metal > total * 0.7) {
      for (let y = minY + 1; y < maxY; y++) {
        if (isMetal(x, y)) putPx(data, w, x, y, DETAIL_COLORS.band);
      }
      while (x + 1 < maxX && isMetal(x + 1, Math.round((minY + maxY) / 2))) x++; // ein Band = eine Hellkante
    }
  }
}

// ── Finish-Pass (Karte #31019, Lane m11-render3d-chest-closeup-optik) ──────
//
// AD-Befund am Closeup (Truhe = Vorgabe Kern-Loop, 2/5): flacher
// Farbverlaufs-Quad, Deckel wirkte durchscheinend und war 6 px breiter als der
// Korpus, Innenlicht ein harter gelb/weißer Vollblock, keine 1-px-Kontur,
// kein sichtbarer Kontaktschatten.
//
// Ursache (K1 gemessen): Alpha ist bereits 255 (das „Durchscheinende" ist der
// `lidLitMix`-Wash Richtung flameBright, nicht echte Transparenz), der
// Deckel-Überstand kommt aus dem Rezept (0,60 m vs 0,56 m ≈ 6 px), der
// Holzkorpus hat 5 Luma-Stufen ohne Kontur, das Innenlicht enthält einen
// soliden 3×3-Block ≥ 240 Luma.
//
// Hebel: ein zweiter deterministischer Pixel-Pass auf der gebackenen Zelle,
// der die Teile über eine MASKEN-BAKE (gleiche Kamera, Teile als
// Klassifikationsfarben) sauber trennt — Deckel/Korpus/emissiv/Beschlag.
// Damit: Deckel opak auf Korpusbreite + 2 px, Korpus/Deckel in 3 Holzstufen
// aus der Palette, 1-px-ink-Kontur an allen Außenkanten, Innenlicht als
// Dither-Glint (kein Vollblock), Fugen als 1-px-Schnitt zwischen den Stufen.
export const CHEST_FINISH = {
  /** Kontur an Holzseiten: emberShadow (L26) — ink liest als harte Sticker-
   *  Outline (AD-Runde 1), erst gegen den Boden ist Schwarz richtig. */
  contour: PAL[C.emberShadow],
  /** Unterkante gegen den Boden: ink (höchster Kontrast zum Grund). */
  contourBottom: PAL[C.ink],
  /** Fuge unter dem Deckel (letzte Deckelzeile): ink trennt Deckel/Korpus. */
  lidSeam: PAL[C.ink],
  /** 2 px Überstandsschatten auf der Korpus-Oberkante (Deckel wirft Schatten). */
  overhangShadow: PAL[C.emberShadow],
  /** Korpus-Holzstufen unten → oben (3 Luma-Bänder: 45 / 69 / 97). */
  woodBands: [PAL[C.emberDark], PAL[C.emberBrown], PAL[C.emberOrange]],
  /** Deckel-Holzstufen OBEN → unten (Licht von oben: hell oben, dunkel zur
   *  Unterseite); Index kommt aus `chestBandIndexWeighted` (0 = oberstes Brett). */
  lidBands: [PAL[C.flame], PAL[C.emberOrange], PAL[C.emberBrown], PAL[C.emberDark]],
  /** 1-px-Fuge zwischen den Holzstufen (Planken-Lesbarkeit). */
  seam: PAL[C.emberShadow],
  /** Innenraum hinter dem Licht (kein Alpha-Loch mitten durchs Objekt). */
  innerRoom: PAL[C.emberShadow],
  /** Lichtkante 1 px unter der Oberkante: links kühl (lantern), rechts warm
   *  (flame) — die Oberkante darf nicht die hellste Fläche des Objekts sein. */
  topLight: PAL[C.lantern],
  topLightWarm: PAL[C.flame],
  /** Innenlicht: 2-zeilige Bänder (kein 1-px-Gitter; Auflösung 294 px im
   *  Closeup → 1-px-Dither würde zu Moiré). */
  glintHi: PAL[C.lanternWhite],
  glintLo: PAL[C.lantern],
  /** Deckelbreite = Korpusbreite + 2 px (AD-Vorgabe, ±1 px Toleranz im Probe-Gate). */
  lidWidthPlusPx: 2,
  /** Ab dieser Luma wird ein Pixel als „Lichtkern" behandelt. */
  hotLuma: 240,
  /** Max. halbe Lichtbreite an der Kehle (px) und Verjüngung je Zeile. */
  lightMaxHalfPx: 20,
  lightTaperPx: 3,
  /** So viele Zeilen unter der Korpus-Oberkante darf Licht austreten (V-Form). */
  lightSpillRows: 5,
  /** Kontaktschatten: zusätzlicher dunkler Kern direkt unter dem Korpus. */
  contactAlphaCenter: 0.62,
  contactAlphaMid: 0.42,
  /** Kontakt-Ellipse (Anteil der Truhen-Quad-Kante, wie die weiche Ellipse). */
  contactScaleX: 0.42,
  contactScaleZ: 0.3,
  contactLiftM: 0.055,
} as const;

/** Masken-Klassen der sichtbaren Truhen-Oberfläche (Finish-Pass). */
export const CHEST_MASK = { none: 0, body: 1, lid: 2, emissive: 3, trim: 4 } as const;
/** Klassifikationsfarben der Masken-Bake (nur im Masken-Render). */
export const CHEST_MASK_COLORS = { body: 0xff0000, lid: 0x00ff00, emissive: 0x0000ff, trim: 0xffff00 } as const;

/**
 * Klasse eines Rezept-Teils (Vertrag, testbar ohne WebGL): Deckel = im
 * open-State alles, was um den Scharnier-Pivot rotiert (rotDeg/pivotM), im
 * closed-State die Rollen mit „Deckel"; emissive Teile bleiben Klassifikation
 * `emissive` (Lichtbehandlung), alles andere ist Korpus-Holz oder Beschlag.
 */
export function chestPartClass(p: ChestPartJson, state: "closed" | "open"): number {
  if (chestPartEmissive(p.colorRole)) return CHEST_MASK.emissive;
  const isLid = state === "open" ? !!(p.rotDeg && p.pivotM) : p.colorRole.includes("Deckel");
  if (isLid) return CHEST_MASK.lid;
  const role = p.colorRole;
  if (role.includes("Holz") || role.includes("Front-Panel") || role.includes("Koerper")) return CHEST_MASK.body;
  return CHEST_MASK.trim;
}

/** Deckelbreite in Zell-px = Korpusbreite + 2 px (reine Formel, K3 pinned). */
export function chestLidWidthPx(bodyWidthPx: number): number {
  return bodyWidthPx + CHEST_FINISH.lidWidthPlusPx;
}

/** Band-Index einer Zeile in [y0..y1] auf `bands` gleich hohe Stufen (0 = unten). */
export function chestBandIndex(y: number, y0: number, y1: number, bands: number): number {
  const hgt = Math.max(1, y1 - y0 + 1);
  const rel = (y1 - y) / hgt; // 0 unten … 1 oben
  return Math.min(bands - 1, Math.max(0, Math.floor(rel * bands)));
}

/**
 * Band-Index mit ungleichen Höhen: `weights` (Summe 1, von oben nach unten)
 * teilt [y0..y1] in Planken unterschiedlicher Höhe — gleiche Stufen lesen als
 * gestapelte Platten (AD-Runde 3).
 */
export function chestBandIndexWeighted(
  y: number,
  y0: number,
  y1: number,
  weights: readonly number[],
): number {
  const hgt = Math.max(1, y1 - y0 + 1);
  const rel = Math.min(0.999999, Math.max(0, (y - y0) / hgt)); // 0 oben … 1 unten
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i];
    if (rel < acc || i === weights.length - 1) return i;
  }
  return weights.length - 1;
}

/** Plankenhöhen des Deckels (von oben): 4 ungleiche Bretter statt 2 Platten. */
export const CHEST_LID_PLANKS = [0.18, 0.22, 0.28, 0.32] as const;

/** Halbe Lichtbreite in `depth` px unter der Korpus-Oberkante (V-förmig). */
export function chestLightHalfWidth(depthPx: number): number {
  return Math.max(2, CHEST_FINISH.lightMaxHalfPx - depthPx * CHEST_FINISH.lightTaperPx);
}

/**
 * Unregelmäßige 1-px-Plankenfugen je Band (nicht äquidistant, je Band
 * versetzt) — bricht die Einfarbflächen, ohne ein Wiederholmuster zu bauen.
 */
export function chestPlankSeamPx(x0: number, x1: number, band: number): number[] {
  const span = x1 - x0 + 1;
  if (span < 6) return [];
  const fracs = [0.16, 0.37, 0.55, 0.74, 0.89];
  const out: number[] = [];
  for (let k = 0; k < fracs.length; k++) {
    const jitter = ((band * 7 + k * 5) % 9) - 4;
    const x = Math.min(x1 - 2, Math.max(x0 + 2, x0 + Math.round(fracs[k] * (span - 1)) + jitter));
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

/**
 * Finish-Pass auf einer gebackenen Zelle (`data` RGBA, `w`×`h`) mit der
 * Teile-Maske `mask` (gleiche Maße, CHEST_MASK). Rein, deterministisch,
 * node-testbar ohne WebGL. Nur Pixel der Truhe (Alpha > 127) werden gepflegt;
 * Beschlag (trim) bleibt unangetastet, die Silhouette wächst nie — der Deckel
 * wird auf Korpusbreite + 2 px GEKÜRZT (Rezept-Überstand 6 px → 2 px), der
 * Alpha-Spalt zwischen Deckel und Korpus (offener Zustand) mit Innenraum
 * geschlossen.
 */
export function applyChestFinish(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  mask: Uint8Array,
): void {
  const alpha = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 127;
  const cls = (x: number, y: number) => mask[y * w + x] ?? CHEST_MASK.none;
  const put = (x: number, y: number, hex: number) => {
    const i = (y * w + x) * 4;
    data[i] = (hex >> 16) & 255;
    data[i + 1] = (hex >> 8) & 255;
    data[i + 2] = hex & 255;
    data[i + 3] = 255;
  };

  // 1) Silhouette + Korpus-Oberkante aus der Maske.
  let minX = w, maxX = -1, minY = h, maxY = -1;
  let bodyTop = h;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!alpha(x, y)) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (cls(x, y) === CHEST_MASK.body && y < bodyTop) bodyTop = y;
    }
  }
  if (maxX < 0) return;
  if (bodyTop >= maxY) bodyTop = minY + Math.round((maxY - minY) * 0.5);

  // 2) Korpus-Extent (Zeilen ab Korpus-Oberkante) für Deckelbreite/Lichtachse.
  let bx0 = w, bx1 = -1;
  for (let y = bodyTop; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!alpha(x, y)) continue;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
    }
  }
  if (bx1 < bx0) return;
  const bodyWidth = bx1 - bx0 + 1;
  const lidWidth = chestLidWidthPx(bodyWidth);
  const cx = (bx0 + bx1) / 2;
  const lx0 = Math.round(cx - (lidWidth - 1) / 2);
  const lx1 = lx0 + lidWidth - 1;

  // 3) Deckelzeilen (über der Korpus-Oberkante) auf Korpusbreite + 2 px kürzen
  //    UND opak setzen (Alpha-Verlauf/„Durchscheinen" gibt es nicht mehr).
  for (let y = minY; y < bodyTop; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!alpha(x, y)) continue;
      data[(y * w + x) * 4 + 3] = x < lx0 || x > lx1 ? 0 : 255;
    }
  }

  // 4) Offener Zustand: Spalt/Bund zwischen Deckel und Korpus schließen
  //    (Deckel und Korpus müssen EINE Silhouette sein). Zeilen über der
  //    Korpus-Oberkante mit < 50 % Deckung sind Spaltzeilen; schmalere Zeilen
  //    (Deckel-Vorderkante) werden auf Korpusbreite gezogen — sonst entsteht
  //    eine „Taille" (AD-Runde 2).
  const gapRows: number[] = [];
  for (let y = minY; y < bodyTop; y++) {
    let cov = 0;
    for (let x = bx0; x <= bx1; x++) if (alpha(x, y)) cov++;
    if (cov < bodyWidth * 0.5) gapRows.push(y);
  }
  const hingeRows = 5;
  for (let y = Math.max(minY, bodyTop - hingeRows); y < bodyTop; y++) {
    let cov = 0;
    for (let x = bx0; x <= bx1; x++) if (alpha(x, y)) cov++;
    if (cov >= bodyWidth || gapRows.includes(y)) continue;
    for (let x = bx0; x <= bx1; x++) {
      if (alpha(x, y)) continue;
      put(x, y, y === bodyTop - 1 ? CHEST_FINISH.lidSeam : CHEST_FINISH.woodBands[1]);
    }
  }
  const stubW = Math.max(3, Math.min(8, Math.round(bodyWidth * 0.08)));
  const throatHalf = Math.max(
    2,
    Math.min(CHEST_FINISH.lightMaxHalfPx, Math.floor((bodyWidth - 2 * stubW - 4) / 2)),
  );
  for (const y of gapRows) {
    for (let x = bx0; x <= bx1; x++) {
      if (Math.abs(x - cx) <= throatHalf) continue; // Kehle: bleibt Licht
      const isStub = x < bx0 + stubW || x > bx1 - stubW;
      put(x, y, isStub ? CHEST_FINISH.woodBands[1] : CHEST_FINISH.innerRoom);
    }
    put(bx0 + stubW - 1, y, CHEST_FINISH.seam);
    put(bx1 - stubW + 1, y, CHEST_FINISH.seam);
  }

  // 5) Holzfarben je Teil: Korpus 3 Stufen (mit 2-px-Überstandsschatten),
  //    Deckel 3 Stufen, letzte Deckelzeile als ink-Fuge.
  const bodyLo = bodyTop + 1;
  const bandHex = (y: number): number => {
    if (y >= bodyTop) {
      if (y === bodyTop) return CHEST_FINISH.overhangShadow; // 1 px Überstandsschatten
      return CHEST_FINISH.woodBands[chestBandIndex(y, bodyLo, maxY, CHEST_FINISH.woodBands.length)];
    }
    if (y >= bodyTop - 1) return CHEST_FINISH.lidSeam;
    return (
      CHEST_FINISH.lidBands[chestBandIndexWeighted(y, minY, bodyTop - 2, CHEST_LID_PLANKS)] ??
      CHEST_FINISH.lidBands[CHEST_FINISH.lidBands.length - 1]
    );
  };
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!alpha(x, y)) continue;
      const c = cls(x, y);
      if (c === CHEST_MASK.body || c === CHEST_MASK.lid) put(x, y, bandHex(y));
    }
  }

  // 5a) Sicherheitsnetz: die Bake liefert an ungefüllten Innenflächen
  //     (Deckelunterseite, Maul) reines Schwarz (0,0,0) — keine Palettenfarbe.
  //     Diese Pixel bekommen die Innenraum-/Bandfarbe, damit Deckel und Korpus
  //     ohne Schlitz aneinanderliegen (AD-Runde 3).
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!alpha(x, y)) continue;
      const i = (y * w + x) * 4;
      if (data[i] + data[i + 1] + data[i + 2] > 6) continue;
      const inside = y < bodyTop;
      put(x, y, inside && gapRows.length > 0 ? CHEST_FINISH.innerRoom : bandHex(y));
    }
  }

  // 5b) Deckel-Unterseite (nur offen): 2 Reihen emberShadow + 1 px lantern-Kante
  //     über dem Spalt — der hochgeklappte Deckel hat eine Dicke, die sich vom
  //     letzten Brett (emberDark) absetzt.
  const gapTop = gapRows.length > 0 ? gapRows[0] : -1;
  if (gapTop > minY + 4) {
    for (let y = gapTop - 3; y <= gapTop - 1; y++) {
      for (let x = lx0; x <= lx1; x++) {
        if (!alpha(x, y) || cls(x, y) !== CHEST_MASK.lid) continue;
        put(x, y, y === gapTop - 3 ? CHEST_FINISH.topLight : CHEST_FINISH.overhangShadow);
      }
    }
  }
  // 5c) Abschattung der linken Deckelkante (3 px, Licht von oben links).
  for (let y = minY + 2; y <= bodyTop - 2; y++) {
    for (let k = 0; k < 3; k++) {
      const x = lx0 + 2 + k;
      if (alpha(x, y) && cls(x, y) === CHEST_MASK.lid) put(x, y, CHEST_FINISH.woodBands[0]);
    }
  }

  // 6) Fugen: waagerecht 1 px an den Bandgrenzen, senkrecht durchgehende
  //    1-px-Plankenfugen je Band (2–3, unregelmäßig und je Band versetzt).
  for (let y = bodyLo + 1; y <= maxY; y++) {
    const prev = chestBandIndex(y - 1, bodyLo, maxY, CHEST_FINISH.woodBands.length);
    const now = chestBandIndex(y, bodyLo, maxY, CHEST_FINISH.woodBands.length);
    if (prev !== now) {
      for (let x = bx0; x <= bx1; x++) if (alpha(x, y) && cls(x, y) === CHEST_MASK.body) put(x, y, CHEST_FINISH.seam);
    }
  }
  const seamRun = (x: number, y0: number, y1: number, kind: number) => {
    for (let y = y0; y <= y1; y++) {
      if (!alpha(x, y) || cls(x, y) !== kind) continue;
      put(x, y, CHEST_FINISH.seam);
    }
  };
  const bandTops = (y0: number, y1: number, bands: number): number[] => {
    const tops = new Array<number>(bands).fill(y0);
    for (let y = y1; y >= y0; y--) tops[chestBandIndex(y, y0, y1, bands)] = y;
    return tops;
  };
  const bodyTops = bandTops(bodyLo, maxY, CHEST_FINISH.woodBands.length);
  for (let b = 0; b < bodyTops.length; b++) {
    const from = Math.max(bodyLo, bodyTops[b] + 1);
    const to = b === 0 ? maxY : bodyTops[b] - 1;
    for (const x of chestPlankSeamPx(bx0 + 2, bx1 - 2, b).slice(0, 2)) {
      seamRun(x, from, to, CHEST_MASK.body);
    }
  }
  const lidPlankCount = CHEST_LID_PLANKS.length;
  for (let y = minY + 2; y <= bodyTop - 2; y++) {
    const prev = chestBandIndexWeighted(y - 1, minY, bodyTop - 2, CHEST_LID_PLANKS);
    const now = chestBandIndexWeighted(y, minY, bodyTop - 2, CHEST_LID_PLANKS);
    if (prev !== now) {
      for (let x = lx0; x <= lx1; x++) if (alpha(x, y) && cls(x, y) === CHEST_MASK.lid) put(x, y, CHEST_FINISH.seam);
    }
  }
  // Je Deckelbrett EINE Fuge über 8–14 Reihen (nicht durchlaufend).
  const lidTops = new Array<number>(lidPlankCount).fill(minY);
  for (let y = bodyTop - 2; y >= minY; y--) lidTops[chestBandIndexWeighted(y, minY, bodyTop - 2, CHEST_LID_PLANKS)] = y;
  for (let b = 0; b < lidPlankCount; b++) {
    const from = Math.max(minY + 2, lidTops[b] + 1);
    const to = Math.min(bodyTop - 2, b === lidPlankCount - 1 ? bodyTop - 3 : lidTops[b + 1] - 1);
    // Fuge über 8–14 Reihen (längere Bretter bekommen keinen Durchlauf).
    const seamTo = Math.min(to, from + 11);
    for (const x of chestPlankSeamPx(lx0 + 4, lx1 - 4, b + 4).slice(0, 1)) {
      seamRun(x, from, seamTo, CHEST_MASK.lid);
    }
  }

  // 7) Lichtkante 1 px unter der Deckel-Oberkante: links kühl, rechts warm
  //    (die Oberkante bleibt Kontur, nicht die hellste Fläche).
  const warmFrom = Math.round(minX + (maxX - minX) * 0.6);
  for (let x = minX; x <= maxX; x++) {
    const y = minY + 1;
    if (y < bodyTop && alpha(x, y) && cls(x, y) === CHEST_MASK.lid) {
      put(x, y, x >= warmFrom ? CHEST_FINISH.topLightWarm : CHEST_FINISH.topLight);
    }
  }

  // 8) Innenlicht strukturiert (kein Gitter, kein Vollblock): 2-zeilige Bänder
  //    aus lanternWhite/lantern, Austritt nur in der Kehle und als V-förmiger
  //    Spill ≤ lightSpillRows Zeilen auf der Korpus-Oberkante. Im geschlossenen
  //    Zustand bleibt nur ein Schlüsselloch-Glint (lantern + flame-Rand).
  const lum = (i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const lightTop = gapRows.length > 0 ? gapRows[0] : bodyTop;
  const hotPx: { x: number; y: number }[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!alpha(x, y)) continue;
      const i = (y * w + x) * 4;
      if (cls(x, y) !== CHEST_MASK.emissive && lum(i) < CHEST_FINISH.hotLuma) continue;
      const above = y < bodyTop;
      // Licht nur in der Kehle (über dem Korpus) oder im Schlossbereich der
      // Korpus-Oberkante — emissive Kerne mitten auf einer Planke sind
      // „Knopf-Quadrate" (AD-Runde 3).
      const inThroat = above && y >= gapTop - 10 && Math.abs(x - cx) <= throatHalf;
      const inLock = !above && y <= bodyTop + 6 && Math.abs(x - cx) <= throatHalf;
      if (!inThroat && !inLock) { put(x, y, bandHex(y)); continue; }
      if (gapRows.length === 0) { hotPx.push({ x, y }); continue; } // geschlossen: Glint
      if (above) {
        if (y < gapTop || Math.abs(x - cx) > throatHalf) { put(x, y, bandHex(y)); continue; }
      } else {
        const depth = y - bodyTop;
        if (depth > CHEST_FINISH.lightSpillRows || Math.abs(x - cx) > chestLightHalfWidth(depth)) {
          put(x, y, bandHex(y));
          continue;
        }
      }
      const row = y - lightTop;
      const edgeCol = Math.abs(x - cx) >= throatHalf - 1;
      const lo = edgeCol || ((row % 3) + 3) % 3 === 2;
      put(x, y, lo ? CHEST_FINISH.glintLo : CHEST_FINISH.glintHi);
    }
  }
  // Geschlossener Zustand: Schlüsselloch als 3×4 lantern mit 1-px flame-Rand —
  // nie ein Pixel ≥ hotLuma (sonst „weißer Aufkleber", AD-Runde 2).
  if (hotPx.length > 0) {
    const hot = new Set(hotPx.map((p) => p.y * w + p.x));
    for (const p of hotPx) {
      const has = (x: number, y: number) => hot.has(y * w + x);
      const rim = !has(p.x - 1, p.y) || !has(p.x + 1, p.y) || !has(p.x, p.y - 1) || !has(p.x, p.y + 1);
      put(p.x, p.y, rim ? CHEST_FINISH.topLightWarm : CHEST_FINISH.glintLo);
    }
  }

  // 9) Kontur: 1 px an allen vier Außenkanten — emberShadow an den Holzseiten,
  //    ink nur gegen den Boden (kein Sticker-Outline-Look).
  const edge = new Uint8Array(w * h);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!alpha(x, y)) continue;
      const out =
        x <= 0 || x >= w - 1 || y <= 0 || y >= h - 1 ||
        !alpha(x - 1, y) || !alpha(x + 1, y) || !alpha(x, y - 1) || !alpha(x, y + 1);
      if (out) edge[y * w + x] = 1;
    }
  }
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!edge[y * w + x]) continue;
      put(x, y, y >= maxY ? CHEST_FINISH.contourBottom : CHEST_FINISH.contour);
    }
  }
  // 9b) Kontur bleibt 1 px: die Bake bringt an der Deckelseite eine zweite
  //     dunkle Kante mit — den Innenring neben der Kontur wieder auf Holz
  //     setzen (außer Deckelfuge, Lichtkante und Innenraumzeilen).
  const ring = new Uint8Array(w * h);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (edge[y * w + x] || !alpha(x, y)) continue;
      const touches = edge[y * w + x - 1] || edge[y * w + x + 1] || edge[(y - 1) * w + x];
      if (touches) ring[y * w + x] = 1;
    }
  }
  for (let y = minY; y <= maxY; y++) {
    if (y === bodyTop - 1 || y === minY + 1) continue;
    for (let x = minX; x <= maxX; x++) {
      if (!ring[y * w + x]) continue;
      const i = (y * w + x) * 4;
      const c = cls(x, y);
      if (c !== CHEST_MASK.body && c !== CHEST_MASK.lid) continue;
      if (lum(i) >= 69) continue; // emberBrown: Innenring bleibt heller als die Kontur
      const band = bandHex(y);
      const bR = (band >> 16) & 255, bG = (band >> 8) & 255, bB = band & 255;
      put(x, y, 0.299 * bR + 0.587 * bG + 0.114 * bB >= 69 ? band : CHEST_FINISH.woodBands[1]);
    }
  }
}

// ── Klassen-Rampe aus PAL (K1, Lane m11-render3d-chest-paletten-quantisierung) ─
//
// AD-Befund 5 (offener Punkt 2 aus m11-render3d-chest-kern-geometrie):
// „Kantenrampen durch harte Pixelkanten ersetzen, Palette quantisieren" war nur
// teilweise erledigt. Die Bake beleuchtet Korpus/Deckel weiter mit dem
// 3-Stufen-Toon-Gang (`chestToonGradient`): jeder Lichtschritt MULTIPLIZIERT die
// Materialfarbe → Zwischentoene ausserhalb PAL (K0: Truhen-Atlas 85,2 % closed /
// 91,2 % open exakt, groesster Abstand 26/255).
//
// Hebel: der Lambert-Term der Bake (die Lichtantwort des Toon-Gangs) wird nur
// noch zur AUSWAHL einer Paletten-Stufe benutzt — je Material 3 benachbarte
// PAL-Toene, hart geschnitten, keine Interpolation. Kein Pixel liegt danach
// zwischen zwei Stufen, keine neue Farbe kommt dazu. Der Truhen-Shader gibt
// ausschliesslich PAL-Werte aus (Index → Palettentextur), damit auch die
// Bildpixel der Truhe Palettenfarben sind.

/** Klassen-Rampen: je Material 3 benachbarte PAL-Toene, dunkel → hell. */
export const CHEST_PALETTE_RAMP = {
  /** Holz-Korpus. */
  body: [PAL[C.emberDark], PAL[C.emberBrown], PAL[C.emberOrange]],
  /** Holz-Deckel (eine Stufe hoeher: Licht von oben). */
  lid: [PAL[C.emberBrown], PAL[C.emberOrange], PAL[C.flame]],
  /** Eisenband/Beschlag (kuehles Metall: dunkel → hell). */
  trim: [PAL[C.blueGrey], PAL[C.fog], PAL[C.mist]],
  /** Emissiv (Kern/Strahl): Vertrag — bleibt `lanternWhite`, keine Verschiebung. */
  emissive: [PAL[C.lanternWhite]],
} as const;
export type ChestRampClass = keyof typeof CHEST_PALETTE_RAMP;

/** Atlas-Alpha-Flag: beleuchtete Flaeche (Licht-/Glow-Sprung aktiv). */
export const CHEST_ALPHA_LIT = 255;
/** Atlas-Alpha-Flag: emissiv (Kern/Strahl) — Farbe bleibt, keine Verschiebung. */
export const CHEST_ALPHA_EMISSIVE = 200;

/** Palette-Familien (Palettenindizes, je Familie nach Luma sortiert) — der
 *  Shader verschiebt Helligkeit nur INNERHALB der Familie, nie in eine fremde
 *  Farbwelt (Holz bleibt Holz, Eisen bleibt Eisen). */
export const CHEST_PAL_FAMILIES: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], // neutral/kuehl → Weiss
  [14, 15, 16, 17, 18, 19, 20, 21, 22], // warmes Holz/Licht
  [23, 24, 25, 26, 27], // Rot
  [28, 29, 30, 31], // Moos
];

/** Perzeptuelle Luma eines PAL-Hexwerts (0..255). */
export function palLuma(hex: number): number {
  return 0.299 * ((hex >> 16) & 255) + 0.587 * ((hex >> 8) & 255) + 0.114 * (hex & 255);
}

/**
 * Stufenindex aus dem Lambert-Term t (0 = Schatten … 1 = Licht). HART: es gibt
 * nur ganze Stufen, keine Zwischenwerte (K3 pinnt Monotonie + PAL-Menge).
 */
export function chestRampIndex(t: number, steps: number): number {
  if (!(steps > 0)) return 0;
  const c = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  return Math.min(steps - 1, Math.floor(c * steps));
}

/** Farbe der Klassen-Rampe fuer den Lambert-Term t — immer ein PAL-Ton. */
export function chestRampColor(cls: ChestRampClass, t: number): number {
  const ramp = CHEST_PALETTE_RAMP[cls];
  return ramp[chestRampIndex(t, ramp.length)];
}

/** Nachbar-Stufe DERSELBEN Farbfamilie (dir = +1 heller, -1 dunkler).
 *  Am Familienrand bleibt der Index stehen (kein Ausflug in fremde Farben). */
export function chestPalNeighbor(index: number, dir: -1 | 1): number {
  const fam = CHEST_PAL_FAMILIES.find((f) => f.includes(index));
  if (!fam) return index;
  const at = fam.indexOf(index);
  const next = fam[Math.min(fam.length - 1, Math.max(0, at + dir))];
  return next ?? index;
}

/**
 * Linearwert einer PAL-SRGB-Stufe, den der Post-Encode (`encodeChannel` in
 * post.ts: hybrid — unter 0,5 Linear pow(1/2,2), darueber echte sRGB-Kurve)
 * BYTEGENAU auf den Palettenwert zurueckrechnet. Der Truhen-Shader schreibt
 * diese Linearwerte; der Post-Pass macht daraus wieder exakt den PAL-Ton.
 * (Die Treue pinnt tests/m11-chest-paletten-quantisierung.test.ts gegen
 * `encodeChannel`.)
 */
export function chestLinearFromSrgbByte(byte: number): number {
  /** Grenze des Post-Encodes (ENCODE_SRGB_LO in post.ts; Test pinnt beide). */
  const SRGB_LO = 0.5;
  const ENC_LO = Math.pow(SRGB_LO, 1 / 2.2); // 0,7297: darunter pow-Zweig
  const inv = (e: number): number => {
    const v = Math.min(1, Math.max(0, e));
    return v < ENC_LO ? Math.pow(v, 2.2) : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  // Mitte des Byte-Intervalls [(v-0,5)/255 … (v+0,5)/255] — so trifft der
  // Encode auch an Rundungsgrenzen wieder genau diesen Bytewert.
  const b = Math.min(255, Math.max(0, Math.round(byte)));
  const lo = Math.max(0, (b - 0.5) / 255);
  const hi = Math.min(1, (b + 0.5) / 255);
  return (inv(lo) + inv(hi)) / 2;
}

/** Paletten-Texturen fuer den Truhen-Shader (32×1, Nearest): Rohwerte fuer den
 *  Index-Match, Linearwerte fuer die Ausgabe, Rampen-Nachbarn fuer den Sprung. */
export function makeChestPaletteTextures(): {
  palSrgb: THREE.DataTexture;
  palLin: THREE.DataTexture;
  up: THREE.DataTexture;
  down: THREE.DataTexture;
} {
  const srgb = new Uint8Array(32 * 4);
  const lin = new Float32Array(32 * 4);
  const up = new Uint8Array(32 * 4);
  const down = new Uint8Array(32 * 4);
  for (let i = 0; i < 32; i++) {
    const hex = PAL[i];
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    srgb.set([r, g, b, 255], i * 4);
    lin.set([chestLinearFromSrgbByte(r), chestLinearFromSrgbByte(g), chestLinearFromSrgbByte(b), 1], i * 4);
    up.set([chestPalNeighbor(i, 1), 0, 0, 255], i * 4);
    down.set([chestPalNeighbor(i, -1), 0, 0, 255], i * 4);
  }
  const tex = (data: Uint8Array | Float32Array, type: THREE.TextureDataType): THREE.DataTexture => {
    const t = new THREE.DataTexture(data as unknown as Uint8Array, 32, 1, THREE.RGBAFormat, type);
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return {
    palSrgb: tex(srgb, THREE.UnsignedByteType),
    palLin: tex(lin, THREE.FloatType),
    up: tex(up, THREE.UnsignedByteType),
    down: tex(down, THREE.UnsignedByteType),
  };
}

/**
 * Palette-Pass auf der gebackenen Zelle (rein, deterministisch, node-testbar):
 * jeder Pixel, der noch KEINE exakte Palettenfarbe ist (die vom Toon-Gang
 * beleuchteten Teile — v. a. Eisenband/Beschlag), bekommt die Stufe seiner
 * Material-Rampe, ausgewaehlt ueber seine Lage im Lichtband dieser Klasse
 * (Lambert-Proxy der Bake, min/max je Klasse → harte 0/1/2-Auswahl).
 * Emissive Pixel werden nur markiert (Alpha-Flag), nie umgefaerbt.
 * Rueckgabe: Zahl der umgeschriebenen Pixel.
 */
export function applyChestPaletteRamp(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  mask: Uint8Array,
): number {
  const palSet = new Set<number>(PAL as readonly number[]);
  const alpha = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 127;
  const rgbAt = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return ((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) >>> 0;
  };
  const clsAt = (x: number, y: number) => mask[y * w + x] ?? CHEST_MASK.none;
  const clsName = (c: number): ChestRampClass =>
    c === CHEST_MASK.lid ? "lid" : c === CHEST_MASK.trim ? "trim" : c === CHEST_MASK.emissive ? "emissive" : "body";

  // 1) Lichtband (Luma min/max) je Klasse aus den NOCH NICHT exakten Pixeln.
  const band = new Map<ChestRampClass, { lo: number; hi: number }>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!alpha(x, y)) continue;
      const cls = clsName(clsAt(x, y));
      if (cls === "emissive" || palSet.has(rgbAt(x, y))) continue;
      const l = palLuma(rgbAt(x, y));
      const b = band.get(cls);
      if (!b) band.set(cls, { lo: l, hi: l });
      else { if (l < b.lo) b.lo = l; if (l > b.hi) b.hi = l; }
    }
  }

  // 2) Umschreiben: exakte Pixel bleiben (Finish-Look), emissive -> Flag,
  //    alles andere -> Klassen-Rampe.
  let changed = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!alpha(x, y)) continue;
      const i = (y * w + x) * 4;
      const cls = clsName(clsAt(x, y));
      if (cls === "emissive") {
        data[i + 3] = CHEST_ALPHA_EMISSIVE;
        continue;
      }
      const hex = rgbAt(x, y);
      if (palSet.has(hex)) {
        data[i + 3] = CHEST_ALPHA_LIT;
        continue;
      }
      const b = band.get(cls) ?? { lo: 0, hi: 0 };
      // Ein einzelnes Lichtniveau hat kein Band → mittlere Stufe.
      const t = b.hi - b.lo < 6 ? 0.5 : (palLuma(hex) - b.lo) / (b.hi - b.lo);
      const out = chestRampColor(cls, t);
      data[i] = (out >> 16) & 255;
      data[i + 1] = (out >> 8) & 255;
      data[i + 2] = out & 255;
      data[i + 3] = CHEST_ALPHA_LIT;
      changed++;
    }
  }
  return changed;
}

/**
 * Klassifikations-Maske eines States (eigene Bake, gleiche Kamera/Geometrie):
 * sichtbare Oberfläche je Teil als Farbcode → Uint8Array CHEST_MASK.
 */
function bakeChestMask(recipe: ChestRecipe, state: "closed" | "open", renderer: THREE.WebGLRenderer): Uint8Array {
  const scene = new THREE.Scene();
  scene.add(buildChestState(recipe, state, true));
  const worldHeight = chestBakeWorldHeight(recipe);
  const half = worldHeight / 2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 50);
  cam.position.set(0, half, 10);
  cam.lookAt(0, half, 0);
  const gl = renderer.getContext();
  const buf = new Uint8Array(CHEST_CELL_PX * CHEST_CELL_PX * 4);
  renderer.render(scene, cam);
  gl.readPixels(0, 0, CHEST_CELL_PX, CHEST_CELL_PX, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  const out = new Uint8Array(CHEST_CELL_PX * CHEST_CELL_PX);
  for (let y = 0; y < CHEST_CELL_PX; y++) {
    const src = CHEST_CELL_PX - 1 - y; // GL liest bottom-up (gleicher Flip wie die Bake)
    for (let x = 0; x < CHEST_CELL_PX; x++) {
      const i = (src * CHEST_CELL_PX + x) * 4;
      const r = buf[i], g = buf[i + 1], b = buf[i + 2];
      let c: number = CHEST_MASK.none;
      if (b > r && b > g) c = CHEST_MASK.emissive;
      else if (g > r) c = CHEST_MASK.lid;
      else if (r > g) c = CHEST_MASK.body;
      else c = CHEST_MASK.trim;
      out[y * CHEST_CELL_PX + x] = c;
    }
  }
  return out;
}

/** Part-Baum eines States (Konvention sprites.ts buildBakedClass + rotDeg/pivotM).
 *  `mask = true` rendert die Teile als Klassifikationsfarben (Finish-Pass). */
function buildChestState(recipe: ChestRecipe, state: "closed" | "open", mask = false): THREE.Object3D {
  const s = recipe.states[state];
  const root = new THREE.Object3D();
  const gradient = chestToonGradient();
  for (const p of s.parts) {
    const hex = chestRoleColorHex(p.colorRole);
    const emissive = chestPartEmissive(p.colorRole);
    const cls = chestPartClass(p, state);
    const maskHex =
      cls === CHEST_MASK.body ? CHEST_MASK_COLORS.body
      : cls === CHEST_MASK.lid ? CHEST_MASK_COLORS.lid
      : cls === CHEST_MASK.emissive ? CHEST_MASK_COLORS.emissive
      : CHEST_MASK_COLORS.trim;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(p.sizeM[0], p.sizeM[1], p.sizeM[2]),
      mask
        ? new THREE.MeshBasicMaterial({ color: maskHex })
        : emissive ? new THREE.MeshBasicMaterial({ color: hex }) : new THREE.MeshToonMaterial({ color: hex, gradientMap: gradient }),
    );
    mesh.position.set(p.offsetM[0], p.offsetM[1], p.offsetM[2]);
    if (p.rotDeg && p.pivotM) {
      // Deckel: EIN Koerperteil um hinteren Scharnier-Pivot (Rezept-Vertrag).
      const pivot = new THREE.Object3D();
      pivot.position.set(p.pivotM[0], p.pivotM[1], p.pivotM[2]);
      mesh.position.set(p.offsetM[0] - p.pivotM[0], p.offsetM[1] - p.pivotM[1], p.offsetM[2] - p.pivotM[2]);
      pivot.rotation.x = p.rotDeg[0] * DEG;
      pivot.add(mesh);
      root.add(pivot);
    } else {
      root.add(mesh);
    }
  }
  return root;
}

/** Rendert einen State in CELL²-Pixel (Ortho-Front von +z, flipY=false-Vertrag). */
function bakeChestCell(
  recipe: ChestRecipe,
  state: "closed" | "open",
  renderer: THREE.WebGLRenderer,
  mask: Uint8Array,
): ImageData {
  const scene = new THREE.Scene();
  scene.add(buildChestState(recipe, state));
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const sun = new THREE.DirectionalLight(0xffffff, 1.0);
  sun.position.set(-0.5, 1.0, 0.7);
  scene.add(sun);

  const worldHeight = chestBakeWorldHeight(recipe);
  const half = worldHeight / 2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 50);
  cam.position.set(0, half, 10);
  cam.lookAt(0, half, 0);

  const gl = renderer.getContext();
  const buf = new Uint8Array(CHEST_CELL_PX * CHEST_CELL_PX * 4);
  renderer.render(scene, cam);
  gl.readPixels(0, 0, CHEST_CELL_PX, CHEST_CELL_PX, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  // GL liest bottom-up → Vertrag: Reihe 0 = oben (wie sprites.ts).
  const img = new ImageData(CHEST_CELL_PX, CHEST_CELL_PX);
  for (let y = 0; y < CHEST_CELL_PX; y++) {
    img.data.set(buf.subarray(y * CHEST_CELL_PX * 4, (y + 1) * CHEST_CELL_PX * 4), (CHEST_CELL_PX - 1 - y) * CHEST_CELL_PX * 4);
  }
  // K2/K3: Detail-Pass (Rim/Fase, Fugen, Baender, gestufter Kern) — reine
  // Pixelregeln auf der gebackenen Zelle, deterministisch.
  applyChestDetail(img.data, CHEST_CELL_PX, CHEST_CELL_PX, state);
  // K2 #31019: Finish-Pass (Deckel opak + Korpusbreite + 2 px, 3 Holzstufen,
  // 1-px-Kontur, Innenlicht-Dither) — ebenfalls nur Pixelregeln.
  applyChestFinish(img.data, CHEST_CELL_PX, CHEST_CELL_PX, mask);
  // K1 (Lane m11-render3d-chest-paletten-quantisierung): Klassen-Rampe aus PAL
  // — die vom Toon-Gang beleuchteten Restflaechen (Eisenband/Beschlag) werden
  // auf 3 benachbarte PAL-Stufen geschnitten; danach ist die Zelle palette-rein.
  applyChestPaletteRamp(img.data, CHEST_CELL_PX, CHEST_CELL_PX, mask);
  return img;
}

/** Atlas (2 Zellen: 0 closed, 1 open) — Bake oder Mock-Fallback (kein Crash). */
function bakeChestAtlas(recipe: ChestRecipe): { texture: THREE.Texture; baked: boolean } {
  const width = CHEST_CELL_PX * 2;
  const data = new Uint8Array(width * CHEST_CELL_PX * 4);
  let baked = true;
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas: document.createElement("canvas"),
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(CHEST_CELL_PX, CHEST_CELL_PX, false);
    try {
      const cells = [
        bakeChestCell(recipe, "closed", renderer, bakeChestMask(recipe, "closed", renderer)),
        bakeChestCell(recipe, "open", renderer, bakeChestMask(recipe, "open", renderer)),
      ];
      for (let c = 0; c < 2; c++) {
        for (let y = 0; y < CHEST_CELL_PX; y++) {
          data.set(cells[c].data.subarray(y * CHEST_CELL_PX * 4, (y + 1) * CHEST_CELL_PX * 4), (y * width + c * CHEST_CELL_PX) * 4);
        }
      }
    } finally {
      renderer.dispose();
      renderer.forceContextLoss();
    }
  } catch {
    // Kein WebGL (Test/node): Mock-Zellen aus Palettenfarben (Status-Flag).
    baked = false;
    const closed = chestRoleColorHex("emberBrown");
    const open = chestRoleColorHex("glow");
    for (let c = 0; c < 2; c++) {
      const hex = c === 0 ? closed : open;
      for (let y = 0; y < CHEST_CELL_PX; y++) {
        for (let x = 0; x < CHEST_CELL_PX; x++) {
          const i = (y * width + c * CHEST_CELL_PX + x) * 4;
          data[i] = (hex >> 16) & 255;
          data[i + 1] = (hex >> 8) & 255;
          data[i + 2] = hex & 255;
          data[i + 3] = 255;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, width, CHEST_CELL_PX, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace; // Shader macht EINE pow(2.2) (sprites.ts-Befund)
  tex.needsUpdate = true;
  return { texture: tex, baked };
}

const CHEST_VERT = /* glsl */ `
attribute vec3 aData; // cell, glow, lightShift
varying vec2 vUv;
varying float vCell;
varying float vGlow;
varying float vShift;
void main() {
  vUv = uv;
  vCell = aData.x;
  vGlow = aData.y;
  vShift = aData.z;
  vec4 world = instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * world;
}
`;

// K1 (Lane m11-render3d-chest-paletten-quantisierung): Ausgabe sind AUSSCHLIESS-
// LICH Palettenfarben. Der Shader multipliziert keine Textur mehr mit Licht
// (das erzeugte Zwischentoene), sondern waehlt den Paletten-Index des Texels und
// springt je nach Lichtstufe/Glow HART auf die Nachbarstufe derselben
// Farbfamilie. Bewusst OHNE `varying vec3 vWorld`: die Weltlicht-Wraps aus
// lights.ts (Gluehwurm/Pilz/Irrlicht) haengen an genau dieser Deklaration und
// wuerden die Truhe wieder mit Zwischentoene + Warm-Tint multiplizieren
// (K0-Befund: 0 % exakte Palettenpixel im Bild). Die Truhe behaelt ihre eigene,
// quantisierte Lichtantwort (aLight aus der Laternen-Distanz, 3 Stufen).
const CHEST_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform sampler2D uPalSrgb;  // 32x1 PAL-Rohwerte (Index-Match)
uniform sampler2D uPalLin;   // 32x1 PAL als Linearwert (exakt invers zum Post-Encode)
uniform sampler2D uRampUp;   // 32x1 naechste hellere Stufe derselben Familie
uniform sampler2D uRampDown; // 32x1 naechste dunklere Stufe derselben Familie
varying vec2 vUv;
varying float vCell;
varying float vGlow;
varying float vShift;

void main() {
  // 2 Zellen nebeneinander (0 closed, 1 open); flipY=false → v kippen.
  vec2 uv = vec2((vCell + vUv.x) / 2.0, 1.0 - vUv.y);
  vec4 c = texture2D(uAtlas, uv);
  if (c.a < 0.5) discard;
  // Paletten-Index des Texels: die Bake schreibt nur PAL-Werte.
  float idx = 0.0;
  float best = 1.0e9;
  for (int i = 0; i < 32; i++) {
    vec3 p = texture2D(uPalSrgb, vec2((float(i) + 0.5) / 32.0, 0.5)).rgb;
    vec3 dd = c.rgb - p;
    float dist = dot(dd, dd);
    if (dist < best) { best = dist; idx = float(i); }
  }
  // Beleuchtete Flaeche (Atlas-Alpha 255): Lichtstufe (3 Stufen, Konvention
  // billboards.ts) + Oeffnungs-Glow als HARTE Spruenge in der Palette.
  if (c.a > 0.9) {
    float shift = vShift + floor(clamp(vGlow, 0.0, 1.0) * 2.999);
    for (int k = 0; k < 3; k++) {
      if (shift > 0.5) {
        idx = texture2D(uRampUp, vec2((idx + 0.5) / 32.0, 0.5)).r * 255.0;
        shift -= 1.0;
      } else if (shift < -0.5) {
        idx = texture2D(uRampDown, vec2((idx + 0.5) / 32.0, 0.5)).r * 255.0;
        shift += 1.0;
      }
    }
  }
  // Emissiv (Kern/Strahl, Atlas-Alpha 200): Farbe bleibt exakt, keine Schritte.
  gl_FragColor = vec4(texture2D(uPalLin, vec2((idx + 0.5) / 32.0, 0.5)).rgb, 1.0);
}
`;

// ── Kontaktschatten ────────────────────────────────────────────────────────

/**
 * Dunkler Kontakt-Kern direkt unter dem Korpus (Karte #31019): die weiche
 * makeShadowTexture-Ellipse allein ist im Closeup vom Boden-Bloom weggewaschen
 * (K1: 0 px Schatten bei 1280). Diese zweite, kleinere und dunklere Ellipse
 * liegt 1 px höher und direkt unter dem Korpus → sichtbare Kontaktkante.
 */
function makeChestContactTexture(): THREE.Texture {
  const s = 32;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d")!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
  g.addColorStop(0, `rgba(0,0,0,${CHEST_FINISH.contactAlphaCenter})`);
  g.addColorStop(0.55, `rgba(0,0,0,${CHEST_FINISH.contactAlphaMid})`);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

export interface ChestStageOptions {
  /** SimEventRing: bei Deckel-Moment wird ein CHEST-Ereignis gepusht →
   *  FxLayer rendert den FX_CHEST_RAMP-Glow-Puls. Optional (Test ohne Ring). */
  ring?: SimEventRing;
}

/**
 * Truhe-Bühne: InstancedMesh (Kapazität CHEST_STAGE_CAPACITY) + Kontakt-
 * Ellipsen, Zustand aus ChestStageLogic (Sim-SSOT). geparkte Slots haben
 * Skala 0 — keine Leichen-Instanzen (K4).
 */
export class ChestStage {
  readonly mesh: THREE.InstancedMesh;
  readonly shadows: THREE.InstancedMesh;
  /** Dunkler Kontakt-Kern unter dem Korpus (Karte #31019). */
  readonly contact: THREE.InstancedMesh;
  readonly logic: ChestStageLogic;
  /** false = WebGL-Bake fehlgeschlagen → Mock-Zellen (Status-Flag, kein Crash). */
  readonly baked: boolean;
  readonly atlas: THREE.Texture;

  private readonly mat4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly yRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly data: THREE.InstancedBufferAttribute;
  private readonly ring: SimEventRing | null;
  private readonly tick: { value: number };
  private readonly recipe: ChestRecipe;
  /** Letzte Laternen-Position (Welt, m) — Lichtstufe je Instanz (K1). */
  private readonly lanternPos = new THREE.Vector3();

  constructor(scene: THREE.Scene, options: ChestStageOptions = {}) {
    this.recipe = chestRecipe();
    const { texture, baked } = bakeChestAtlas(this.recipe);
    this.atlas = texture;
    this.baked = baked;
    this.logic = new ChestStageLogic();
    this.ring = options.ring ?? null;
    this.tick = { value: 0 };

    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0); // Ursprung an den Füßen (§6.3)
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(CHEST_STAGE_CAPACITY * 3), 3);
    geo.setAttribute("aData", this.data);
    const pal = makeChestPaletteTextures();
    const material = new THREE.ShaderMaterial({
      vertexShader: CHEST_VERT,
      fragmentShader: CHEST_FRAG,
      uniforms: {
        uAtlas: { value: texture },
        uPalSrgb: { value: pal.palSrgb },
        uPalLin: { value: pal.palLin },
        uRampUp: { value: pal.up },
        uRampDown: { value: pal.down },
      },
    });

    this.mesh = new THREE.InstancedMesh(geo, material, CHEST_STAGE_CAPACITY);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = CHEST_STAGE_CAPACITY; // geparkte Slots: Skala 0 (degeneriert)
    scene.add(this.mesh);

    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false }),
      CHEST_STAGE_CAPACITY,
    );
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.shadows.count = CHEST_STAGE_CAPACITY;
    scene.add(this.shadows);

    const contactGeo = new THREE.PlaneGeometry(1, 1);
    contactGeo.rotateX(-Math.PI / 2);
    this.contact = new THREE.InstancedMesh(
      contactGeo,
      new THREE.MeshBasicMaterial({ map: makeChestContactTexture(), transparent: true, depthWrite: false }),
      CHEST_STAGE_CAPACITY,
    );
    this.contact.frustumCulled = false;
    this.contact.renderOrder = 2; // direkt unter dem Korpus, vor dem Billboard
    this.contact.count = CHEST_STAGE_CAPACITY;
    scene.add(this.contact);

    this.parkAll();
  }

  /** Belegt Slot mit geschlossener Truhe an (xM, zM). Rückgabe: Slot oder -1. */
  spawn(xM: number, zM: number): number {
    const slot = this.logic.spawn(xM, zM);
    if (slot >= 0) this.writeSlot(slot, 0);
    return slot;
  }

  /** Öffnet die älteste geschlossene Truhe (Start der SSOT-Sequenz). */
  open(): number {
    return this.logic.open();
  }

  /**
   * Öffnet den geschlossenen Slot an der Ereignis-Position (Live-Anbindung,
   * Lane m11-render3d-cheststage-live-wiring K2) — Delegation an die Logic.
   */
  openAt(xM: number, zM: number): number {
    return this.logic.openAt(xM, zM);
  }

  /**
   * Öffnung mit Spawn-Nachzug (ensure, K3): hebt die Bühne an der Ereignis-
   * Position, wenn der Spawn fehlt (Debug-Kette debugOpenChest schreibt nur
   * chestOpenEvents) — im regulären Spiel bitgleich zu openAt (Spawn kam
   * vorher über chestSpawnEvents).
   */
  ensureOpenAt(xM: number, zM: number): number {
    return this.logic.ensureOpenAt(xM, zM);
  }

  /**
   * EIN fester Schritt (dtMs = Tick-Festwert * 1000). Übergänge ausführen:
   * lid → Textur open + CHEST-Ring-Ereignis (FxLayer/FX_CHEST_RAMP-Puls),
   * finish → Despawn (geparkt). tick = fester Sim-Tick (Ring-Vertrag).
   */
  step(dtMs: number, lantern: THREE.Vector3, tick: number, timeSec: number): number {
    this.lanternPos.copy(lantern);
    const n = this.logic.step(dtMs);
    const events = this.logic.events();
    for (let e = 0; e < n; e++) {
      const ev = events[e];
      const s = this.logic.slotState(ev.slot);
      if (!s) continue;
      if (ev.event === "lid" && this.ring) {
        this.ring.pushChest(tick, mToPx(s.x), mToPx(s.z));
      }
      this.writeSlot(ev.slot, timeSec);
    }
    // Sichtzustand (Glow-Phase) der aktiven Öffnungen je Frame nachziehen.
    for (let i = 0; i < this.logic.capacity; i++) {
      const s = this.logic.slotState(i);
      if (s && s.active) this.writeSlot(i, timeSec);
    }
    return n;
  }

  /** STRUKTUR L6: Truhen-Buehne fuer einen Neustart leeren und parken. */
  resetRun(): void {
    this.logic.resetRun();
    this.parkAll();
  }

  // ── Intern ────────────────────────────────────────────────────────────────

  /** Parkt ALLE Slots (Skala 0) — Konstruktion, keine Geister-Instanzen. */
  private parkAll(): void {
    this.mat4.compose(this.pos.set(0, 0, 0), this.q, this.scale.set(0, 0, 0));
    for (let i = 0; i < CHEST_STAGE_CAPACITY; i++) {
      this.mesh.setMatrixAt(i, this.mat4);
      this.shadows.setMatrixAt(i, this.mat4);
      this.contact.setMatrixAt(i, this.mat4);
      (this.data.array as Float32Array)[i * 3] = 0;
      (this.data.array as Float32Array)[i * 3 + 1] = 0;
      (this.data.array as Float32Array)[i * 3 + 2] = 0;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.contact.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
  }

  /** Schreibt Instanz-Matrix + Attribut je Sichtzustand (aktiv oder geparkt). */
  private writeSlot(slot: number, timeSec: number): void {
    const s = this.logic.slotState(slot);
    if (!s || !s.active) {
      this.mat4.compose(this.pos.set(s?.x ?? 0, 0, s?.z ?? 0), this.q, this.scale.set(0, 0, 0));
      this.mesh.setMatrixAt(slot, this.mat4);
      this.shadows.setMatrixAt(slot, this.mat4);
      this.contact.setMatrixAt(slot, this.mat4);
      const dataArr = this.data.array as Float32Array;
      dataArr[slot * 3] = 0;
      dataArr[slot * 3 + 1] = 0;
      dataArr[slot * 3 + 2] = 0;
    } else {
      const gy = heightNearest(s.x, s.z);
      const size = chestBakeWorldHeight(this.recipe); // Quadrat-Frame wie die Bake
      // K3 Akzent: kurzer Scale-Pop am Öffnungs-Punkt (Peak beim Deckel),
      // deterministisch aus der SSOT (ageMs) — außerhalb der Öffnung 0.
      const opening = s.opening && s.ageMs >= 0;
      const pop = opening ? chestOpenPop(s.ageMs) * CHEST_OPEN_ACCENT.popScale : 0;
      const glow = opening ? chestOpenGlow(s.ageMs, s.glowPhase, timeSec, slot * 0.618) : 0;
      this.pos.set(s.x, gy, s.z);
      this.scale.set(size * (1 + pop), size * (1 + pop), size * (1 + pop));
      this.mat4.compose(this.pos, this.yRot, this.scale);
      this.mesh.setMatrixAt(slot, this.mat4);
      // Kontakt-Ellipse: bodennah, breiter als hoch (Konvention billboards.ts).
      this.pos.set(s.x, gy + 0.03, s.z);
      this.scale.set(size * 0.55, 1, size * 0.3);
      this.mat4.compose(this.pos, this.q, this.scale);
      this.shadows.setMatrixAt(slot, this.mat4);
      // Dunkler Kontakt-Kern (Karte #31019): 1 px höher, kleiner, dunkler —
      // macht den Kontaktschatten im Closeup sichtbar (K1: 0 px bei 1280).
      this.pos.set(s.x, gy + CHEST_FINISH.contactLiftM, s.z);
      this.scale.set(size * CHEST_FINISH.contactScaleX, 1, size * CHEST_FINISH.contactScaleZ);
      this.mat4.compose(this.pos, this.q, this.scale);
      this.contact.setMatrixAt(slot, this.mat4);
      // K1 (Lane m11-render3d-chest-paletten-quantisierung): Lichtantwort als
      // HARTE Stufe (-1/0/+1) aus derselben Konvention wie vorher (Mond-Basis
      // 0,55 + Laterne nach Distanz), aber CPU-seitig pro Instanz — der Shader
      // verschiebt damit die Paletten-Rampe statt die Farbe zu multiplizieren.
      const dist = Math.hypot(s.x - this.lanternPos.x, gy + size * 0.5 - this.lanternPos.y, s.z - this.lanternPos.z);
      const lanternF = Math.max(0, 1 - dist / 12) * 0.9;
      const lightStep = Math.floor((0.55 + lanternF) * 3 + 0.5) / 3;
      const shift = lightStep < 0.75 ? -1 : lightStep > 1.05 ? 1 : 0;
      this.data.array[slot * 3] = s.closed ? 0 : 1;
      this.data.array[slot * 3 + 1] = glow;
      this.data.array[slot * 3 + 2] = shift;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.contact.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
  }
}
