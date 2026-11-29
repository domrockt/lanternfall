/**
 * Gepinnter Test der m25-Dichte-Variante der Ziel-Szene
 * (Lane m11-zielszene-minute25-ref, K3).
 *
 * Pinnt:
 *  1. Seed-Festigkeit: 2 Laufe von buildZielszeneM25Layout() → bitgleiches
 *     Layout (Instanzzahl + Positionen), deterministisch aus ZIELSZENE_SEED
 *     abgeleitet (Salz 0x4d25).
 *  2. Inventar: 300 Gegner (skeleton/bat/ghoul, echte ENEMY_LIST-defIndex),
 *     6 Evo-Signaturen aus dem weaponsVfx-Vertrag an festen Positionen,
 *     Basis-Inventar (Vignette/Teich/Pilze) identisch zur Referenz-Szene.
 *  3. Rückwärts-Pflicht: bestehende Exporte/Verträge unverändert —
 *     buildZielszeneLayout() bleibt bitgleich und liefert dieselbe Basis
 *     (Held/Vignette/Teich/Pilzgruppe) wie die m25-Ableitung.
 */
import { describe, expect, it } from "vitest";
import {
  buildZielszeneLayout,
  buildZielszeneM25Layout,
  createZielszeneM25Source,
  createZielszeneSource,
  ZIELSZENE_M25_EVO_ANGLE_DEG,
  ZIELSZENE_M25_EVO_IDS,
  ZIELSZENE_M25_ENEMY_COUNT,
  ZIELSZENE_M25_RADIUS_JITTER_M,
  ZIELSZENE_M25_RADIUS_M,
  ZIELSZENE_M25_SEED_SALT,
  ZIELSZENE_SEED,
  zielszeneM25Inventory,
  zielszeneTypeIndex,
} from "../src/render3d/zielszene";
import { weaponVfxPlan, WEAPON_VFX_IDS } from "../src/render3d/weaponsVfx";
import { FX_QUAD_CAPACITY } from "../src/render3d/fx";

describe("zielszene m25 layout — seed-fest (K3)", () => {
  it("2 Laufe liefern bitgleiches Layout (Positionen + Instanzzahl)", () => {
    const a = buildZielszeneM25Layout();
    const b = buildZielszeneM25Layout();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.seed).toBe(ZIELSZENE_SEED);
  });

  it("Seed-Sensitivität: anderer Seed ⇒ andere Gegnerpositionen (deterministisch)", () => {
    expect(ZIELSZENE_M25_SEED_SALT).not.toBe(0);
    const a = buildZielszeneM25Layout(ZIELSZENE_SEED);
    const b = buildZielszeneM25Layout(ZIELSZENE_SEED + 1);
    expect(JSON.stringify(a.enemies)).not.toBe(JSON.stringify(b.enemies));
    // Und 2 Laufe mit dem FREMDEN Seed sind ebenfalls bitgleich untereinander.
    expect(JSON.stringify(buildZielszeneM25Layout(ZIELSZENE_SEED + 1).enemies))
      .toBe(JSON.stringify(b.enemies));
  });

  it("exakt 300 Gegner (Minute-25-Dichte) im Sichtband-Radius", () => {
    const l = buildZielszeneM25Layout();
    expect(l.enemies.length).toBe(ZIELSZENE_M25_ENEMY_COUNT);
    expect(l.enemies.length).toBe(300);
    for (const e of l.enemies) {
      const d = Math.hypot(e.x - l.hero.x, e.z - l.hero.z);
      // Radius 4,0 ± Jitter 1,5. NUR Obergrenze gepinnt: der Walkable-Nudge
      // (Halbierung Richtung Held, bis 8 Schritte) kann die Distanz
      // verkleinern — eine Untergrenze ist von der Implementierung nicht
      // garantiert (Reviewer-Nit). Ober-/Untergrenze der VERTEILung pinnt
      // stattdessen die Seed-Bitgleichheit (2-Lauf-Test).
      expect(d).toBeLessThanOrEqual(ZIELSZENE_M25_RADIUS_M + ZIELSZENE_M25_RADIUS_JITTER_M + 0.01);
    }
  });

  it("Gegner sind echte Atlas-Typen: skeleton/bat/ghoul (ENEMY_LIST-defIndex)", () => {
    const l = buildZielszeneM25Layout();
    for (const e of l.enemies) {
      expect(e.type).toBe(zielszeneTypeIndex(e.classId));
    }
    const seen = new Set(l.enemies.map((e) => e.classId));
    expect([...seen].sort()).toEqual(["bat", "ghoul", "skeleton"]);
  });
});

describe("zielszene m25 evo-signaturen — fester weaponsVfx-Vertrag (K3)", () => {
  it("genau 6 Evo-Signaturen, aus dem BESTEHENDEN weaponsVfx-Vertrag abgeleitet", () => {
    expect(ZIELSZENE_M25_EVO_IDS.length).toBe(6);
    expect(ZIELSZENE_M25_EVO_IDS.length).toBe(ZIELSZENE_M25_EVO_ANGLE_DEG.length);
    for (const id of ZIELSZENE_M25_EVO_IDS) {
      const plan = weaponVfxPlan(id);
      expect(plan).not.toBeNull();
      expect(plan?.evolution).toBe(true);
    }
    // SSOT: die Ids sind eine Teilmenge der weaponsVfx-Pläne (kein Daten-Klon).
    for (const id of ZIELSZENE_M25_EVO_IDS) expect(WEAPON_VFX_IDS).toContain(id);
  });

  it("feste Positionen: Fächer rechts des Helden, Radius/Stufen wie gepinnt", () => {
    const l = buildZielszeneM25Layout();
    expect(l.evoSignatures.length).toBe(6);
    for (let i = 0; i < l.evoSignatures.length; i++) {
      const e = l.evoSignatures[i];
      expect(e.id).toBe(ZIELSZENE_M25_EVO_IDS[i]);
      const dx = e.x - l.hero.x;
      const dz = e.z - l.hero.z;
      const r = Math.hypot(dx, dz);
      // Radius 2,6 + Stufe (i % 2) · 0,8 → 2,6 oder 3,4 m.
      expect(r).toBeCloseTo(2.6 + (i % 2) * 0.8, 6);
      // Winkel wie gepinnt (0 = Osten/+x = Bild rechts).
      const deg = (Math.atan2(dz, dx) * 180) / Math.PI;
      expect(deg).toBeCloseTo(ZIELSZENE_M25_EVO_ANGLE_DEG[i], 6);
    }
    // Fächer liegt rechts (Bild rechts = +x): alle x >= Held.
    for (const e of l.evoSignatures) expect(e.x).toBeGreaterThanOrEqual(l.hero.x);
  });

  it("fx-Kapazität: 6 persistente Signaturen passen in die Quad-Slots", () => {
    expect(FX_QUAD_CAPACITY).toBeGreaterThanOrEqual(ZIELSZENE_M25_EVO_IDS.length);
  });
});

describe("zielszene m25 rückwärts-pflicht — Basis unverändert (K3)", () => {
  it("buildZielszeneLayout bleibt bitgleich und liefert dieselbe Basis wie m25", () => {
    const a = buildZielszeneLayout();
    const b = buildZielszeneLayout();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.enemies.length).toBe(15); // Referenz-Szene: weiterhin 15, nicht 300

    const m25 = buildZielszeneM25Layout();
    // Basis-Inventar 1:1 übernommen (dieselbe Welt, keine Verschiebung):
    expect(m25.hero).toEqual(a.hero);
    expect(m25.vignette).toEqual(a.vignette);
    expect(m25.pond).toEqual(a.pond);
    expect(m25.mushrooms).toEqual(a.mushrooms);
    // Die 15er-Ring-Gegner der Referenz bleiben VON der m25-Schar unberührt
    // (eigener Seed-Ableitung — keine Kopplung).
    expect(m25.enemies.slice(0, 15)).not.toEqual(a.enemies);
  });

  it("m25-Source: frozen-Vertrag wie die Referenz (advance no-op, M25-Label)", () => {
    const l = buildZielszeneM25Layout();
    const src = createZielszeneM25Source(l);
    expect(src.kind).toBe("mock");
    expect(src.label).toBe(`ZIELSZENE-M25 seed=${ZIELSZENE_SEED} enemies=300`);
    expect(src.enemyCount?.()).toBe(300);
    const v = src.view;
    expect(v.count).toBe(300);
    src.advance(0.016);
    src.advance(1);
    for (let i = 0; i < 300; i++) {
      expect(v.x[i]).toBeCloseTo(l.enemies[i].x, 4);
      expect(v.z[i]).toBeCloseTo(l.enemies[i].z, 4);
    }
    expect(src.animTime()).toBe(0);
    // Referenz-Source unverändert: 15 Gegner, alter Label-Vertrag.
    const ref = createZielszeneSource();
    expect(ref.enemyCount?.()).toBe(15);
    expect(ref.label).toBe(`ZIELSZENE seed=${ZIELSZENE_SEED}`);
  });

  it("m25-Inventar: 300 Gegner + 6 Evo-Signaturen + mode m25", () => {
    const l = buildZielszeneM25Layout();
    const inv = zielszeneM25Inventory(l);
    expect(inv.mode).toBe("m25");
    expect(inv.enemyCount).toBe(300);
    expect(inv.evoSignatures.length).toBe(6);
    expect(inv.evoSignatures.map((e) => e.id)).toEqual(ZIELSZENE_M25_EVO_IDS);
    expect(inv.hero).toEqual({ x: l.hero.x, z: l.hero.z });
  });
});
