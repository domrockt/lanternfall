import { describe, it, expect } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync, existsSync } from "node:fs";
import {
  WEAPON_VFX_SPRITE_MOD,
  WEAPON_VFX_SPRITE_UNLIT,
  weaponVfxSpriteModColor,
  WEAPON_VFX_SPRITES,
  weaponVfxSpriteSet,
} from "../src/render3d/weaponsVfx";

/**
 * m11-render3d-weapon-storm-sprite (K3) — Vertrag für den Blitz als FORM:
 *
 * Der Vorlane m11-render3d-weapon-storm-farbe hat belegt, dass der Modulator-
 * Hebel (mixT/gain) gesättigt ist (Kern:Bone 1,21; b−r −11,77). Diese Lane
 * zieht den belegten Form-Hebel: neu gebackene kalte Blitz-Sprites + ein
 * unlit-additiver Sprite-Pfad, der die Sprite-RGB (nicht die dunkle fog-
 * Planfarbe) addiert.
 *
 * (a) SPRITE-FORM: 4 storm-blitz-Frames + einschlag, 128×128 RGBA, hoher
 *     kalter Kern (Luma >= 200, b−r >= +30), wenige Töne (<= 10), Blitz-
 *     Silhouette (Deckung 10–30 %, Zeilenbreite median < 45 px) statt
 *     Voll-Glow-Scheibe.
 * (b) MOD-PIN: storm mixT <= 0.25 / gain >= 1.5 bleibt (Neutralstand der
 *     Vorlane), alle anderen Mods bitgleich. Unlit-Gain für storm ist kalt
 *     (b > g > r) und > 1 (Kompensation der Intensitäts-/LOD-Dämpfung).
 * (c) NACHHER-MESSUNG (Probe-JSON, 2 Seeds): G3 Kern:Bone >= 1,25,
 *     G4 Kern b−r >= +30 (Region UND isolierter Blitz), G5 Diff-Maske
 *     >= 25/255, 0 JS-Fehler, >= 2 Gegner im Bild, Determinismus.
 * (d) VORHER ist belegt (gleiche Metrik, alter Stand): Ratio < 1,25 und
 *     Kern b−r negativ — der Nachher-Gewinn ist die Form, keine Messstreuung.
 *
 * WICHTIG: Die Assertions sind der Karten-Vertrag, nicht das Ist-Verhalten.
 * Schlägt (c) fehl, ist der Form-Hebel zu schwach — Test NICHT anpassen.
 * Belege: ~/games/.evidence/m11-render3d-weapon-storm-sprite/
 */

const HOME = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
  .process?.env?.HOME ?? "/home/ai";
const EVIDENCE = `${HOME}/games/.evidence/m11-render3d-weapon-storm-sprite`;
// Vitest startet im Repo-Root (package.json-Skript); Sprite-Pfade relativ dazu.
const REPO = (globalThis as unknown as { process?: { cwd?: () => string } }).process?.cwd?.() ?? ".";

interface ProbeJson {
  tag: string;
  seed: number;
  measures: {
    bone: { luma: number; bR: number };
    storm: {
      core: { luma: number; bR: number; rgb: number[] };
      coreIsolated: { luma: number; bR: number; rgb: number[] };
      diffMask: { meanChannelDist: number; px: number };
    };
    ratio: number;
  };
  determinism: { run1: number[]; run2: number[]; equal: boolean };
  spriteMetrics: {
    frames: Array<{ f: number; coverage: number; coreLuma: number; coreBR: number; tones: number; rowWidthMedian: number; rowWidthMax: number }>;
    allTile128: boolean;
    coreLumaMin: number;
    coreBRMin: number;
    maxTones: number;
  };
  enemies: { inFrame: number; nearFx: number; total: number };
  rendererValid: boolean;
  gates: Record<string, { pass: boolean }>;
  pass: boolean;
  errors: string[];
}

function probe(name: string): ProbeJson {
  const p = `${EVIDENCE}/${name}`;
  if (!existsSync(p)) throw new Error(`Beleg fehlt: ${p} (Probe zuerst laufen lassen)`);
  return JSON.parse(readFileSync(p, "utf8")) as ProbeJson;
}

/** PNG-IHDR (Breite/Höhe/Farbtyp) ohne vollen Decode. */
function pngHeader(relPath: string): { w: number; h: number; colorType: number; bitDepth: number } {
  const b = readFileSync(`${REPO}/${relPath}`);
  expect(b.readUInt32BE(0), `${relPath} PNG-Signatur`).toBe(0x89504e47);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bitDepth: b[24], colorType: b[25] };
}

describe("(a) storm-Blitz-Sprite: Form (kalt, hart, Zickzack) statt Glow-Scheibe", () => {
  const frames = ["f0", "f1", "f2", "f3"];
  for (const f of frames) {
    it(`storm-blitz-${f}: 128x128 RGBA8`, () => {
      const h = pngHeader(`public/v2/fx/storm-blitz-${f}.png`);
      expect(h.w).toBe(128);
      expect(h.h).toBe(128);
      expect(h.bitDepth).toBe(8);
      expect(h.colorType).toBe(6);
    });
  }
  it("storm-einschlag-f0: 128x128 RGBA8", () => {
    const h = pngHeader("public/v2/fx/storm-einschlag-f0.png");
    expect(h.w).toBe(128);
    expect(h.h).toBe(128);
    expect(h.colorType).toBe(6);
  });

  it("Sprite-Set bleibt 4 Frames (Bindung unverändert)", () => {
    const set = weaponVfxSpriteSet("storm");
    expect(set).toEqual({ base: "storm-blitz", frames: 4 });
    expect(WEAPON_VFX_SPRITES.storm).toEqual({ base: "storm-blitz", frames: 4 });
  });

  it("harter KERN ist kalt (Probe-spriteMetrics: Luma >= 200, b−r >= +30, <= 10 Toene)", () => {
    const p = probe("probe-nachher-seed90211.json");
    const sm = p.spriteMetrics;
    expect(sm.allTile128).toBe(true);
    expect(sm.coreLumaMin).toBeGreaterThanOrEqual(200);
    expect(sm.coreBRMin).toBeGreaterThanOrEqual(30);
    expect(sm.maxTones).toBeLessThanOrEqual(10);
    for (const f of sm.frames) {
      // Zickzack-/Ast-Silhouette statt Voll-Scheibe: schmale Zeilen, moderate Deckung.
      expect(f.coverage, `f${f.f} coverage`).toBeGreaterThanOrEqual(0.1);
      expect(f.coverage, `f${f.f} coverage`).toBeLessThanOrEqual(0.3);
      expect(f.rowWidthMedian, `f${f.f} rowWidthMedian`).toBeLessThan(45);
    }
  });
});

describe("(b) Modulator-Pin + unlit-additiver Pass", () => {
  it("storm-Neutralstand: mixT <= 0.25, gain >= 1.5 (Vorlane-Stand erhalten)", () => {
    const storm = WEAPON_VFX_SPRITE_MOD.storm;
    expect(storm.mixT).toBeLessThanOrEqual(0.25);
    expect(storm.gain).toBeGreaterThanOrEqual(1.5);
    expect(storm.mixWith).toBe(9);
    expect(storm.sat).toBe(1.5);
  });

  it("alle anderen Mods bitgleich (kein Drift ausserhalb storm)", () => {
    expect(WEAPON_VFX_SPRITE_MOD.flail).toEqual({ sat: 1.1, gain: 0.55 });
    expect(WEAPON_VFX_SPRITE_MOD.frost).toEqual({ sat: 1.6, gain: 1.05 });
    expect(WEAPON_VFX_SPRITE_MOD.thunder_seal).toEqual({ sat: 1.6, gain: 0.7 });
    expect(WEAPON_VFX_SPRITE_MOD.soul_beacon).toEqual({ sat: 2.1, gain: 0.75 });
    expect(WEAPON_VFX_SPRITE_MOD.wrath_pendulum).toEqual({ sat: 1.3, gain: 1.1 });
    expect(WEAPON_VFX_SPRITE_MOD.thorn_storm).toEqual({ sat: 1.3, gain: 1.1 });
    expect(Object.keys(WEAPON_VFX_SPRITE_MOD).sort()).toEqual(
      ["flail", "frost", "soul_beacon", "storm", "thorn_storm", "thunder_seal", "wrath_pendulum"],
    );
  });

  it("unlit-Gain storm: kalt (b > g > r), Gain > 1 (nur storm)", () => {
    const g = WEAPON_VFX_SPRITE_UNLIT.storm;
    expect(g).toBeDefined();
    expect(g![2]).toBeGreaterThan(g![1]);
    expect(g![1]).toBeGreaterThan(g![0]);
    expect(Math.max(...g!)).toBeGreaterThan(1);
    expect(Object.keys(WEAPON_VFX_SPRITE_UNLIT)).toEqual(["storm"]);
  });

  it("weaponVfxSpriteModColor(storm) liefert den kalten Unlit-Gain, nicht die fog-Planfarbe", () => {
    const out: [number, number, number] = [0, 0, 0];
    const gain = weaponVfxSpriteModColor("storm", 0.31, 0.37, 0.43, out);
    expect(gain).toBeGreaterThan(1);
    expect(out[2]).toBeGreaterThan(out[1]);
    expect(out[1]).toBeGreaterThan(out[0]);
    // kühler als die fog-Planfarbe (b−r 0,12) und deutlich heller als sie.
    expect(out[2] - out[0]).toBeGreaterThan(0.43 - 0.31);
    expect(out[1]).toBeGreaterThan(0.43);
  });
});

describe("(c) Nachher-Messung im Spielbild (2 Seeds, 640x360)", () => {
  for (const [name, seed] of [
    ["probe-nachher-seed90211.json", 90211],
    ["probe-nachher-seed31337.json", 31337],
  ] as const) {
    const p = probe(name);
    it(`Seed ${seed}: G3 Kern:Bone >= 1,25`, () => {
      expect(p.seed).toBe(seed);
      expect(p.measures.bone.luma).toBeGreaterThan(0);
      expect(p.measures.ratio).toBeGreaterThanOrEqual(1.25);
      expect(p.measures.storm.core.luma / p.measures.bone.luma).toBeGreaterThanOrEqual(1.25);
    });
    it(`Seed ${seed}: G4 Kern b−r >= +30 (Region und isolierter Blitz)`, () => {
      expect(p.measures.storm.core.bR).toBeGreaterThanOrEqual(30);
      expect(p.measures.storm.coreIsolated.bR).toBeGreaterThanOrEqual(30);
    });
    it(`Seed ${seed}: G5 Diff-Maske >= 25/255`, () => {
      expect(p.measures.storm.diffMask.meanChannelDist).toBeGreaterThanOrEqual(25);
      expect(p.measures.storm.diffMask.px).toBeGreaterThan(0);
    });
    it(`Seed ${seed}: >= 2 Gegner im Bild, Renderer gueltig, 0 JS-Fehler, Determinismus`, () => {
      expect(p.enemies.inFrame).toBeGreaterThanOrEqual(2);
      expect(p.rendererValid).toBe(true);
      expect(p.errors).toEqual([]);
      expect(p.determinism.equal).toBe(true);
      expect(p.determinism.run2).toEqual(p.determinism.run1);
      expect(p.pass).toBe(true);
    });
  }
});

describe("(d) Vorher ist belegt: der Gewinn kommt aus der Form", () => {
  for (const [name, seed] of [
    ["probe-vorher-seed90211.json", 90211],
    ["probe-vorher-seed31337.json", 31337],
  ] as const) {
    it(`Seed ${seed}: alter Stand Ratio < 1,25 und Kern b−r negativ`, () => {
      const p = probe(name);
      expect(p.seed).toBe(seed);
      expect(p.measures.ratio).toBeLessThan(1.25);
      expect(p.measures.storm.core.bR).toBeLessThan(0);
    });
  }

  it("Nachher-Ratio liegt ueber Vorher in allen Seeds", () => {
    const pairs = [
      ["probe-vorher-seed90211.json", "probe-nachher-seed90211.json"],
      ["probe-vorher-seed31337.json", "probe-nachher-seed31337.json"],
    ] as const;
    for (const [v, n] of pairs) {
      expect(probe(n).measures.ratio).toBeGreaterThan(probe(v).measures.ratio);
    }
  });
});
