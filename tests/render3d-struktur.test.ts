/**
 * Architekturwaechter (STRUKTUR): main.ts bleibt Start+Reihenfolge (<=300 Zeilen),
 * App-Module greifen nur ueber ctx aufeinander zu, keine Kreisimporte.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore
import { readFileSync, readdirSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
// @ts-ignore
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/render3d");
const APP = path.join(ROOT, "app");
const mainSrc = readFileSync(path.join(ROOT, "main.ts"), "utf8");
const appFiles = readdirSync(APP).filter((f: string) => f.endsWith(".ts"));
const appSrc = Object.fromEntries(appFiles.map((f: string) => [f, readFileSync(path.join(APP, f), "utf8")]));

function importsOf(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) out.push(m[1]);
  return out;
}

describe("Struktur: main.ts nur Start und Reihenfolge", () => {
  it("main.ts hat hoechstens 300 Zeilen und listet die Modulreihenfolge sichtbar", () => {
    expect(mainSrc.split("\n").length).toBeLessThanOrEqual(300);
    expect(mainSrc).toContain("APP_MODULES");
    expect(mainSrc).toContain("startApp(options, APP_MODULES)");
    for (const m of ["cameraSetup", "lighting", "hud", "resolution", "world", "figures", "effects", "input"]) {
      expect(mainSrc).toContain(m);
    }
  });

  it("App-Module importieren einander nicht direkt (nur ctx/profile/shared)", () => {
    const moduleFiles = appFiles.filter((f: string) => !["context.ts", "profile.ts", "shared.ts", "boot.ts", "debugApi.ts", "loop.ts"].includes(f));
    for (const f of moduleFiles) {
      for (const imp of importsOf(appSrc[f])) {
        if (!imp.startsWith("./")) continue;
        expect(["./context", "./profile", "./shared", "./ladeBild"]).toContain(imp);
      }
    }
  });

  it("keine Kreisimporte im App-Baum", () => {
    const nodes = [...appFiles, "main.ts"];
    const edges = new Map<string, string[]>();
    for (const f of nodes) {
      const src = f === "main.ts" ? mainSrc : appSrc[f];
      const dir = f === "main.ts" ? ROOT : APP;
      const out: string[] = [];
      for (const imp of importsOf(src)) {
        if (!imp.startsWith(".")) continue;
        const target = path.resolve(dir, imp + ".ts");
        if (nodes.some((n) => path.resolve(f === "main.ts" ? ROOT : APP, n) === target)) {
          out.push(path.basename(target));
        }
      }
      edges.set(f, out);
    }
    const state = new Map<string, number>();
    const visit = (n: string): void => {
      if (state.get(n) === 1) throw new Error(`Kreisimport: ${n}`);
      if (state.get(n) === 2) return;
      state.set(n, 1);
      for (const t of edges.get(n) ?? []) visit(t);
      state.set(n, 2);
    };
    for (const n of nodes) visit(n);
    expect(true).toBe(true);
  });

  it("context.ts ist der typisierte gemeinsame Zustand (Szene, Kamera, Renderer, Uhr, Profil)", () => {
    const ctx = appSrc["context.ts"];
    expect(ctx).toContain("scene: THREE.Scene");
    expect(ctx).toContain("camera: THREE.PerspectiveCamera");
    expect(ctx).toContain("renderer: THREE.WebGLRenderer");
    expect(ctx).toContain("clock:");
    expect(ctx).toContain("profile: Profile");
    expect(appSrc["profile.ts"]).toContain("quality");
  });
});
