import { render3dMainSource } from "./_render3d-source";
/**
 * Lane m11-render3d-main-levelup-anschluss — Tests.
 *
 * K1 Ownership-Anschluss: das Level-up-Panel liest seine Besitz-Arrays NICHT
 * mehr aus den leeren LEVELUP_BIND_*-Konstanten, sondern aus der Build-SSOT
 * des PowerupsLayer im Spiel-Entry (powerupsLayer.build.weapons/.passives).
 * K2: hint-0/hint-1 (Evolutionspfad-Zeilen) kommen aus dem ECHTEN Pfad
 * (evolutionReadyList über den echten Build) und die Eingangsverkabelung
 * läuft über den pick()-Vertrag des Feeds.
 *
 * Abgrenzung: die Verkabelungs-Pins der Lane m11-render3d-hud-levelup-verkabelung
 * (tests/render3d-hud-levelup-panel.test.ts, Rohtext-Block) wurden 1:1 auf die
 * neue SSOT-Quelle umgezogen — hier pinnt diese Lane nur IHRE Neuerungen
 * (Fan-out, Evo-Hints, Eingabe), keine Duplikate.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen (Muster tests/render3d-hud-levelup-panel.test.ts)
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { createSimBindSource } from "../src/render3d/simSource";
import { POWERUP_OFFER_SEED, PowerupsLayer } from "../src/render3d/powerups";
import {
  GLYPH_ADVANCE,
  GLYPH_H,
  LEVELUP_PANEL_HINT_PITCH,
  LEVELUP_PANEL_HINT_Y,
  LevelupPanelFeed,
  createHudTextCache,
  levelupOfferSeed,
  levelupPanelViewModel,
  planLevelupPanelOps,
  type LevelupPanelFields,
} from "../src/render3d/hud";
import { generateOffers } from "../src/logic/levelup";
import { evolutionReadyList } from "../src/logic/evolution";
import { SeededRng } from "../src/logic/rng";
import { C } from "../src/palette";
import type { SimEvent, SimEventHandler } from "../src/sim/events";

const MAIN_SOURCE = render3dMainSource();

/** Fan-out wie im Spiel-Entry (main.ts): EIN drain, zwei Consumer. */
function fanoutOf(src: ReturnType<typeof createSimBindSource>) {
  const layer = new PowerupsLayer(new THREE.Scene(), {
    texture: new THREE.Texture(), // Node-Pfad: neutrale Textur (Muster Test)
    heightAt: () => 0,
    offerSeed: POWERUP_OFFER_SEED,
  });
  const feed = new LevelupPanelFeed();
  const fanout: SimEventHandler = {
    onSimEvent(event: Readonly<SimEvent>): void {
      layer.onSimEvent(event);
      feed.onSimEvent(event);
    },
  };
  return { layer, feed, fanout, src };
}

describe("render3d-levelup-anschluss: K1 Ownership-Anschluss (build-SSOT)", () => {
  it("EIN drain des Quellen-Rings → Grant im Layer UND Panel-Ereignis im Feed (Fan-out)", () => {
    const { src, layer, feed, fanout } = fanoutOf(createSimBindSource());
    src.grantXp(9); // xpToNext(1) = 9 → GENAU EIN LEVEL_UP (Level 2)
    src.events.drain(fanout);
    expect(src.levelUpsEmitted).toBe(1);
    expect(layer.levelUpsConsumed).toBe(1); // Layer hat den Grant gezogen
    expect(layer.build.weapons.length + layer.build.passives.length).toBeGreaterThan(0);
    expect(feed.open).toBe(true); // Feed hat DASSELBE Ereignis registriert
    expect(src.events.count).toBe(0); // Ring nach dem einen Drain leer
  });

  it("Panel-Offerten == generateOffers über die build-SSOT (bitgleich) — ≠ leere Besitz-Arrays", () => {
    const { src, layer, feed, fanout } = fanoutOf(createSimBindSource());
    src.grantXp(9);
    src.events.drain(fanout);
    const fields = feed.fields(src.animTime(), layer.build.weapons, layer.build.passives);
    const expected = generateOffers(
      layer.build.weapons, layer.build.passives, new SeededRng(levelupOfferSeed(2)),
    );
    expect(JSON.stringify(fields!.offers)).toBe(JSON.stringify(expected));
    // Gegenprobe: die alten leeren LEVELUP_BIND_*-Arrays lieferten ANDERE
    // Offerten — die Panel-Quelle hängt jetzt am echten Besitz.
    const fromEmpty = generateOffers([], [], new SeededRng(levelupOfferSeed(2)));
    expect(JSON.stringify(fields!.offers)).not.toBe(JSON.stringify(fromEmpty));
  });

  it("main.ts-Rohtext: Panel-Quelle liest powerupsLayer.build (nicht LEVELUP_BIND_*)", () => {
    expect(MAIN_SOURCE).not.toContain("const LEVELUP_BIND_WEAPONS");
    expect(MAIN_SOURCE).not.toContain("const LEVELUP_BIND_PASSIVES");
    // Vertragsänderung (Lane m11-render3d-levelup-wahl-echt, K3): Quelle liest
    // die PANEL-Uhr (panelClockS) statt sim.time — Begründung im Commit/der
    // Lane-Doku (Sim steht im Spielermodus bei offenem Panel).
    expect(MAIN_SOURCE).toContain(
      "levelupFeed.fields(panelClockS, powerupsLayer.build.weapons, powerupsLayer.build.passives)",
    );
    expect(MAIN_SOURCE).toContain("bindSource?.events.drain(levelupFanout)");
  });
});

describe("render3d-levelup-anschluss: K2 Evolutionspfad-Zeilen aus dem echten Pfad", () => {
  const offers = generateOffers([], [], new SeededRng(levelupOfferSeed(2)));
  const base = { level: 2, offers, elapsed_s: 0 };

  it("hint-Zeile aus echtem Evolutionspfad (ember 8 + tome ≥ 1 → Phönixschwarm), v1-Position", () => {
    const evoReady = evolutionReadyList(
      [{ id: "ember", level: 8 }], [{ id: "tome", level: 1 }],
    ).map((e) => e.name);
    expect(evoReady).toEqual(["Phönixschwarm"]);
    const fields: LevelupPanelFields = { ...base, evoReady };
    const vm = levelupPanelViewModel(1280, 720, fields);
    // 1280er-Breite: hintChars 87 → EINE Zeile, unverkürzt (Spiegel v1).
    expect(vm.hints.length).toBe(1);
    expect(vm.hints[0].text).toBe("EVOLUTION BEREIT: PHÖNIXSCHWARM");
    const oy = Math.round((720 - 270) / 2);
    expect(vm.hints[0].y).toBe(66 + oy); // Spiegel UI.ts LEVELUP_HINT_Y = 66
    expect(vm.hints[0].x).toBe(
      Math.round(1280 / 2) - Math.floor((vm.hints[0].text.length * GLYPH_ADVANCE) / 2),
    );
    expect(vm.boxes["hint-0"]).toEqual({
      x: vm.hints[0].x, y: vm.hints[0].y,
      w: vm.hints[0].text.length * GLYPH_ADVANCE, h: GLYPH_H,
    });
    expect(vm.boxes["hint-1"]).toBeUndefined();
  });

  it("mehrere bereite Evolutionen → 2 Zeilen (v1 levelUpEvolutionHint-Spiegel), pitch 8", () => {
    const evoReady = ["Phönixschwarm", "Zornpendel"];
    const vm = levelupPanelViewModel(1280, 720, { ...base, evoReady });
    expect(vm.hints.map((h) => h.text)).toEqual([
      "EVOLUTION BEREIT (2)", "U.A. PHÖNIXSCHWARM",
    ]);
    const oy = Math.round((720 - 270) / 2);
    expect(vm.hints[1].y).toBe(66 + 8 + oy); // Spiegel UI.ts LEVELUP_HINT_PITCH = 8
    expect(vm.boxes["hint-1"]).toBeDefined();
  });

  it("ohne evoReady: KEINE hint-Zeilen/-Ops/-Boxen (Demo-/Leer-Pfad unverändert)", () => {
    const vm = levelupPanelViewModel(1280, 720, { ...base });
    expect(vm.hints).toEqual([]);
    expect(vm.boxes["hint-0"]).toBeUndefined();
    const ops = planLevelupPanelOps(vm, createHudTextCache());
    expect(ops.some((o) => o.kind === "text" && o.text.startsWith("EVOLUTION BEREIT"))).toBe(false);
  });

  it("ops: hint-Zeile als lantern-Text-Op (v1 PixelText lantern center)", () => {
    const vm = levelupPanelViewModel(1280, 720, { ...base, evoReady: ["Phönixschwarm"] });
    const op = planLevelupPanelOps(vm, createHudTextCache())
      .find((o): o is Extract<typeof o, { kind: "text" }> =>
        o.kind === "text" && o.text === "EVOLUTION BEREIT: PHÖNIXSCHWARM");
    expect(op).toBeDefined();
    expect(op!.colorIndex).toBe(C.lantern);
  });

  it("Konstanten spiegeln v1 UI.ts (LEVELUP_HINT_Y 66 / PITCH 8)", () => {
    expect(LEVELUP_PANEL_HINT_Y).toBe(66);
    expect(LEVELUP_PANEL_HINT_PITCH).toBe(8);
  });
});

describe("render3d-levelup-anschluss: K2 Eingangsverkabelung (feed.pick)", () => {
  it("pick()-Vertrag: Panel schließt sofort (v1 pickLevelUp)", () => {
    const { src, feed, fanout } = fanoutOf(createSimBindSource());
    src.grantXp(9);
    src.events.drain(fanout);
    expect(feed.open).toBe(true);
    feed.pick(2);
    expect(feed.open).toBe(false);
    expect(feed.fields(src.animTime(), [], [])).toBeNull();
  });

  it("main.ts-Rohtext: Tastatur nur bei offenem Panel → pick (1-3, Pfeile, Enter/Leer)", () => {
    expect(MAIN_SOURCE).toContain('window.addEventListener("keydown"');
    expect(MAIN_SOURCE).toContain("if (!levelupFeed.open) return;");
    expect(MAIN_SOURCE).toContain("levelupFeed.pick(index);");
    expect(MAIN_SOURCE).toContain("levelupFeed.pick(Math.min(levelupFocus, n - 1));");
  });

  it("main.ts-Rohtext: Fokus + Evo-Namen im Ereignis-Moment (Fan-out, vor dem Grant)", () => {
    expect(MAIN_SOURCE).toContain("focusIndex: levelupFocus, evoReady: levelupHints");
    expect(MAIN_SOURCE).toContain("if (event.kind === SIM_EVENT.LEVEL_UP) {");
    expect(MAIN_SOURCE).toContain("levelupHints = evolutionReadyList(");
    // Evo-Namen aus dem echten Besitz, berechnet VOR layer.onSimEvent (Grant)
    const fanoutStart = MAIN_SOURCE.indexOf("const levelupFanout");
    const fanoutBody = MAIN_SOURCE.slice(
      fanoutStart,
      MAIN_SOURCE.indexOf("if (bindSource) {", fanoutStart),
    );
    expect(fanoutBody.indexOf("levelupHints = evolutionReadyList("))
      .toBeLessThan(fanoutBody.indexOf("powerupsLayer.onSimEvent(event);"));
  });
});
