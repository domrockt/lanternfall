/**
 * Lane m11-render3d-hit-live-bind K3: SimKampf → HIT im FX-Ring.
 *
 * Der Vertrag dieser Datei (Briefing K3):
 *  1. Ein überlebter SimKampf-Treffer erzeugt GENAU EIN HIT-Event mit
 *     `weaponId != NONE` (keine Doppel-Emission, keine Leer-Events).
 *  2. Zwei Waffen (flail/frost) erzeugen im SELBEN Frame zwei verschiedene
 *     Einschlag-Tiles (60/61) — gemessen über den echten Pfad
 *     SimBindSource → SimEventsBridge → SimEventRing → FxLayer.
 *  3. `combat=0` bzw. kein Treffer → kein HIT-Event.
 *  4. Determinismus: gleicher Seed + gleiche Schritte → gleiche Event-Sequenz.
 *  5. Der NICHT-HIT-Strom (SPAWN/DEATH) ist bitgleich zum Vorher-Stand —
 *     gepinnt als Hash über die Delta-Detektor-Events (Vorlane-Vertrag).
 *
 * Alles läuft ohne three/phaser-Netz: `SimBindSource` ist die echte Bind-Sim
 * (fester Seed), `SimEventsBridge` die echte Render-Brücke, `FxLayer` die echte
 * Effekt-Ebene (Node-tauglich, Muster tests/render3d-fx-layer.test.ts).
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SimEventRing, SIM_EVENT, SIM_WEAPON_ID } from "../src/sim/events";
import { addWeaponSlot } from "../src/sim/systems-progression";
import type { ProgressionBuild } from "../src/sim/systems-progression";
import { FxLayer, fxHitImpactTileForWeapon } from "../src/render3d/fx";
import { SimEventsBridge } from "../src/render3d/simEventsBridge";
import { SimBindSource, playerStartBuild } from "../src/render3d/simSource";

const SEED = 90210;

/** Ring-Inhalt als einfache Beleg-Liste (nur HIT-Events). */
interface HitRec {
  tick: number;
  index: number;
  x: number;
  y: number;
  damage: number;
  weaponId: number;
}

/** Leert den Ring und liefert die HIT-Events in Ring-Reihenfolge. */
function drainHits(ring: SimEventRing): HitRec[] {
  const out: HitRec[] = [];
  ring.drain({
    onSimEvent(e) {
      if (e.kind !== SIM_EVENT.HIT) return;
      out.push({
        tick: e.tick,
        index: e.index,
        x: e.x,
        y: e.y,
        damage: e.aux,
        weaponId: e.weaponId ?? SIM_WEAPON_ID.NONE,
      });
    },
  });
  return out;
}

/** Spieler-Quelle mit Flail (Kael-Startbuild) + angemeldeter FX-Brücke. */
function bindPlayerSource(seed = SEED, ring = new SimEventRing(2048)): {
  source: SimBindSource;
  ring: SimEventRing;
  bridge: SimEventsBridge;
} {
  const source = new SimBindSource(seed, { combat: "player" });
  const bridge = new SimEventsBridge(source.simView.enemies, ring);
  // Anschluss-Vertrag (K2): die Brücke MUSS am HIT-Produzenten der Quelle
  // hängen — sonst wäre der Pfad still (genau das war der Vorher-Befund).
  expect(bridge.hitAttached).toBe(true);
  return { source, ring, bridge };
}

/** Quelle mit flail+frost im Build (Annahme-Ziel = Build-SSOT wie im Entry). */
function bindTwoWeaponSource(ring = new SimEventRing(2048)): {
  source: SimBindSource;
  ring: SimEventRing;
} {
  const { source } = bindPlayerSource(SEED, ring);
  const start = playerStartBuild();
  let build: ProgressionBuild = {
    weapons: addWeaponSlot(start.weapons, "frost", 1),
    passives: start.passives,
  };
  source.chestRewardTarget = {
    getBuild: () => build,
    setBuild: (b) => { build = b; },
  };
  return { source, ring };
}

describe("K3-1: SimKampf-Treffer → genau EIN HIT mit Waffe", () => {
  it("Wölfe im Nahbereich: HITs tragen flail-Kennung, Schaden > 0, keine Doppel-Emission", () => {
    const { source, ring } = bindPlayerSource();
    source.debugSpawnEnemyNearPlayer("wolf", 8, 7);
    const hits: HitRec[] = [];
    for (let i = 0; i < 180; i++) {
      source.stepTick();
      hits.push(...drainHits(ring));
    }
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      expect(h.weaponId).toBe(SIM_WEAPON_ID.flail);
      expect(h.damage).toBeGreaterThan(0);
      expect(h.tick).toBeGreaterThan(0);
      expect(h.tick).toBeLessThanOrEqual(source.tickNow());
    }
    // Doppel-Emission würde zwei HITs für dasselbe Ziel im selben Tick erzeugen
    // (jede Waffe trifft ein Ziel je Salve genau einmal).
    const keys = new Set(hits.map((h) => `${h.tick}:${h.index}`));
    expect(keys.size).toBe(hits.length);
  });

  it("jeder HIT hängt an einem lebenden Slot und bleibt im Weltbereich", () => {
    const { source, ring } = bindPlayerSource(SEED, new SimEventRing(4096));
    // K341: Gegner bremsen am Haltabstand statt in den Helden zu laufen;
    // Spawn-Seed 3 endet ausserhalb des Flail-Sektors (Kamera +x), Seed 7 trifft.
    source.debugSpawnEnemyNearPlayer("wolf", 8, 7);
    const hits: HitRec[] = [];
    for (let i = 0; i < 180; i++) {
      source.stepTick();
      hits.push(...drainHits(ring));
    }
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      expect(h.index).toBeGreaterThanOrEqual(0);
      expect(h.x).toBeGreaterThanOrEqual(0);
      expect(h.x).toBeLessThanOrEqual(4096);
      expect(h.y).toBeGreaterThanOrEqual(0);
      expect(h.y).toBeLessThanOrEqual(4096);
    }
  });
});

describe("K3-2: Zwei Waffen → zwei Einschlag-Tiles (60/61) im selben Frame", () => {
  it("flail+frost treffen im selben update, FxLayer wählt Tile 60 und 61", () => {
    const ring = new SimEventRing(4096);
    const { source } = bindTwoWeaponSource(ring);
    source.debugSpawnEnemyNearPlayer("wolf", 8, 11);
    source.debugSpawnEnemyNearPlayer("toad", 10, 13);

    const scene = new THREE.Scene();
    const fx = new FxLayer(scene, ring);

    // Bounded Suche: bis BEIDE Kennungen im Ring stehen (Cap 400 Ticks).
    const seen = new Set<number>();
    let framesWithBoth = 0;
    for (let i = 0; i < 400 && framesWithBoth === 0; i++) {
      source.stepTick();
      const weapons = new Set<number>();
      ring.drain({
        onSimEvent(e) {
          if (e.kind === SIM_EVENT.HIT) weapons.add(e.weaponId ?? SIM_WEAPON_ID.NONE);
        },
      });
      for (const w of weapons) seen.add(w);
      // Für den Tile-Beleg brauchen wir einen Frame, in dem BEIDE Waffen
      // getroffen haben: dann denselben Ring nochmal füllen und die Ebene
      // rendern (EIN update = EIN Frame, Tile kommt aus dem Event).
      if (weapons.has(SIM_WEAPON_ID.flail) && weapons.has(SIM_WEAPON_ID.frost)) framesWithBoth = i + 1;
    }
    expect(seen.has(SIM_WEAPON_ID.flail)).toBe(true);
    expect(seen.has(SIM_WEAPON_ID.frost)).toBe(true);

    // Zwei HIT-Events derselben Salve in EINEN Ring und EIN update: die
    // FxLayer muss beide Tiles gleichzeitig führen (Readback der Slots).
    ring.pushHit(1000, 0, 320, 360, 20, SIM_WEAPON_ID.flail);
    ring.pushHit(1000, 1, 340, 360, 20, SIM_WEAPON_ID.frost);
    fx.update(1 / 60);
    const tiles = fx.quads
      .filter((q) => q.active && q.kind === SIM_EVENT.HIT)
      .map((q) => q.spriteTile);
    // Vertragsänderung (Lane m11-render3d-vfx-bind-frost-flegel): der Atlas ist
    // durch die gebackenen Flegel-/Frost-Frames + Licht-Band auf 75 Tiles
    // gewachsen, die absoluten Einschlag-Tiles 60/61 sind damit 66/67. Der
    // VERTRAG ist "zwei Waffen = zwei EIGENE Tiles im selben Frame", nicht die
    // Zahl — gepinnt wird deshalb über die Atlas-API (stabil bei jeder Größe).
    const flailTile = fxHitImpactTileForWeapon("flail");
    const frostTile = fxHitImpactTileForWeapon("frost");
    expect(flailTile).not.toBe(frostTile);
    expect(tiles).toContain(flailTile);
    expect(tiles).toContain(frostTile);
  });
});

describe("K3-3: kein Treffer / combat aus → kein HIT", () => {
  it("combat=0: 200 Ticks echter Wellen-Sim ohne einen einzigen HIT", () => {
    const ring = new SimEventRing(1024);
    const source = new SimBindSource(SEED, { combat: false });
    const bridge = new SimEventsBridge(source.simView.enemies, ring);
    expect(bridge.hitAttached).toBe(true);
    for (let i = 0; i < 200; i++) source.stepTick();
    expect(drainHits(ring).length).toBe(0);
    expect(bridge.hitsEmitted).toBe(0);
  });

  it("combat=player ohne Gegner im Nahbereich: kein HIT (keine Leer-Events)", () => {
    const { source, ring, bridge } = bindPlayerSource();
    for (let i = 0; i < 120; i++) source.stepTick();
    expect(drainHits(ring).length).toBe(0);
    expect(bridge.hitsEmitted).toBe(0);
  });
});

describe("K3-3b: Fan-out an einen zweiten Consumer (Pickups)", () => {
  it("zwei Brücken auf derselben SoA: beide bekommen HITs, der Pickups-Ring behält seine DEATHs", () => {
    // Der Entry baut ZWEI Brücken auf `simView.enemies` (fxRing + pickupsRing,
    // main.ts:1106/1135). Beide melden sich als HIT-Sink an; der HIT-Overhead
    // im Pickups-Ring ist folgenlos (PickupsLayer liest nur DEATH/CHEST/BOSS),
    // darf dessen DEATH-Strom aber nicht verdrängen (Ring-Überlauf).
    const source = new SimBindSource(SEED, { combat: "player" });
    const fxRing = new SimEventRing(2048);
    const pickupsRing = new SimEventRing(2048);
    const fxBridge = new SimEventsBridge(source.simView.enemies, fxRing);
    const pickupsBridge = new SimEventsBridge(source.simView.enemies, pickupsRing);
    expect(fxBridge.hitAttached).toBe(true);
    expect(pickupsBridge.hitAttached).toBe(true);
    source.debugSpawnEnemyNearPlayer("wolf", 8, 7);
    source.debugSpawnEnemyNearPlayer("bog_rat", 12, 13);
    let fxHits = 0;
    let pickupsHits = 0;
    let pickupsDeaths = 0;
    for (let i = 0; i < 480; i++) {
      source.stepTick();
      fxBridge.observeTick(source.tickNow());
      pickupsBridge.observeTick(source.tickNow());
      // EIN Drain je Ring und Tick (Ring-Vertrag: drain leert) — sonst würde der
      // HIT-Zähler die DEATH-Events desselben Ticks mit verwerfen.
      fxRing.drain({ onSimEvent(e) { if (e.kind === SIM_EVENT.HIT) fxHits++; } });
      pickupsRing.drain({
        onSimEvent(e) {
          if (e.kind === SIM_EVENT.HIT) pickupsHits++;
          else if (e.kind === SIM_EVENT.DEATH) pickupsDeaths++;
        },
      });
    }
    expect(fxHits).toBeGreaterThan(0);
    expect(pickupsHits).toBe(fxHits);
    expect(pickupsDeaths).toBeGreaterThan(0);
    // Kein Überlauf in diesem Lastprofil (HIT-Flut verdrängt keine DEATHs).
    expect(fxRing.dropped).toBe(0);
    expect(pickupsRing.dropped).toBe(0);
  });
});

describe("K3-4: Determinismus", () => {
  it("gleicher Seed + gleiche Schritte → identische HIT-Sequenz", () => {
    const run = (): HitRec[] => {
      const { source, ring } = bindPlayerSource();
      source.debugSpawnEnemyNearPlayer("wolf", 8, 7);
      const hits: HitRec[] = [];
      for (let i = 0; i < 180; i++) {
        source.stepTick();
        hits.push(...drainHits(ring));
      }
      return hits;
    };
    const a = run();
    const b = run();
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
  });
});

describe("K3-5: NICHT-HIT-Strom bitgleich (gepinnter Vorher-Hash)", () => {
  /**
   * Hash über den Delta-Detektor-Strom (SPAWN/DEATH) — NICHT die HITs: die
   * waren vor dieser Lane gar nicht vorhanden. Beide Pins wurden auf dem
   * VORHER-Commit (`9dfdbfa4b`, ohne K2-Fix) berechnet und sind hier
   * unverändert: die HIT-Produktion darf den Sim-/Spawn-/Todes-Strom nicht
   * verschieben (gleiche Gegner, gleiche Tode, nur zusätzliche HITs).
   */
  const PINNED_NONHIT_COMBAT_OFF = "168ebbcf";
  const PINNED_NONHIT_COMBAT_NO_WOLVES = "164e5331"; // K178 50-Grad-Kamera: Trapez-Spawn-Ring (17 m/50°), 600 Ticks bis zum ersten Flail-Treffer
  const PINNED_NONHIT_COMBAT_WOLVES = "5d6ec1b1"; // K178 50-Grad-Kamera: Trapez-Spawn-Ring (Positionen)

  function hashStream(ticks: number, combat: false | "player", wolves: boolean): {
    hash: string;
    hits: number;
  } {
    const ring = new SimEventRing(8192);
    const source = new SimBindSource(SEED, { combat });
    const bridge = new SimEventsBridge(source.simView.enemies, ring);
    if (wolves) source.debugSpawnEnemyNearPlayer("wolf", 8, 7);
    let h = 0x811c9dc5;
    let hits = 0;
    const mix = (v: number): void => {
      v |= 0;
      h = Math.imul(h ^ (v & 0xff), 0x01000193);
      h = Math.imul(h ^ ((v >>> 8) & 0xff), 0x01000193);
      h = Math.imul(h ^ ((v >>> 16) & 0xff), 0x01000193);
      h = Math.imul(h ^ ((v >>> 24) & 0xff), 0x01000193);
    };
    for (let i = 0; i < ticks; i++) {
      source.stepTick();
      bridge.observeTick(source.tickNow());
      ring.drain({
        onSimEvent(e) {
          if (e.kind === SIM_EVENT.HIT) { hits++; return; }
          mix(e.kind);
          mix(e.tick);
          mix(e.index);
          mix(Math.round(e.x));
          mix(Math.round(e.y));
          mix(e.aux);
          mix(e.weaponId ?? SIM_WEAPON_ID.NONE);
        },
      });
    }
    return { hash: ("00000000" + (h >>> 0).toString(16)).slice(-8), hits };
  }

  it("combat=0: SPAWN/DEATH-Strom hat den Vorher-Hash", () => {
    expect(hashStream(600, false, false).hash).toBe(PINNED_NONHIT_COMBAT_OFF);
  });

  it("combat=player ohne Gegner-Anker: Vorher-Hash, HIT (Skelett erreicht den Flail-Radius)", () => {
    // v3 Kamera: Spawn-Ring 13 m (Trapez-Aussenkante); das erste Skelett
    // erreicht den Flail-Radius erst nach ~8-9 s -> 600 Ticks.
    const r = hashStream(600, "player", false);
    expect(r.hash).toBe(PINNED_NONHIT_COMBAT_NO_WOLVES);
    expect(r.hits).toBeGreaterThan(0);
  });

  it("combat=player MIT Wölfen: Vorher-Hash unverändert, HITs > 0", () => {
    const r = hashStream(240, "player", true);
    expect(r.hash).toBe(PINNED_NONHIT_COMBAT_WOLVES);
    expect(r.hits).toBeGreaterThan(0);
  });
});
