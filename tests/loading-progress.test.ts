/**
 * Lane m11-loading-progress-real K4 — Vertrags-Tests fuer den ECHTEN
 * Initialisierungs-Fortschritt des Ladescreens (v2-T3-Vorbereitung).
 *
 * Die Warmup-Tasks selbst brauchen Canvas/DOM (Repo-Muster tests/loading-warmup.test.ts)
 * — geprueft wird die reine Fortschritts-Mechanik in src/gfx/warmup.ts plus die
 * Szenen-Verdrahtung per Quelltext-Check:
 * - Task-Gewichte summieren zu GENAU 1 (Restkorrektur, kein Float-Drift),
 * - Fortschritt ist MONOTON,
 * - 1.0 wird ERST erreicht, wenn alle Tasks done sind.
 */
import { describe, expect, it, vi } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert (Repo-Muster boot-light-textures).
import { readFileSync } from "node:fs";
vi.mock("phaser", () => {
  class Container {}
  class Image {}
  class Scene {}
  return { default: { GameObjects: { Container, Image }, Scene, BlendModes: { ADD: 1 } } };
});
import {
  buildWarmupTasks,
  computeTaskWeight,
  computeTaskWeights,
  createProgressTracker,
} from "../src/gfx/warmup";

const LOADING_TS = readFileSync(new URL("../src/scenes/Loading.ts", import.meta.url), "utf8");
const BOOT_TS = readFileSync(new URL("../src/scenes/Boot.ts", import.meta.url), "utf8");

/** Task-Erzeugung braucht keine echte Szene (run-Closures werden nicht ausgefuehrt). */
const dummyScene = {} as never;

function taskLabels(): string[] {
  return buildWarmupTasks(dummyScene).map((t) => t.label);
}

describe("Task-Gewichte aus dem Texturen-Inventar (m11-loading-progress-real K4)", () => {
  it("buildWarmupTasks weist jedem Task ein Gewicht zu und die Summe ist GENAU 1", () => {
    const tasks = buildWarmupTasks(dummyScene);
    expect(tasks.length).toBeGreaterThan(30);
    const sum = tasks.reduce((a, t) => a + (t.weight ?? Number.NaN), 0);
    expect(sum).toBe(1); // Restkorrektur auf dem letzten Task — kein Float-Drift
    for (const t of tasks) {
      expect(t.weight).toBeGreaterThan(0);
      expect(t.weight).toBeLessThan(1);
    }
  });

  it("computeTaskWeights: Summe 1, Laenge passt, stabile Reihenfolge", () => {
    const labels = taskLabels();
    const weights = computeTaskWeights(labels);
    expect(weights).toHaveLength(labels.length);
    expect(weights.reduce((a, b) => a + b, 0)).toBe(1);
    // Deterministisch: zweimal berechnen liefert bitgleich dieselben Gewichte.
    expect(computeTaskWeights(labels)).toEqual(weights);
  });

  it("Gewichte folgen dem Inventar: schwere Bloecke > Glyphen-Chunk, Summe der 32 Glyphen-Chunks ist der groesste Block-Anteil-Bloecke-Mix", () => {
    const labels = taskLabels();
    const weights = computeTaskWeights(labels);
    const byLabel = new Map<string, number>();
    labels.forEach((l, i) => byLabel.set(l, weights[i]));
    // chars (24 SPRITE_GRIDS + Char-Frames) muss ein einzelner Glyphen-Chunk schlagen:
    expect(byLabel.get("chars")!).toBeGreaterThan(byLabel.get("glyphs-c0")!);
    // gpu-warmup (alle Texturen) ebenfalls:
    expect(byLabel.get("gpu-warmup")!).toBeGreaterThan(byLabel.get("glyphs-c0")!);
    // Die 32 Glyphen-Chunks zusammen duerfen NICHT mehr als 30 % des Balkens stellen
    // (vorher: uniform 32/53 = 60 %).
    const glyphChunkSum = labels
      .map((l, i) => (l.startsWith("glyphs-c") ? weights[i] : 0))
      .reduce((a, b) => a + b, 0);
    expect(glyphChunkSum).toBeLessThan(0.3);
  });

  it("computeTaskWeight: unbekannte Labels bekommen das Basis-Gewicht", () => {
    expect(computeTaskWeight("irgendwas", {
      spriteGrids: 0, genUi: 0, genProps: 0, genTitle: 0, glyphs: 0, paletteColors: 0,
    })).toBe(2);
  });
});

describe("Fortschritts-Tracker (m11-loading-progress-real K4)", () => {
  it("ist monoton und erreicht 1.0 ERST wenn alle Tasks done sind", () => {
    const labels = taskLabels();
    const weights = computeTaskWeights(labels);
    const tracker = createProgressTracker(weights);
    let prev = tracker.value;
    expect(prev).toBe(0);

    for (let i = 0; i < labels.length; i++) {
      // Task-Zwischenstaende (frac 0, 0.5, 1) — Monotonie in jedem Schritt:
      for (const frac of [0, 0.5, 1]) {
        const v = tracker.onTaskProgress(i, frac);
        expect(v).toBeGreaterThanOrEqual(prev);
        expect(v).toBeLessThanOrEqual(1);
        prev = v;
      }
      if (i < labels.length - 1) {
        // Solange ein Task fehlt, DARF der Balken nicht bei 1.0 stehen:
        expect(tracker.value).toBeLessThan(1);
      }
    }
    // Genau nach dem letzten done-Task: exakt 1.0.
    expect(tracker.value).toBe(1);
  });

  it("ein Task kann nicht mehr melden, als sein Gewicht hergibt (frac wird geklemmt)", () => {
    const tracker = createProgressTracker([0.5, 0.5]);
    // frac > 1 und < 0 wird geklemmt; Task 2 kann Task 1 nicht vorwegnehmen:
    expect(tracker.onTaskProgress(1, 1)).toBeLessThan(1);
    expect(tracker.onTaskProgress(0, -5)).toBe(tracker.value); // Monoton, keine Rueckwaertsbewegung
    expect(tracker.onTaskProgress(0, 1)).toBe(1); // BEIDE Tasks done => exakt 1
    expect(tracker.onTaskProgress(1, 1)).toBe(1);
    // Ausserhalb des Bereichs: wert bleibt unberuehrt.
    expect(tracker.onTaskProgress(7, 1)).toBe(tracker.value);
    expect(tracker.onTaskProgress(-1, 1)).toBe(tracker.value);
  });

  it("Progress-Callbacks sind an buildWarmupTasks verdrahtet (gpu-warmup meldet pro Textur)", () => {
    const seen: Array<{ frac: number; label: string }> = [];
    const tasks = buildWarmupTasks(dummyScene, (frac, label) => seen.push({ frac, label }));
    // progress-Callbacks existieren an allen Tasks:
    for (const t of tasks) expect(typeof t.progress).toBe("function");
    // gpu-warmup-Task meldet echten Zwischenfortschritt (steigende fracs):
    const gpu = tasks.find((t) => t.label === "gpu-warmup")!;
    const fakeScene = {
      textures: { getTextureKeys: () => ["a", "b", "__DEFAULT", "c"] },
      add: { image: () => ({ setAlpha: () => ({ setDepth: () => ({}), ...{} }) }) },
    } as never;
    gpu.run(fakeScene);
    const gpuReports = seen.filter((r) => r.label === "gpu-warmup").map((r) => r.frac);
    expect(gpuReports).toEqual([1 / 3, 2 / 3, 1]); // __DEFAULT/__MISSING uebersprungen
    for (let i = 1; i < gpuReports.length; i++) expect(gpuReports[i]).toBeGreaterThan(gpuReports[i - 1]);
  });

  it("runChunk-Berichtsmuster (Regression zu Reviewer-FAIL R1): done-Bericht VOR idx++", () => {
    const labels = taskLabels();
    const weights = computeTaskWeights(labels);
    const gpuIdx = labels.indexOf("gpu-warmup");

    // Gefixtes runChunk-Muster: task.run() meldet ggf. Zwischenfrac (gpu-warmup 0.5),
    // DANN done-Bericht an Position idx, DANN idx++. Endstand MUSS exakt 1.0 sein und
    // der gpu-Zwischenfrac MUSS zaehlen (fracs[gpu] ist beim done-Bericht noch 0.5).
    const fixed = createProgressTracker(weights);
    for (let idx = 0; idx < labels.length; idx++) {
      if (idx === gpuIdx) fixed.onTaskProgress(idx, 0.5);
      fixed.onTaskProgress(idx, 1);
      if (idx < labels.length - 1) expect(fixed.value).toBeLessThan(1);
    }
    expect(fixed.value).toBe(1);

    // Gegenprobe: das BUGIGE alte Muster (Bericht NACH dem Inkrement — Task 0 wird
    // nie gemeldet, letzter Bericht geht ins Leere) erreicht 1.0 NICHT:
    const buggy = createProgressTracker(weights);
    for (let idx = 0; idx < labels.length; idx++) buggy.onTaskProgress(idx + 1, 1);
    expect(buggy.value).toBeLessThan(1);

    // Quelltext-Reihenfolge abgesichert: Bericht vor dem Inkrement.
    expect(LOADING_TS).toMatch(/onTaskProgress\(this\.idx, 1\)\);\s*\}\s*this\.idx\+\+;/);
  });

  it("renderChromeProgress raeumt die Balken-Grafik vor dem Fill (Reviewer-N1)", () => {
    expect(LOADING_TS).toMatch(/renderChromeProgress[\s\S]*?barFill\.clear\(\)/);
  });
});

describe("Szenen-Verdrahtung (Quelltext-Check, Repo-Muster loading-warmup)", () => {
  it("Loading-Szene nutzt den gewichteten Tracker + gemeinsamen Progress-Renderer", () => {
    expect(LOADING_TS).toContain("createProgressTracker");
    expect(LOADING_TS).toContain("renderChromeProgress");
    expect(LOADING_TS).not.toContain("this.idx / this.tasks.length"); // uniformer Fortschritt entfallen
  });

  it("Boot-Vor-Phase folgt dem echten WAV-Loader-Progress", () => {
    expect(BOOT_TS).toContain("Phaser.Loader.Events.PROGRESS");
    expect(BOOT_TS).toContain("renderChromeProgress");
  });
});
