/**
 * tests/render3d-worldfield-water.test.ts — Lane m11-render3d-worldfield-water-anim (K3).
 *
 * Pinnt die Übernahme der WaterSurface-Wellen-/Schaum-Terme in das ECHTE
 * Spielwasser (src/render3d/worldfield.ts, WATER_FRAG):
 *  - Frequenz-Pins JS/GLSL: die GLSL-Konstanten in worldfield.ts müssen exakt
 *    denen in water.ts entsprechen (waveRawAt/waveBand als JS-Spiegel, Quell-Scan
 *    beider Dateien — worldfield.ts trägt KEIN Duplikat der Konstanten).
 *  - Schaum-Kante: foamDyn atmet mit der Wellenphase — Konstanten werden aus
 *    water.ts IMPORTIERT und per Template injiziert (Drift-Guard: kein Literal).
 *  - Determinismus: feste Sample-Punkte, 2× „Frame" bitgleich (kein Zufall,
 *    t ist Eingabe).
 *  - Keine Frame-Allokationen: WorldField.update() reallociert nichts.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";

import * as THREE from "three";
import { FOAM_BREATH, FOAM_BREATH_BASE, foamDynamicAt, waveBand, waveRawAt } from "../src/render3d/water";
import { WorldField } from "../src/render3d/worldfield";

const WF = readFileSync(new URL("../src/render3d/worldfield.ts", import.meta.url), "utf8");
const WATER = readFileSync(new URL("../src/render3d/water.ts", import.meta.url), "utf8");

// Die 6 Wellen-Zeilen der Interferenz-Lage — in water.ts (WATER_FRAG, geprüfter
// Stand der water-look/-anim-Lanes) und worldfield.ts (WATER_FRAG, diese Lane)
// müssen sie ZEICHENGLEICH stehen (JS-Spiegel waveRawAt/waveBand pinnt zusätzlich
// die Werte unten). Damit trifft jede Frequenz-Änderung IMMER beide Shader.
// Die 7. Zeile (Band) ist seit water-zielbild K2 ABSICHTlich divergiert: water.ts
// dämpft das Band (bandRaw → Dämpfung × macro2), worldfield.ts bleibt beim Toon-
// Knips (AC der water-zielbild-Lane: KEIN Edit an worldfield.ts). Beide Band-
// Varianten werden unten separat gepinnt — die frequenztragenden Schwellen
// (0.45/−0.3, Stufen 1.14/1.0/0.87) bleiben in BEIDEN Dateien gepinnt.
const WAVE_LINES = [
  "float s1 = vWorld.x * 1.1 + vWorld.z * 1.6 + sin(vWorld.x * 0.13 + vWorld.z * 0.09) * 2.2;",
  "float w1 = sin(s1 + uTime * 1.4);",
  "float w2 = sin(vWorld.x * 1.9 - vWorld.z * 1.5 + uTime * 1.0 + 1.7);",
  "float w3 = sin(vWorld.x * 0.7 + vWorld.z * 0.5 - uTime * 0.6 + 4.2);",
  "float w4 = sin(vWorld.x * 0.23 + vWorld.z * 0.31 - uTime * 0.35);",
  "float wave = w1 * 0.45 + w2 * 0.27 + w3 * 0.18 + w4 * 0.25;",
];

describe("render3d worldfield water — Frequenz-Pins JS/GLSL (K3)", () => {
  it.each(WAVE_LINES)("worldfield WATER_FRAG und water WATER_FRAG tragen zeichengleich: %s", (line) => {
    expect(WF).toContain(line); // worldfield (echtes Spielwasser)
    expect(WATER).toContain(line); // WaterSurface (geprüfter Probe-Stand)
  });

  // Band-Zeilen sind seit water-zielbild K2 absichtlich divergiert (siehe
  // Kommentar über WAVE_LINES); die frequenztragenden Schwellen/Stufen pinnt
  // JEDE Variante — eine Schwellen-/Stufen-Änderung trifft so weiterhin beide Shader.
  it("worldfield behält den Toon-Band-Knips, water trägt dieselben Schwellen in bandRaw (water-zielbild K2)", () => {
    expect(WF).toContain("float band = wave > 0.45 ? 1.14 : (wave > -0.3 ? 1.0 : 0.87);");
    expect(WATER).toContain("float bandRaw = wave > 0.45 ? 1.14 : (wave > -0.3 ? 1.0 : 0.87);");
    expect(WATER).toContain("float band = (1.0 + (bandRaw - 1.0) * 0.55) * (0.92 + 0.16 * macro2);");
  });

  it("JS-Spiegel waveRawAt ist bitgleich gepinnt (feste Sample-Punkte, Referenz via node toPrecision(14))", () => {
    expect(waveRawAt(3, 4, 0.0)).toBeCloseTo(0.22184061720019, 12);
    expect(waveRawAt(3, 4, 1.0)).toBeCloseTo(0.62518759540305, 12);
    expect(waveRawAt(10, 1, 0.0)).toBeCloseTo(0.44667742514245, 12);
    expect(waveRawAt(10, 1, 1.0)).toBeCloseTo(0.079155955420097, 12);
  });

  it("JS-Spiegel waveBand knipst in die 3 Toon-Stufen 1.14/1.0/0.87 (Wander-Beweis: t ändert die Stufe)", () => {
    expect(waveBand(3, 4, 1.0)).toBe(1.14); // Kamm
    expect(waveBand(3, 4, 0.0)).toBe(1.0);
    for (let t = 0; t <= 2; t += 0.25) {
      for (const [wx, wz] of [[3, 4], [10, 1], [48, 48]]) {
        expect([1.14, 1.0, 0.87]).toContain(waveBand(wx, wz, t));
      }
    }
  });

  it("worldfield.ts dupliziert die Wellen-Konstanten NICHT außerhalb des paritätischen WATER_FRAG", () => {
    // Drift-Schutz: die alten worldfield-Frequenzen (0.6/0.8, 1.16/0.86,
    // Thresholds 0.4/−0.25) dürfen nicht überleben.
    expect(WF).not.toMatch(/float s1 = vWorld\.x \* 0\.6 \+ vWorld\.z \* 0\.8/);
    expect(WF).not.toMatch(/wave > 0\.4 \? 1\.16/);
    expect(WF).not.toMatch(/wave > -0\.25 \? 1\.0 : 0\.86/);
  });
});

describe("render3d worldfield water — atmende Schaum-Kante (K3)", () => {
  it("worldfield.ts importiert die Atem-Konstanten aus water.ts (kein Drift-Duplikat)", () => {
    expect(WF).toMatch(/import \{ FOAM_BREATH, FOAM_BREATH_BASE \} from "\.\/water"/);
    // Injection im WATER_FRAG: foamDyn über Template aus den importierten Konstanten.
    expect(WF).toMatch(
      new RegExp(
        `foamDyn = clamp\\(shoreEdge \\* \\(\\$\\{FOAM_BREATH_BASE\\.toFixed\\(2\\)\\} \\+ \\$\\{FOAM_BREATH\\.toFixed\\(2\\)\\} \\* wave\\), 0\\.0, 1\\.0\\)`,
      ),
    );
  });

  it("Drift-Guard: keine numerischen Atem-Literale im worldfield-Quelltext", () => {
    expect(WF).not.toMatch(/shoreEdge \* \(0\./); // Konstante NUR per Injection
    expect(WF).not.toMatch(/\+ 0\.3 \* wave/);
  });

  it("foamDynamicAt (water.ts) bleibt gepinnt: Kamm 1.08→1, Tal 0.48, Konstanten 0.78/0.3", () => {
    expect(FOAM_BREATH_BASE).toBe(0.78);
    expect(FOAM_BREATH).toBe(0.3);
    expect(foamDynamicAt(1, 1)).toBeCloseTo(1, 12);
    expect(foamDynamicAt(1, -1)).toBeCloseTo(0.48, 12);
  });

  it("Ufer-Saum bleibt lesbar: rim-Band (−0.10…−0.01) atmet, wird aber nie gelöscht", () => {
    // rim = smoothstep(-0.10,-0.01,h) * foamDyn: selbst im Tal (wave = −1) bleibt
    // foamDyn = 0.48 * shoreEdge > 0 — die Uferlinie ist bei jeder Phase da.
    const shoreEdge = 0.9; // Band-Innenrand
    expect(foamDynamicAt(shoreEdge, -1)).toBeGreaterThan(0.4);
    expect(foamDynamicAt(shoreEdge, 1)).toBeLessThanOrEqual(1);
  });
});

describe("render3d worldfield water — Determinismus (K3)", () => {
  it("2× Frame (festes t, 16×16-Raster) bitgleich: gleiche Eingaben ⇒ gleiche Bänder", () => {
    const frame = (t: number) => {
      const out: number[] = [];
      for (let x = 0; x < 16; x++) {
        for (let z = 0; z < 16; z++) {
          out.push(waveBand(x * 6 + 0.5, z * 6 + 0.5, t), foamDynamicAt(0.8, waveRawAt(x * 6 + 0.5, z * 6 + 0.5, t)));
        }
      }
      return out;
    };
    expect(frame(3.75)).toEqual(frame(3.75)); // bitgleich (toEqual: exakt)
  });

  it("Anim-Beweis auf JS-Seite: festes (x,z), t wandert ⇒ Rawwert ändert sich", () => {
    expect(waveRawAt(5.5, 2.5, 0.0)).not.toBeCloseTo(waveRawAt(5.5, 2.5, 1.0), 3);
  });
});

describe("render3d worldfield water — keine Frame-Allokationen (K3)", () => {
  it("update() reallociert nichts: Uniform-Objekte, Meshes und Geometrie-Attribute bleiben dieselben Referenzen", () => {
    const world = new WorldField(null);
    const meshes = world.group.children as unknown as THREE.Mesh[];
    const before = meshes.map((m) => ({
      mesh: m,
      geo: m.geometry,
      mat: m.material,
      pos: m.geometry.getAttribute("position"),
    }));
    const camPos = new THREE.Vector3(48, 3, 48);
    const lantern = new THREE.Vector3(50, 1.7, 50);
    const camRef = world.mood.uCamPos.value; // Referenz VOR den Updates
    for (let k = 0; k < 5; k++) world.update(camPos, lantern, k * 0.4);
    const after = meshes.map((m) => ({
      mesh: m,
      geo: m.geometry,
      mat: m.material,
      pos: m.geometry.getAttribute("position"),
    }));
    for (let i = 0; i < before.length; i++) {
      expect(after[i].mesh).toBe(before[i].mesh);
      expect(after[i].geo).toBe(before[i].geo);
      expect(after[i].mat).toBe(before[i].mat);
      expect(after[i].pos).toBe(before[i].pos); // dasselbe Attribut-Objekt
    }
    // Geteilte Mood-Uniforms: dieselben Vector3-Objekte, nur Werte kopiert.
    expect(world.mood.uCamPos.value).toBe(camRef); // dasselbe Objekt → keine Re-Allokation
    expect(world.mood.uCamPos.value.x).toBe(48);
    expect(world.mood.uLanternPos.value.z).toBe(50);
    expect(world.mood.uTime.value).toBe(1.6);
  });
});
