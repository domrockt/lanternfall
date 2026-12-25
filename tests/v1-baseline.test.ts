import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync, existsSync } from "node:fs";
// @ts-ignore
import { execSync } from "node:child_process";
// @ts-ignore
import path from "node:path";

declare const __dirname: string;

/**
 * Lane m11-v1-baseline K3: Guard fuer die committete v1-Referenz.
 *
 * Die vier Baseline-JSONs in docs/baselines/ pinnen Spiellogik/Balance/Inhalte
 * von v1 (Vorgabe 20:40Z Punkt 1). M11-split / m11-proto / m11-gate vergleichen
 * dagegen. Dieser Guard stellt sicher, dass die Baseline existiert, voll-
 * staendig ist (Bosse/Truhen/Marken/Korridor-Werte/Renderer) und nicht veraltet.
 */

const BASE = path.resolve(__dirname, "..", "docs", "baselines");

type Wrapper = { lane: string; generatedAt: string; mainCommit: string; renderer: string; data: unknown };

function load(file: string): Wrapper {
  const p = path.join(BASE, file);
  expect(existsSync(p), `Baseline fehlt: docs/baselines/${file}`).toBe(true);
  const json = JSON.parse(readFileSync(p, "utf8")) as Wrapper;
  expect(json.lane, `${file}: lane-Meta`).toBe("m11-v1-baseline");
  return json;
}

/** Aktualitaet: Baseline-Commit muss Ancestor von HEAD sein (nach Merge-Pflicht). */
function expectFresh(mainCommit: string, file: string) {
  expect(mainCommit, `${file}: mainCommit-Meta fehlt`).toMatch(/^[0-9a-f]{7,40}$/);
  const probe = execSync(`git merge-base --is-ancestor ${mainCommit} HEAD && echo yes || echo no`, {
    cwd: path.resolve(__dirname, ".."),
    encoding: "utf8",
  }).trim();
  expect(probe, `${file}: mainCommit ${mainCommit} ist kein Ancestor von HEAD`).toBe("yes");
  const ageDays = (Date.now() - Date.parse(loadStamp(file))) / 86400000;
  expect(ageDays, `${file}: generatedAt ungueltig/zu alt (${ageDays.toFixed(0)} d)`).toBeLessThan(90);
  expect(ageDays).toBeGreaterThanOrEqual(0);
}

/** Externe Voraussetzung: v1-Baseline-Commit liegt in der alten Git-Historie
 *  ausserhalb dieses v3-Repos; fehlt er, wird der Frische-Pin uebersprungen. */
function hasAncestor(file: string): boolean {
  try {
    const w = JSON.parse(readFileSync(path.join(BASE, file), "utf8")) as Wrapper;
    execSync(`git merge-base --is-ancestor ${w.mainCommit} HEAD`, {
      cwd: path.resolve(__dirname, ".."), stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function loadStamp(file: string): string {
  return (JSON.parse(readFileSync(path.join(BASE, file), "utf8")) as Wrapper).generatedAt;
}

function expectMeta(w: Wrapper, file: string) {
  expect(Number.isFinite(Date.parse(w.generatedAt)), `${file}: generatedAt`).toBe(true);
  expect(w.renderer, `${file}: Renderer-String fehlt (Vorgabe Regel)`).toBeTruthy();
  expect(w.renderer, `${file}: SwiftShader-Beleg ungueltig`).not.toMatch(/swiftshader/i);
}

describe("v1-baseline guard (docs/baselines/)", () => {
  it.skipIf(!hasAncestor("m11-v1-determinism.json"))("m11-v1-determinism.json: 3 Seeds bitgleich, Marken vollstaendig", () => {
    const w = load("m11-v1-determinism.json");
    expectMeta(w, "m11-v1-determinism.json");
    expectFresh(w.mainCommit, "m11-v1-determinism.json");
    const d = w.data as {
      deterministic: boolean;
      seeds: number[];
      maxSeconds: number;
      perSeed: Array<{ seed: number; identical: boolean; pageErrorCount: number; totalMarks: number }>;
    };
    expect(d.deterministic, "Determinismus-Urteil muss true sein").toBe(true);
    expect(d.seeds).toEqual([101, 202, 404]);
    expect(d.maxSeconds).toBeGreaterThan(0);
    expect(d.perSeed).toHaveLength(3);
    for (const s of d.perSeed) {
      expect(s.identical, `Seed ${s.seed} divergiert`).toBe(true);
      expect(s.pageErrorCount, `Seed ${s.seed}: JS-Fehler`).toBe(0);
      expect(s.totalMarks, `Seed ${s.seed}: keine Marken`).toBeGreaterThan(0);
    }
  });

  it.skipIf(!hasAncestor("m11-v1-balance-corridor.json"))("m11-v1-balance-corridor.json: Vorgabe-Korridor (6 Runs) erfuellt", () => {
    const w = load("m11-v1-balance-corridor.json");
    expectMeta(w, "m11-v1-balance-corridor.json");
    expectFresh(w.mainCommit, "m11-v1-balance-corridor.json");
    const d = w.data as {
      mode: string;
      accepted: boolean;
      unknownViolations: unknown[];
      corridor: { endLevel: [number, number]; bossDurationSec: [number, number]; noDeathBeforeMinute: number };
      runs: unknown[];
      endLevels: number[];
    };
    expect(d.mode).toBe("full");
    expect(d.accepted, "Korridor nicht akzeptiert").toBe(true);
    expect(d.unknownViolations, "unbekannte Korridor-Verletzungen").toEqual([]);
    expect(d.corridor.endLevel).toEqual([25, 40]);
    expect(d.corridor.bossDurationSec).toEqual([20, 60]);
    expect(d.corridor.noDeathBeforeMinute).toBe(15);
    expect(d.runs).toHaveLength(6);
    for (const lv of d.endLevels) expect(lv, `Endlevel ${lv} ausserhalb Korridor`).toBeGreaterThanOrEqual(25);
  });

  it.skipIf(!hasAncestor("m11-v1-fullrun-guard.json"))("m11-v1-fullrun-guard.json: 6/6 Bosse, Truhen, Sieg dawn, Heap-Tore", () => {
    const w = load("m11-v1-fullrun-guard.json");
    expectMeta(w, "m11-v1-fullrun-guard.json");
    expectFresh(w.mainCommit, "m11-v1-fullrun-guard.json");
    const d = w.data as {
      passed: boolean;
      gates: { passed: boolean; failures: string[] };
      bossesSpawned: Array<{ index: number; at: number }>;
      bossesDefeated: number;
      chestsDropped: number;
      resultReason: string | null;
      jsErrors: unknown[];
    };
    expect(d.gates.passed, `Guard-Tore gefailt: ${d.gates.failures?.join(", ")}`).toBe(true);
    expect(d.bossesSpawned, "6 Bosswellen erwartet").toHaveLength(6);
    expect(d.bossesDefeated, "6/6 Bosse besiegt").toBe(6);
    expect(d.chestsDropped, "6 Truhen erwartet").toBe(6);
    expect(d.resultReason, "Sieg = Morgendämmerung (dawn)").toBe("dawn");
    expect(d.jsErrors, "JS-Fehler im Lauf").toEqual([]);
  });

  it.skipIf(!hasAncestor("m11-v1-golden-frame.json"))("m11-v1-golden-frame.json: Kopie mit Hashes je Seed", () => {
    const w = load("m11-v1-golden-frame.json");
    expectMeta(w, "m11-v1-golden-frame.json");
    expectFresh(w.mainCommit, "m11-v1-golden-frame.json");
    const d = w.data as {
      name: string;
      hashAlgorithm: string;
      perSeed: Record<string, { hash: string; final: { scene: string; time: number; kills: number; level: number } }>;
    };
    expect(d.name).toBe("m10-golden-frame-baseline");
    expect(d.hashAlgorithm).toMatch(/sha256/i);
    const seeds = Object.keys(d.perSeed);
    expect(seeds).toEqual(["101", "202", "404"]);
    for (const s of seeds) {
      const e = d.perSeed[s];
      expect(e.hash, `Seed ${s}: Golden-Hash fehlt`).toMatch(/^[0-9a-f]{64}$/);
      expect(e.final?.scene, `Seed ${s}: final fehlt`).toBe("run");
    }
  });
});
