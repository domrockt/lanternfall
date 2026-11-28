/**
 * M11-S2 (Karte m11-split-events K2, Plan v2.md #3): SimView final — die
 * nur-lesende Sicht der Darstellung auf die Simulation.
 *
 * Muster: `simAnchorView` (ProjectilePool.ts, m10-worldview-anchor-pools).
 * Phaser setzt `camera.worldView` AUSSCHLIESSLICH in Camera.preRender — jede
 * worldView-Lesung im Sim-Pfad sähe einen bis zu einen Render-Frame alten,
 * frame-abhängigen View und hätte RNG-Divergenz verursacht (daher ist das im
 * Sim-Pfad VERBOTEN; Guard: tests/sim-events.test.ts). Der Anker ersetzt
 * worldView durch reine Geometrie: Zentrum = SIM-Kameramitte, Weite = der
 * logische Screen (GAME_WIDTH × GAME_HEIGHT).
 *
 * Diese Datei ist PHASER-FREI (und three-frei). Die SoA-Sicht ist an den
 * S1-Kern GEBUNDEN (Lane m11-sim-view-bind K1, S1 liegt in main — Merge
 * e60e871d): `EnemyCoreArrays` wird als `Pick<EnemySoA, …>` aus
 * src/sim/state.ts abgeleitet — es gibt keine duplizierte Feldtypisierung
 * mehr. Benennt oder ändert der S1-Kern ein Feld, bricht hier der Build
 * (typstarke Bindung statt Merge-Zeit-Abgleich).
 *
 * Einheiten: Arrays führen v1-Pixel (S1-Kontrakt); Meter-Sichten ausschließlich
 * über `src/sim/units.ts` — hier wird nicht umgerechnet, nur gelesen.
 */

import type { EnemySoA } from "./state";
import { GAME_HEIGHT, GAME_WIDTH } from "../config";

/** Sichtbares Weltrechteck in Sim-Koordinaten (v1-Pixel). */
export interface SimViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Reine Anker-Funktion (testbar, keine Kamera/Phaser-Abhängigkeit). Mit `out`
 * allokationsfrei (Schreibziel in-place); ohne `out` frisches Objekt.
 *
 * Werteidentisch zu `simAnchorView` in src/systems/ProjectilePool.ts (dort
 * Phaser-seitig verdrahtet) — die S2-Form ist die phaser-freie SSOT für
 * Sim-seitige Sichtfragen; der Pool-Adapter delegiert bei Gelegenheit hierher.
 */
export function simAnchorView(
  scrollX: number,
  scrollY: number,
  cameraWidth: number,
  cameraHeight: number,
  out?: SimViewRect,
): SimViewRect {
  const r = out ?? ({ x: 0, y: 0, width: 0, height: 0 } as SimViewRect);
  r.x = scrollX + cameraWidth / 2 - GAME_WIDTH / 2;
  r.y = scrollY + cameraHeight / 2 - GAME_HEIGHT / 2;
  r.width = GAME_WIDTH;
  r.height = GAME_HEIGHT;
  return r;
}

/**
 * SimView-Vertrag des S1-Gegner-Kerns (src/sim/state.ts `EnemySoA`): flache
 * typisierte Arrays + `count` (Slots 0..count-1 sind im aktuellen
 * Stage-Durchlauf belegt). Nur LESEN — der Kern gehört der Simulation.
 *
 * Typstarke Bindung (Lane m11-sim-view-bind K1): die Feldform wird als
 * `Pick` aus `EnemySoA` ABGELEITET, nicht nachgetippt — `capacity`, `x`, `y`,
 * `vx`, `vy`, `hp`, `type`, `frame`, `facing`, `flags`, `count` sind exakt die
 * SoA-Felder. `EnemySoA` erfüllt diesen Vertrag strukturell (geprüft in
 * tests/sim-view-bind.test.ts, K3); ein struktureller Test-Fake bleibt
 * zulässig, da der Vertrag nur die gelesenen Felder kennt.
 */
export type EnemyCoreArrays = Pick<
  EnemySoA,
  | "capacity"
  | "x"
  | "y"
  | "vx"
  | "vy"
  | "hp"
  | "type"
  | "frame"
  | "facing"
  | "flags"
  | "count"
>;

/**
 * SimView: was der Renderer über die Simulation wissen darf.
 *
 * - `enemies`: nur-lesende SoA-Sicht, typstark an den S1-Kern gebunden
 *   (`EnemyCoreArrays = Pick<EnemySoA, …>`, src/sim/state.ts).
 * - `view`: Sim-Anker (logischer Screen), je Frame vom Adapter gesetzt —
 *   NIEMALS aus `camera.worldView` gelesen (Verbot, siehe Header).
 * - `tick`/`alpha`: Tick-Stempel und Interpolations-Alpha des festen Takts
 *   (S1 `SimClock.alpha`); bis der 60-Hz-Takt live geht (S3+) schreibt der
 *   Adapter den v1-Substep-Zähler — Werteänderung bleibt dem S3-Tor
 *   vorbehalten, hier ist nur der Platz im Vertrag.
 */
export class SimView {
  private readonly anchor: SimViewRect = { x: 0, y: 0, width: GAME_WIDTH, height: GAME_HEIGHT };

  /** Aktueller Tick des festen Simulationsschritts (vom Adapter gesetzt). */
  tick = 0;
  /** Interpolations-Alpha zum nächsten Tick (0..1, S1 SimClock.alpha). */
  alpha = 0;

  constructor(readonly enemies: EnemyCoreArrays) {}

  /**
   * Setzt Anker + Tick/Alpha für diesen Frame (vom Phaser-Adapter je Frame
   * aufgerufen, NACH den Sim-Schritten). Allokationsfrei (in-place).
   */
  beginFrame(
    tick: number,
    alpha: number,
    scrollX: number,
    scrollY: number,
    cameraWidth: number,
    cameraHeight: number,
  ): void {
    this.tick = tick;
    this.alpha = alpha;
    simAnchorView(scrollX, scrollY, cameraWidth, cameraHeight, this.anchor);
  }

  /** Sim-Anker (nur-lesend). Fläche = logischer Screen, Mitte = Kameramitte. */
  get view(): Readonly<SimViewRect> {
    return this.anchor;
  }

  /** Anzahl sichtbarer Gegner-Slots (0..count-1), Kapazität-geprüft. */
  get enemyCount(): number {
    return Math.min(this.enemies.count, this.enemies.capacity);
  }

  /** Ist Slot `i` im Sim-Anker sichtbar? (AABB-Test, kein Allokation) */
  enemyVisible(i: number, margin = 0): boolean {
    if (i < 0 || i >= this.enemyCount) return false;
    const e = this.enemies;
    const m = margin;
    return (
      e.x[i] >= this.anchor.x - m &&
      e.x[i] <= this.anchor.x + this.anchor.width + m &&
      e.y[i] >= this.anchor.y - m &&
      e.y[i] <= this.anchor.y + this.anchor.height + m
    );
  }
}
