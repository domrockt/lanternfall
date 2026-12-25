/**
 * M2-Fruehbalance + Spielraum nach Kritiker Runde 1:
 * - Glutfunke L1/L2 toetet fruehe Skelette in <= 3 Treffern (Handbuch §3),
 * - erste Level-up-Karte ist die Bauplan-Option (Waffen-Upgrade zuerst, §6),
 * - Novize (Mira haelt D, Karte 1) erlebt Boss 1 bei 5:00 (Kritiker-Gap),
 * - AFK-Spieler stirbt ziellos in 2-7 min (kein Sessel-Sieg),
 * - fullGame-Spielraum: 24 m Abstand zum Kartenrand + sichtbarer Hinweis.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource } from "../src/render3d/simSource";
import { generateOffers } from "../src/logic/levelup";
import { SeededRng } from "../src/logic/rng";
import { applyOfferToBuild, type ProgressionBuild } from "../src/sim/systems-progression";
import { levelupOfferSeed } from "../src/render3d/hud";
import { SIM_EVENT, type SimEvent } from "../src/sim/events";
import { WEAPONS } from "../src/data/weapons";
import { ENEMIES } from "../src/data/enemies";
import { FULL_GAME_EDGE_MARGIN_PX } from "../src/logic/game-rules";
import { WORLD_SIZE } from "../src/config";

function run(character: "mira" | "kael", mode: "novice" | "idle", seconds: number, seed = 1) {
  const src = createSimBindSource(seed, { combat: "player", fullGame: true, character, bot: "none" });
  let build: ProgressionBuild = src.playerStartBuild();
  src.chestRewardTarget = { getBuild: () => build, setBuild: (b) => { build = b; } };
  if (mode === "novice") src.setPlayerInput(1, 0); // haelt D
  const levelQueue: number[] = [];
  const handler = { onSimEvent(ev: Readonly<SimEvent>) { if (ev.kind === SIM_EVENT.LEVEL_UP) levelQueue.push(ev.aux); } };
  const raw = src as unknown as { px: number; py: number; entities: unknown[] };
  let maxPx = 0, maxPy = 0;
  for (let t = 0; t < seconds * 60; t++) {
    if (src.result().finished) break;
    src.events.drain(handler);
    if (levelQueue.length > 0) {
      const level = levelQueue.shift()!;
      const offers = generateOffers(build.weapons, build.passives, new SeededRng(levelupOfferSeed(level)));
      if (offers.length > 0) build = applyOfferToBuild(build, offers[0]); // Karte 1
    }
    src.stepTick();
    maxPx = Math.max(maxPx, raw.px);
    maxPy = Math.max(maxPy, raw.py);
  }
  return { src, summary: src.resultSummary(), maxPx, maxPy, build };
}

describe("M2 Fruehbalance (Kritiker Runde 1)", () => {
  it("Glutfunke L1/L2 toetet fruehe Skelette in hoechstens 3 Treffern", () => {
    const hp = ENEMIES.skeleton.hp;
    const l1 = WEAPONS.ember.levels[0].damage;
    const l2 = WEAPONS.ember.levels[1].damage;
    expect(Math.ceil(hp / l1)).toBeLessThanOrEqual(3);
    expect(Math.ceil(hp / l2)).toBeLessThanOrEqual(3);
    expect(l2).toBeGreaterThan(l1);
  });

  it("erste Level-up-Karte passt zum Bauplan (Waffen-Upgrade vor Passiv/Neu)", () => {
    const offers = generateOffers([{ id: "ember", level: 1 }], [], new SeededRng(levelupOfferSeed(3)));
    expect(offers[0].kind).toBe("weapon");
    expect(offers[0].id).toBe("ember");
    expect(offers[0].level).toBe(2);
    expect(offers.some((o) => o.isNew)).toBe(true);
  });

  it("Novize (Mira haelt D, immer Karte 1) erlebt Boss 1 bei 5:00 und lebt", { timeout: 60_000 }, () => {
    const r = run("mira", "novice", 365);
    const s = r.summary;
    expect(s.finished).toBe(false);
    expect(s.hp).toBeGreaterThan(0);
    expect(s.time).toBeGreaterThanOrEqual(360);
    const boss0 = s.bossSpawns.find((b) => b.index === 0);
    expect(boss0, "Boss 1 muss gespawnt sein").toBeDefined();
    expect(Math.abs(boss0!.at - 300)).toBeLessThanOrEqual(1);
  });

  it("AFK-Spieler (Mira ohne Eingabe) stirbt ziellos in 2-7 min", { timeout: 60_000 }, () => {
    const r = run("mira", "idle", 500);
    expect(r.summary.finished).toBe(true);
    expect(r.summary.victory).toBe(false);
    expect(r.summary.resultReason).toBe("death");
    expect(r.summary.time).toBeGreaterThan(120);
    expect(r.summary.time).toBeLessThan(420);
  });

  it("fullGame-Spielraum: 24 m Randabstand, kein Erreichen des Kartenrands, Hinweis-Serial", { timeout: 60_000 }, () => {
    const r = run("mira", "novice", 40);
    const hi = WORLD_SIZE - FULL_GAME_EDGE_MARGIN_PX;
    expect(r.maxPx).toBeLessThanOrEqual(hi + 1e-6);
    expect(r.maxPy).toBeLessThanOrEqual(hi + 1e-6);
    expect(r.src.edgeHintSerial).toBeGreaterThan(0);
    expect(r.maxPx).toBeGreaterThanOrEqual(hi - 1); // haelt D -> kommt am Spielraum-Rand an
  });
});
