/**
 * tests/render3d-geroell-props.test.ts — Lane m11-assets-geroell-fuss (K3 Test-Pins).
 *
 * Pins für die beiden Geröll-Rezepte am Wandfuß der Kartenrand-Felsmauer:
 *  1. Rezept-Schema (Muster der abgenommenen Moor-Props-Rezepte): name/kind/px/
 *     finish/description, kühles Gestein ("cool grey"), ein-koerper-Klausel,
 *     Speckle-Verbot (Lehre Props-Speckle-Befund, Asset-Schmiede.md).
 *  2. Ehrlicher Tri-Eintrag: `tris` <= 1000 (Lehre Pilz-Budget-Fund: Chunk-
 *     Budget 5000 Tris, finish_detail >= 1000 ist Schmiede-Minimum) und
 *     `trisHerkunft` belegt die GLB-Accessor-Messung.
 *  3. Präsenz im Import-Pfad: je Rezept liegt im NEUESTEN Schmiede-Job-Verzeichnis
 *     (<forge>/done/<job>-<name>-/) ein <name>.glb; dessen GLB-Accessor-Tris
 *     entsprechen exakt dem Rezept-Eintrag (gleiche Zählung wie die Probe,
 *     scripts/m11-geroell-probe.mjs) und die Datei bleibt unter der Import-
 *     Warngrenze 8 MB (Muster scripts/import-props.mjs). Schmiede-Verzeichnis
 *     fehlt (CI/Export-Maschine): stiller Skip, kein rc != 0 (Muster
 *     tests/render3d-dist-assets.test.ts).
 *
 * Kein WebGL, kein Canvas — nur fs/JSON/GLB-Header-Parsing in Node.
 */
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { existsSync, readdirSync, readFileSync } from "node:fs";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { homedir } from "node:os";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RECIPES = ["geroell-steine", "geroell-platte"];
/** Hartes Rezept-Budget (Dateikopf Punkt 2). */
const GEROELL_TRIS_LIMIT = 1000;
const IMPORT_WARN_MB = 8;
const FORGE_DONE = join(homedir(), "games/.assetforge/done");

interface Rezept {
  name: string;
  kind: string;
  px: number;
  finish: number;
  description: string;
  tris: number;
  trisHerkunft: string;
}

function loadRezept(name: string): Rezept {
  return JSON.parse(readFileSync(join("assets/recipes/props", `${name}.json`), "utf8")) as Rezept;
}

/** Dreiecke aus einem GLB zählen (JSON-Chunk, Accessor-Zählung, nur mode 4) —
 *  identische Zählbasis wie scripts/m11-geroell-probe.mjs (countGlbTris). */
function countGlbTris(buf: any): number {
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // "glTF"
  let off = 12;
  let json: any = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString("utf8"));
    off += 8 + len;
  }
  let tris = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      if (prim.indices !== undefined) tris += json.accessors[prim.indices].count / 3;
      else tris += json.accessors[prim.attributes.POSITION].count / 3;
    }
  }
  return tris;
}

/** Neuestes Schmiede-Job-Verzeichnis für ein Rezept (Muster glbJobDir in
 *  scripts/m11-moor-nahband-probe.mjs / m11-geroell-probe.mjs). */
function glbJobDir(name: string): string | null {
  if (!existsSync(FORGE_DONE)) return null;
  const hits = readdirSync(FORGE_DONE).filter((d: string) => d.includes(`-${name}-`)).sort();
  return hits.at(-1) ?? null;
}

describe("Geröll-Rezepte: Schema (K3 Pin 1)", () => {
  for (const name of RECIPES) {
    it(`${name}: Feldvertrag wie die abgenommenen Moor-Props-Rezepte`, () => {
      const r = loadRezept(name);
      expect(r.name).toBe(name);
      expect(r.kind).toBe("prop");
      expect(r.px).toBe(512); // Kartenrand-Briefing: px 512
      expect(r.finish).toBeGreaterThanOrEqual(1000); // Schmiede-Minimum finish_detail
      expect(r.description.length).toBeGreaterThan(200);
      // Moor-Palette kühles Gestein (Briefing), art-director-Richtung der
      // abgenommenen Props: Facetten-Top am hellsten, ein Körper, kein Speckle.
      expect(r.description.toLowerCase()).toContain("cool grey");
      expect(r.description).toContain("one solid body");
      expect(r.description).toContain("no speckles");
    });
  }
});

describe("Geröll-Rezepte: Tri-Budget (K3 Pin 2)", () => {
  for (const name of RECIPES) {
    it(`${name}: tris <= ${GEROELL_TRIS_LIMIT} mit belegter Herkunft`, () => {
      const r = loadRezept(name);
      expect(typeof r.tris).toBe("number");
      expect(r.tris).toBeGreaterThan(0);
      expect(r.tris).toBeLessThanOrEqual(GEROELL_TRIS_LIMIT);
      expect(r.trisHerkunft).toContain("GLB");
      expect(r.trisHerkunft.length).toBeGreaterThan(20);
    });
  }
});

describe("Geröll-Rezepte: Präsenz im Import-Pfad (K3 Pin 3)", () => {
  const forgeFehlt = !existsSync(FORGE_DONE);
  it("Schmiede-Job je Rezept vorhanden, GLB-Tris = Rezept-Eintrag, < 8 MB", () => {
    if (forgeFehlt) {
      console.warn("Schmiede-Verzeichnis fehlt (CI/Export) — stiller Skip (Muster dist-assets-Test).");
      return;
    }
    for (const name of RECIPES) {
      const job = glbJobDir(name);
      expect(job, `kein Schmiede-Job für ${name} unter ${FORGE_DONE}`).toBeTruthy();
      const glb = join(FORGE_DONE, job!, `${name}.glb`);
      expect(existsSync(glb), `${glb} fehlt`).toBe(true);
      const bytes = readFileSync(glb).length;
      expect(bytes).toBeLessThan(IMPORT_WARN_MB * 1024 * 1024);
      const tris = countGlbTris(readFileSync(glb));
      expect(Math.round(tris)).toBe(loadRezept(name).tris);
    }
  });
});
