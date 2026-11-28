import { describe, expect, it } from "vitest";

/**
 * m11-split K3 (#14651): Phaser-Import-Guard (Plan-Regel: „Simulation importiert
 * nie three/phaser“, V2-HD2D-Leitfaden).
 *
 * Methode: reiner Import-Graph-Analyzer über die Quelldateien (import.meta.glob
 * mit ?raw — keine Node-FS-Types nötig). Sim-Scope: src/logic/**, src/sim/**
 * (S1-Vorbereitung, darf leer sein) und src/config.ts.
 *
 * Regeln je Sim-Modul:
 *   R1  kein direkter phaser/three-Import (auch kein `import type`),
 *   R2  kein transitiver phaser/ththree-Reach (Bundle zieht phaser nie über Sim),
 *   R3  kein Import aus src/scenes/** (Szenen sind Render, nie Sim-Baustein).
 *
 * Erlaubt (und im Test abgesichert): `import type` auf Render-Module ist für
 * Sim-Code ebenfalls tabu (R1 deckt das ab); reine Data-Module in src/gfx
 * (z. B. gen-enemies, textures.ts nach K3-Schnitt) sind erlaubt, solange sie
 * selbst phaser-frei bleiben — der Transitiv-Check entscheidet, nicht der Pfad.
 */

// ── Analyzer (pure, synthetic-fähig) ────────────────────────────────────────

const FROM_RE = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?[^;'"]*?from\s+["']([^"']+)["']/g;
const SIDE_EFFECT_RE = /(?:^|\n)\s*import\s+["']([^"']+)["']/g;
// Review-Fix (m11-split, reviewer-PASS-Should 1): dynamische Imports sind
// runtime-relevant und wurden vorher nicht gesehen (`await import("phaser")`
// hätte R1/R2 umgangen — genau das Muster von src/main.ts, dort legitim).
const DYNAMIC_RE = /import\s*\(\s*["']([^"']+)["']\s*\)/g;

/** Taint je bare-Specifier; Subpfade („three/src/Three.js“) zählen mit
 * (Review-Fix, reviewer-PASS-Should 2). */
function isTaint(spec: string): boolean {
  return spec === "phaser" || spec === "three" || spec.startsWith("phaser/") || spec.startsWith("three/");
}

function normalize(fromFile: string, spec: string): string {
  const parts = fromFile.split("/");
  parts.pop();
  for (const seg of spec.split("/")) {
    if (seg === "." || seg === "") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  const out = parts.join("/");
  return out.endsWith(".ts") ? out : `${out}.ts`;
}

export interface Violation {
  module: string;
  rule: "R1-direct" | "R2-transitive" | "R3-scene";
  via?: string;
}

/** Wandelt den Quelltext in die Liste (specifier, isTypeOnly). */
function importsOf(files: Record<string, string>, mod: string): { spec: string; typeOnly: boolean }[] {
  const src = files[mod] ?? "";
  const out: { spec: string; typeOnly: boolean }[] = [];
  for (const m of src.matchAll(FROM_RE)) out.push({ spec: m[2], typeOnly: Boolean(m[1]) });
  for (const m of src.matchAll(SIDE_EFFECT_RE)) out.push({ spec: m[1], typeOnly: false });
  for (const m of src.matchAll(DYNAMIC_RE)) out.push({ spec: m[1], typeOnly: false });
  return out;
}

/**
 * Prüft die Sim-Scope-Dateien gegen phaser/three-Taint (transitiv) und
 * src/scenes-Importe. `files`: Modulpfad → Quelltext.
 */
export function findSimRenderViolations(files: Record<string, string>): Violation[] {
  const mods = Object.keys(files);
  const isSim = (m: string) =>
    m.startsWith("src/logic/") || m.startsWith("src/sim/") || m === "src/config.ts";
  const isScene = (m: string) => m.startsWith("src/scenes/");

  // Taint-Menge (Subpfade via isTaint): Module, die (direkt) phaser/three
  // importieren, plus alles, was sie importiert.
  const direct: string[] = [];
  const edges = new Map<string, { to: string; typeOnly: boolean; spec: string }[]>();
  for (const m of mods) {
    const list: { to: string; typeOnly: boolean; spec: string }[] = [];
    for (const { spec, typeOnly } of importsOf(files, m)) {
      if (isTaint(spec) && !typeOnly) direct.push(m);
      if (spec.startsWith(".")) {
        const to = normalize(m, spec);
        if (files[to]) list.push({ to, typeOnly, spec });
      }
    }
    edges.set(m, list);
  }
  // reach-tainted: Vorwärts-BFS von jedem Sim-Modul; ein Befund je
  // (Modul, via)-Paar — R3 hat Vorrang vor R2 auf derselben Kante.
  const violations: Violation[] = [];
  const reported = new Set<string>();
  const report = (v: Violation) => {
    const key = `${v.module}:${v.via ?? ""}`;
    if (!reported.has(key)) {
      reported.add(key);
      violations.push(v);
    }
  };
  for (const m of mods.filter(isSim)) {
    for (const { spec, typeOnly } of importsOf(files, m)) {
      if (isTaint(spec)) {
        report({ module: m, rule: "R1-direct", via: spec });
      }
      if (spec.startsWith(".")) {
        const to = normalize(m, spec);
        if (isScene(to)) report({ module: m, rule: "R3-scene", via: to });
      }
    }
    const seen = new Set<string>([m]);
    const queue = [...(edges.get(m) ?? [])];
    while (queue.length) {
      const e = queue.shift()!;
      if (seen.has(e.to)) continue;
      seen.add(e.to);
      if (direct.includes(e.to) && !e.typeOnly) {
        report({ module: m, rule: "R2-transitive", via: e.to });
        continue; // weitere Kette nicht verfolgen, ein Befund je Kette genügt
      }
      queue.push(...(edges.get(e.to) ?? []).filter((n) => !n.typeOnly));
    }
  }
  return violations;
}

// ── Negativprobe (synthetische Graphen) ─────────────────────────────────────

describe("sim-render-guard Analyzer (Negativprobe)", () => {
  const base = { "src/logic/rng.ts": "export const x = 1;\n" };

  it("sauberer Graph: keine Verstöße", () => {
    const files = {
      ...base,
      "src/logic/enemy-frames.ts": 'import { SPRITE_FRAMES } from "./sprite-frames";\n',
      "src/logic/sprite-frames.ts": 'import { GEN_ENEMIES } from "../gfx/gen-enemies";\n',
      "src/gfx/gen-enemies.ts": "export const GEN_ENEMIES = {};\n",
    };
    expect(findSimRenderViolations(files)).toEqual([]);
  });

  it("R1: direkter phaser-Import in src/logic wird gemeldet", () => {
    const files = {
      ...base,
      "src/logic/bad.ts": 'import Phaser from "phaser";\nexport const p = Phaser;\n',
    };
    expect(findSimRenderViolations(files)).toEqual([
      { module: "src/logic/bad.ts", rule: "R1-direct", via: "phaser" },
    ]);
  });

  it("R1: auch import type auf phaser wird gemeldet", () => {
    const files = {
      ...base,
      "src/logic/bad-type.ts": 'import type { Scene } from "phaser";\n',
    };
    expect(findSimRenderViolations(files).some((v) => v.rule === "R1-direct")).toBe(true);
  });

  it("R1: dynamischer Import (await import) wird gemeldet (Review-Fix)", () => {
    const files = {
      ...base,
      "src/logic/lazy.ts": 'export async function load() { return await import("phaser"); }\n',
    };
    expect(findSimRenderViolations(files)).toEqual([
      { module: "src/logic/lazy.ts", rule: "R1-direct", via: "phaser" },
    ]);
  });

  it("R1: three-Subpfad-Specifier zählen als Taint (Review-Fix)", () => {
    const files = {
      ...base,
      "src/sim/render.ts": 'import * as THREE from "three/src/Three.js";\n',
    };
    expect(findSimRenderViolations(files)).toEqual([
      { module: "src/sim/render.ts", rule: "R1-direct", via: "three/src/Three.js" },
    ]);
  });

  it("R2: transitiver Reach über zwei Hürden wird gemeldet", () => {
    const files = {
      ...base,
      "src/logic/consumer.ts": 'import { helper } from "../gfx/pure-helper";\n',
      "src/gfx/pure-helper.ts": 'import { createX } from "./textures-build";\n',
      "src/gfx/textures-build.ts": 'import Phaser from "phaser";\n',
    };
    expect(findSimRenderViolations(files)).toEqual([
      { module: "src/logic/consumer.ts", rule: "R2-transitive", via: "src/gfx/textures-build.ts" },
    ]);
  });

  it("R2: three wird ebenfalls als Taint geahndet", () => {
    const files = {
      ...base,
      "src/sim/world.ts": 'import { Scene } from "three";\n',
    };
    expect(findSimRenderViolations(files).some((v) => v.via === "three")).toBe(true);
  });

  it("R3: Import aus src/scenes wird gemeldet", () => {
    const files = {
      ...base,
      "src/logic/leak.ts": 'import { Run } from "../scenes/Run";\n',
      "src/scenes/Run.ts": 'import Phaser from "phaser";\n',
    };
    expect(findSimRenderViolations(files)).toEqual([
      { module: "src/logic/leak.ts", rule: "R3-scene", via: "src/scenes/Run.ts" },
    ]);
  });
});

// ── Echter src-Baum ─────────────────────────────────────────────────────────

// import.meta.glob ohne vite/client-Globaltypen (würde @ts-expect-error in
// fremden ?raw-Tests brechen) — gleiche Konvention wie dort:
// @ts-expect-error – import.meta.glob existiert ohne vite/client-Typen nicht
const srcFiles = import.meta.glob("../src/**/*.{ts,tsx}", { query: "?raw", eager: true, import: "default" }) as Record<string, string>;
const modMap: Record<string, string> = {};
for (const [path, src] of Object.entries(srcFiles)) {
  modMap[path.replace(/^\.\.\//, "")] = src as string;
}

describe("sim-render-guard: echter src-Baum (m11-split K3)", () => {
  it("Sim-Scope vorhanden (Guard prüft nicht ins Leere)", () => {
    const simMods = Object.keys(modMap).filter(
      (m) => m.startsWith("src/logic/") || m === "src/config.ts",
    );
    expect(simMods.length).toBeGreaterThan(30);
  });

  it("src/logic/**, src/sim/** und src/config.ts erreichen phaser/three nie (R1/R2) und importieren nie src/scenes (R3)", () => {
    const violations = findSimRenderViolations(modMap);
    expect(violations).toEqual([]);
  });
});
