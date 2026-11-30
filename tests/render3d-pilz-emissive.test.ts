/**
 * Lane m11-render3d-pilz-emissive — Tests (K3).
 *
 * Grafik-Todo 1.4 „Leuchtpilze türkis, in Gruppen, mit Licht“: die
 * Vorgänger-Lane m11-render3d-leuchtpilz-glow hat die Pin-Ziele gesetzt
 * (PROP_PILZ_EMISSIVE in der gepinnten türkis-Familie Hue 165–200°,
 * Intensität 0.9 — aus der gemergten Lane m11-render3d-tuerkis-korridor K1)
 * und die Anhebung ohne sichtbaren Pilz im Frame als Blind-Tuning verworfen.
 * Nach m11-render3d-pilz-tris-budget (Kategorie-Kontingent, Pilze sichtbar)
 * ist der Hebel messbar — diese Lane belegt Emissive-Stand + Verdrahtung.
 *
 * Pins hier sind FARB-/Verdrahtungs-Pins gegen die leuchtpilz-glow-Testziele;
 * die bestehenden Pins in tests/render3d-leuchtpilz-glow.test.ts (Sichtband,
 * Kamera-Konstanten, Familie) bleiben unangetastet und müssen grün bleiben.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs bereit.
import { readFileSync } from "node:fs";
import {
  PROP_PILZ_EMISSIVE,
  PROP_PILZ_EMISSIVE_INTENSITY,
  PROP_ZIEL_PILZ_HUT,
  propZielTyp,
  zielEmissive,
  zielEmissiveIntensity,
} from "../src/render3d/props";

/** HSV-Hue (0–360) aus 0xRRGGBB — Spiegel der gepinnten Probe-Definition. */
function hueDeg(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  if (max === r) return (((g - b) / d) * 60 + 360) % 360;
  if (max === g) return ((b - r) / d) * 60 + 120;
  return ((r - g) / d) * 60 + 240;
}

/** Sättigung (0–1) aus 0xRRGGBB — gepinnt sat ≥ 0.25 (türkis-Definition). */
function satOf(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

const gltfSrc = readFileSync(new URL("../src/render3d/propsGltf.ts", import.meta.url), "utf8");
const propsSrc = readFileSync(new URL("../src/render3d/props.ts", import.meta.url), "utf8");

describe("m11-render3d-pilz-emissive — Emissive-Pins gegen leuchtpilz-glow-Testziele", () => {
  it("PROP_PILZ_EMISSIVE liegt in der gepinnten türkis-Familie (Hue 165–200°, sat ≥ 0.25)", () => {
    // Pin-Ziel der Lane m11-render3d-leuchtpilz-glow (K2): 0x59ffe6 (korridor K1),
    // wispTint-AN-Familie (WISP_TINT_ON Hue 171–173°). Keine Verschiebung ohne
    // sichtbaren Nah-Shot-Beleg (Blind-Tuning-Regel).
    expect(hueDeg(PROP_PILZ_EMISSIVE)).toBeGreaterThanOrEqual(165);
    expect(hueDeg(PROP_PILZ_EMISSIVE)).toBeLessThanOrEqual(200);
    expect(satOf(PROP_PILZ_EMISSIVE)).toBeGreaterThanOrEqual(0.25);
  });

  it("PROP_PILZ_EMISSIVE_INTENSITY bleibt auf dem gemergten Stand 0.9 (unter verworfenem 1.2-Kleckswert)", () => {
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBe(0.9);
    expect(PROP_PILZ_EMISSIVE_INTENSITY).toBeLessThan(1.2);
  });

  it("Hut-Multiplikator PROP_ZIEL_PILZ_HUT bleibt in derselben türkis-Familie", () => {
    expect(hueDeg(PROP_ZIEL_PILZ_HUT)).toBeGreaterThanOrEqual(165);
    expect(hueDeg(PROP_ZIEL_PILZ_HUT)).toBeLessThanOrEqual(200);
  });

  it("zielEmissive/zielEmissiveIntensity: NUR Pilz leuchtet — Stein/Holz/ohne Typ emissive 0, Intensität 1", () => {
    expect(zielEmissive("pilz")).toBe(PROP_PILZ_EMISSIVE);
    expect(zielEmissive("stein")).toBe(0x000000);
    expect(zielEmissive("holz")).toBe(0x000000);
    expect(zielEmissive(null)).toBe(0x000000);
    expect(zielEmissiveIntensity("pilz")).toBe(PROP_PILZ_EMISSIVE_INTENSITY);
    expect(zielEmissiveIntensity("stein")).toBe(1);
    expect(zielEmissiveIntensity("holz")).toBe(1);
    expect(zielEmissiveIntensity(null)).toBe(1);
  });

  it("Worldgen-Key moor_mushroom mappt auf Typ pilz (GLB- und Fallback-Pfad)", () => {
    expect(propZielTyp("moor_mushroom")).toBe("pilz");
    expect(propZielTyp("moor-leuchtpilz")).toBe("pilz");
  });

  it("Verdrahtung: Pilz-Pfad bindet emissive an zielEmissive(typ) — Emissive erreicht das Material", () => {
    // Lane m11-render3d-propsgltf-instancing-w2 (K1): die Nicht-Pilz-GLB-Typen
    // und Extras werden STATISCH in Atlas-Meshes gebacken — ihr Material hat
    // zielEmissive(typ) ≡ 0 (nur der Pilz leuchtet, s. Test oben) und trägt
    // daher keinen Emissive-Term mehr. Der PILZ bleibt im InstancedMesh-Pfad
    // (PROP_BAKE_EXCLUDED_TYPE) und behält die Material-Verdrahtung — ein
    // schleichendes Aushängen des Emissive-Terms würde hier greifen.
    const calls = gltfSrc.match(/emissive: zielEmissive\(typ\)/g) ?? [];
    expect(calls.length).toBeGreaterThanOrEqual(1);
    const intensityCalls = gltfSrc.match(/emissiveIntensity: zielEmissiveIntensity\(typ\)/g) ?? [];
    expect(intensityCalls.length).toBeGreaterThanOrEqual(1);
    // Der Emissive-tragende Typ ist genau vom Backen ausgeschlossen.
    expect(gltfSrc).toContain('PROP_BAKE_EXCLUDED_TYPE = "moor_mushroom"');
  });

  it("Fallback-Pilz (moor_mushroom ohne GLB) trägt denselben Emissive-Term", () => {
    const m = propsSrc.match(/moor_mushroom: \{ geo: mushroom\(\), color: PROP_ZIEL_PILZ_HUT, emissive: ([A-Z_0-9x,a-f]+), height: /);
    expect(m).not.toBeNull();
    expect(m![1]).toBe("PROP_PILZ_EMISSIVE");
  });
});
