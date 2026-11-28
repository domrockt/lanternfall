/**
 * M11-S1 (Karte m11-split-units K2): Fester 60-Hz-Simulationstakt (Leitfaden §5.1).
 *
 * Akkumulator-Muster: Echtzeit-dt wird aufgesammelt und in ganzzahlige,
 * feste Simulationsticks (1/60 s) umgesetzt; der Rest bleibt als Carry liegen
 * und der Renderer interpoliert später zwischen den letzten zwei Ticks
 * (`alpha`). Damit ist die Schrittfolge frame-raten-unabhängig — Voraussetzung
 * für Determinismus und für die SimView-Interpolation.
 *
 * **S1-Status: bewusst NICHT an den Lauf gedrahtet.** Der v1-Codepfad tickt mit
 * SIM_MAX_STEP = 1/20 s (Run.ts, m10-run-determinism-fix); eine Umstellung des
 * Live-Ticks wäre eine Verhaltensänderung und würde das Tor dieser Lane
 * (Determinismus bitgleich zur m11-split-K1-Baseline) brechen. Die Verdrahtung
 * passiert mit dem SimView-Adapter in S2 (Plan v2.md), wo Sim und Darstellung
 * getrennt werden und Interpolation den Taktwechsel sichtbar machen kann.
 */

/** Simulationstakt v2: 60 Ticks pro Sekunde. */
export const SIM_TICK_HZ = 60;

/** Feste Tick-Länge in Sekunden (1/60). */
export const SIM_TICK_STEP = 1 / 60;

/**
 * Obergrenze fester Ticks pro Frame (Spiral-of-death-Schutz): kann ein Frame
 * die aufgelaufene Zeit nicht abarbeiten, wird der Überschuss verworfen statt
 * die Tick-Kette unendlich nachzulaufen.
 */
export const DEFAULT_MAX_TICKS_PER_FRAME = 5;

export class SimClock {
  private acc = 0;

  constructor(
    readonly stepSeconds: number = SIM_TICK_STEP,
    readonly maxTicksPerFrame: number = DEFAULT_MAX_TICKS_PER_FRAME,
  ) {}

  /** Alle aufgesammelten Ticks verwerfen (Pause, Szenenwechsel, Hit-Stop). */
  reset(): void {
    this.acc = 0;
  }

  /**
   * Nimmt Echtzeit-dt (Sekunden, negativ wird als 0 behandelt) auf und liefert,
   * wie viele feste Ticks jetzt zu simulieren sind.
   */
  advance(dtSeconds: number): number {
    const dt = dtSeconds > 0 && Number.isFinite(dtSeconds) ? dtSeconds : 0;
    this.acc += dt;
    let ticks = 0;
    while (this.acc >= this.stepSeconds && ticks < this.maxTicksPerFrame) {
      this.acc -= this.stepSeconds;
      ticks++;
    }
    // Spiral-of-death: Cap erreicht und noch Zeit übrig → Überschuss verwerfen
    // (das Carry bleibt strikt unter einem Tick, keine Doppelzählung).
    if (ticks === this.maxTicksPerFrame && this.acc >= this.stepSeconds) {
      this.acc = 0;
    }
    return ticks;
  }

  /** Fortschritt zum nächsten Tick (0..1) — Interpolations-Alpha des Renderers. */
  get alpha(): number {
    return this.stepSeconds > 0 ? this.acc / this.stepSeconds : 0;
  }

  /** Aufgesammelter Rest in Sekunden (kleiner als ein Tick). */
  get carrySeconds(): number {
    return this.acc;
  }
}
