/**
 * tests/render3d-water-look.test.ts — Lane m11-render3d-water-look (K4).
 *
 * Pinnt die Wasser-Inszenierung (src/render3d/water.ts):
 *  - Uferband-Breite: am synthetischen Gerade-Ufer trägt der Schaum genau die
 *    Flachwasserzellen mit |shoreDistance| <= FOAM_BAND_M (1–2 px Band, nicht
 *    das ganze Ufer-Band des Generators).
 *  - Wellen-Determinismus: waveBand ist rein funktional — gleiche Eingaben
 *    bitgleich, 3 feste Toon-Stufen, kein Zufall.
 *  - Palette-Treue: alle Wasser-/Schilf-Farben sind Palette-Indizes.
 *  - Schilf: deterministische Platzierung, nur Flachwasser-Uferzellen, eine Dichte.
 *
 * water.ts braucht kein document (Reed-Textur ist eine DataTexture).
 */
import { describe, expect, it } from "vitest";
import type { BufferGeometry, InstancedBufferGeometry, Mesh } from "three";

import { PAL } from "../src/palette";
import {
  DEEP_SCALE_M,
  FOAM_BAND_M,
  REED_COLORS,
  REED_DENSITY,
  REED_DEPTH_M,
  WATER_LOOK_COLORS,
  WATER_Y_OFFSET,
  WaterSurface,
  bakeWaterMaskTexture,
  depthAt,
  foamBaseAt,
  makeReedTexture,
  moonDirOf,
  placeShoreReeds,
  reedHash,
  waveBand,
} from "../src/render3d/water";
import { computeWaterMask, type WaterMask } from "../src/worldgen/water";
import { WATER_LEVEL_M } from "../src/worldgen/terrain";
import { LightsRig } from "../src/render3d/lights";
import * as THREE from "three";

/** Synthetische Gerade-Ufer-Maske: Wasser für Zellen y < 10, Land darüber. */
function straightShoreMask(width = 16, height = 20): WaterMask {
  return computeWaterMask({
    originX: 0,
    originY: 0,
    width,
    height,
    seed: 7,
    // heightAt bekommt WELT-Koordinaten (Zellmittelpunkte) → hier 1:1 die Zelle.
    heightAt: (_x: number, y: number) => (y < 10 ? -1.5 : 0.5),
  });
}

describe("render3d water look (m11-render3d-water-look)", () => {
  it("Palette-Treue: Wasser-, Glanz- und Schilf-Farben sind Paletten-Indizes", () => {
    for (const idx of Object.values(WATER_LOOK_COLORS)) {
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThanOrEqual(31);
    }
    for (const idx of Object.values(REED_COLORS)) {
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThanOrEqual(31);
    }
    // Semantik-Pin: bewusste Palette-Wahl, keine Index-Verschieber.
    expect(WATER_LOOK_COLORS.water).toBe(6); // fogBlue
    expect(WATER_LOOK_COLORS.deep).toBe(2); // night
    expect(WATER_LOOK_COLORS.foam).toBe(9); // paleMist
    expect(WATER_LOOK_COLORS.glint).toBe(12); // candleWhite
    expect(REED_COLORS.stalk).toBe(29); // mossDark
    expect(REED_COLORS.mid).toBe(30); // marsh
    expect(REED_COLORS.tip).toBe(31); // marshLight
    expect(REED_COLORS.head).toBe(15); // emberDark
  });

  it("Uferband: Schaum genau auf Flachwasserzellen |shoreDistance| <= FOAM_BAND_M (1–2 px)", () => {
    const mask = straightShoreMask();
    // Gerade-Ufer-Semantik: Uferreihe y=9 hat d=0, y=8 d=-1, y=7 d=-2.
    expect(mask.shoreDistance[9 * mask.width + 0]).toBe(0);
    expect(mask.shoreDistance[8 * mask.width + 0]).toBe(-1);
    // Schaum-Basis: 1 an der Uferzelle, 0 ab FOAM_BAND_M Tiefe.
    expect(foamBaseAt(0, true)).toBe(1);
    expect(foamBaseAt(-1, true)).toBe(0); // 1 m Tiefe > FOAM_BAND_M (0.75)
    expect(foamBaseAt(-0.5, true)).toBeCloseTo(1 / 3, 6);
    expect(foamBaseAt(0.4, false)).toBe(0); // an Land nie Schaum
    // Gebackene Textur: B-Kanal trägt die Schaum-Basis nur im Band.
    const tex = bakeWaterMaskTexture(mask);
    const px = tex.image.data as Uint8Array;
    const bAt = (x: number, y: number) => px[(y * mask.width + x) * 4 + 2];
    expect(bAt(0, 9)).toBe(255);
    expect(bAt(0, 8)).toBe(0);
    expect(bAt(0, 7)).toBe(0);
    // Bandbreite: Wasserzellen mit Schaum = genau die mit d >= −FOAM_BAND_M.
    let foamCells = 0, bandCells = 0;
    for (let y = 0; y < mask.height; y++) {
      for (let x = 0; x < mask.width; x++) {
        const i = y * mask.width + x;
        if (!mask.water[i]) continue;
        const d = mask.shoreDistance[i];
        if (d >= -FOAM_BAND_M) bandCells++;
        if (bAt(x, y) > 0) foamCells++;
      }
    }
    expect(bandCells).toBeGreaterThan(0);
    expect(foamCells).toBe(bandCells);
    // 1–2 px: das Band ist schmal gegen die Gesamt-Wasserfläche.
    let waterCells = 0;
    for (let i = 0; i < mask.water.length; i++) waterCells += mask.water[i];
    expect(foamCells).toBeLessThanOrEqual(2 * mask.width); // ≤ 2 Zellreihen
    expect(foamCells).toBeLessThan(waterCells / 4);
  });

  it("dunkle Tiefe: depthAt monoton in der Ufer-Distanz, gesättigt bei DEEP_SCALE_M", () => {
    expect(depthAt(0)).toBe(0);
    expect(depthAt(-DEEP_SCALE_M)).toBe(1);
    expect(depthAt(-5 * DEEP_SCALE_M)).toBe(1);
    expect(depthAt(-1)).toBeLessThan(depthAt(-2));
    expect(depthAt(3)).toBe(0); // an Land keine Tiefe
  });

  it("Wellen-Determinismus: gleiche Eingaben bitgleich, 3 feste Stufen, Zeit ändert Phase", () => {
    for (let i = 0; i < 500; i++) {
      const x = (i * 13.7) % 96;
      const z = (i * 7.3) % 96;
      const t = (i % 40) * 0.25;
      expect(Object.is(waveBand(x, z, t), waveBand(x, z, t))).toBe(true);
      const v = waveBand(x, z, t);
      expect([0.87, 1.0, 1.14]).toContain(v); // 3 Toon-Stufen, sonst nichts
    }
    // Anderer Zeitpunkt ⇒ andere Bandverteilung (Animation), aber deterministisch:
    const diff = Array.from({ length: 100 }, (_, i) =>
      waveBand(i * 0.97, i * 1.31, 3.5) !== waveBand(i * 0.97, i * 1.31, 9.1),
    ).filter(Boolean).length;
    expect(diff).toBeGreaterThan(50);
  });

  it("reedHash deterministisch, gleichverteilt genug für die Dichte-Auswahl", () => {
    expect(reedHash(11, 22, 777)).toBe(reedHash(11, 22, 777));
    expect(reedHash(11, 22, 777)).not.toBe(reedHash(11, 22, 888));
    let sum = 0;
    for (let i = 0; i < 200; i++) sum += reedHash(i * 7, i * 13, 5);
    expect(sum / 200).toBeGreaterThan(0.35);
    expect(sum / 200).toBeLessThan(0.65);
  });

  it("Schilf: deterministische Platzierung, nur Flachwasser-Uferzellen, eine Dichte", () => {
    const mask = straightShoreMask();
    const a = placeShoreReeds(mask);
    const b = placeShoreReeds(mask);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) {
      expect(a[i]).toEqual(b[i]); // bitgleich gleiche Platzierung
      const cx = Math.floor(a[i].x - mask.originX);
      const cy = Math.floor(a[i].z - mask.originY);
      const idx = cy * mask.width + cx;
      expect(mask.water[idx]).toBe(1); // Schilf steht im Wasser …
      expect(mask.shoreDistance[idx]).toBeGreaterThanOrEqual(-REED_DEPTH_M); // … im Flachwasser
    }
    // Eine Pixeldichte: nie mehr als 1 Horst je Zelle, Dichte um REED_DENSITY.
    let eligible = 0;
    for (let i = 0; i < mask.water.length; i++) {
      if (mask.water[i] && mask.shoreDistance[i] >= -REED_DEPTH_M) eligible++;
    }
    expect(eligible).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(eligible); // max. 1 Horst je Zelle
    // Dichte-Streuung bei kleinen Fenstern tolerant (±20 % der Zellen):
    expect(a.length).toBeLessThanOrEqual(REED_DENSITY * eligible + eligible * 0.2);
    expect(a.length).toBeGreaterThanOrEqual((1 - REED_DENSITY) * eligible - eligible * 0.2);
  });

  it("WaterSurface: Geometrie exakt über den Wasserzellen, Schilf-Layer passend", () => {
    const mask = straightShoreMask();
    const surf = new WaterSurface(mask);
    const geo = surf.mesh.geometry as BufferGeometry;
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, waterCount = 0;
    for (let y = 0; y < mask.height; y++) {
      for (let x = 0; x < mask.width; x++) {
        if (!mask.water[y * mask.width + x]) continue;
        waterCount++;
        minX = Math.min(minX, mask.originX + x);
        maxX = Math.max(maxX, mask.originX + x + 1);
        minZ = Math.min(minZ, mask.originY + y);
        maxZ = Math.max(maxZ, mask.originY + y + 1);
      }
    }
    expect(bb.min.x).toBeCloseTo(minX, 5);
    expect(bb.max.x).toBeCloseTo(maxX, 5);
    expect(bb.min.z).toBeCloseTo(minZ, 5);
    expect(bb.max.z).toBeCloseTo(maxZ, 5);
    expect(bb.min.y).toBeCloseTo(WATER_LEVEL_M + WATER_Y_OFFSET, 5);

    // Schilf-Layer: Instanzzahl == Platzierung, Instanzdaten tragen die Horste.
    const reeds = placeShoreReeds(mask);
    expect(surf.reedCount).toBe(reeds.length);
    const rgeo = (surf.reedMesh as Mesh).geometry as InstancedBufferGeometry;
    expect(rgeo.instanceCount).toBe(reeds.length);
    const ipos = rgeo.getAttribute("iPos") as unknown as { array: Float32Array };
    expect(ipos.array[0]).toBeCloseTo(reeds[0].x, 5);
    expect(ipos.array[1]).toBeCloseTo(reeds[0].baseY, 5);

    // Uniform-Update: Zeit/Kamera/Licht kommen an (K1/K3-Vertrag).
    surf.update(5, new THREE.Vector3(1, 2, 3), new THREE.Vector3(0, 0, 1));
    expect(surf.uniforms.uTime.value).toBe(5);
    expect(surf.uniforms.uCamPos.value.x).toBe(1);
    surf.setLights(new THREE.Vector3(2, 4, 6), new THREE.Vector3(7, 8, 9));
    expect(surf.uLightDir.value.x).toBeCloseTo(2 / Math.sqrt(56), 6);
    expect(surf.uLanternPos.value.z).toBe(9);
    surf.dispose();
  });

  it("Reed-Textur: 16×24 px, nur Palette-Farben (Schaum-Schale/Details palettentreu)", () => {
    const tex = makeReedTexture();
    expect(tex.image.width).toBe(16);
    expect(tex.image.height).toBe(24);
    const px = tex.image.data as Uint8Array;
    const paletteRgb = new Set<number>(Object.values(REED_COLORS).map((i) => PAL[i]));
    let opaque = 0;
    for (let p = 0; p < px.length; p += 4) {
      const a = px[p + 3];
      if (a === 0) continue;
      expect(a).toBe(255); // Alpha-Test-hart: keine Halbtöne
      const rgb = (px[p] << 16) | (px[p + 1] << 8) | px[p + 2];
      expect(paletteRgb.has(rgb)).toBe(true);
      opaque++;
    }
    expect(opaque).toBeGreaterThan(50); // echte Halme, keine leere Textur
  });

  it("moonDirOf liest LightsRig (nur Konsum): Mond nordwestlich hoch, normalisiert", () => {
    const rig = new LightsRig(new THREE.Scene());
    rig.update(48, 48, 0);
    const dir = moonDirOf(rig);
    // Merge-Fix m11-render3d-water-look #17331: lights-mood hat den steilen
    // Mock-Mond (-14,34,-10) durch den flachen NW-Mond ersetzt (MOON_DIR in
    // lights.ts, dort nicht exportiert) — Pin auf die aktuelle Richtung.
    const flatNwMoon = new THREE.Vector3(-0.8, 0.3, -0.52).normalize();
    expect(dir.x).toBeCloseTo(flatNwMoon.x, 6);
    expect(dir.y).toBeCloseTo(flatNwMoon.y, 6);
    expect(dir.z).toBeCloseTo(flatNwMoon.z, 6);
    expect(dir.length()).toBeCloseTo(1, 6);
  });
});
