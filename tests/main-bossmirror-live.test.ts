import { render3dMainSource } from "./_render3d-source";
/**
 * K4 Lane m11-render3d-main-bossmirror-live: HUD-BossBanner-Live-Verkabelung.
 *
 * Belegt:
 * 1. Live-Quelle (K1): `liveBossBannerFields` liest den BossMirror
 *    (SimBindSource.bossView, Seed 90210) — bei Spawn echte Felder (Name/HP),
 *    ohne Boss Countdown aus dem echten Schedule (300-s-Rhythmus). Die Felder
 *    unterscheiden sich sichtbar von `demoHudCoreState` (Demo: Phase none,
 *    kein Name, keine HP).
 * 2. Draw-Pfad (K2): `hudViewModelWithBoss` erzeugt aus den Live-Feldern ein
 *    Banner-ViewModel (Name groß, HP-Blöcke); ohne Boss-Felder bleibt
 *    vm.boss null (Demo-Pfad op-identisch, kein Doppelbau).
 * 3. Verkabelungs-Wächter (Rohtext-Muster wie tests/render3d-sim-bind.test.ts):
 *    main.ts verdrahtet hudSource live (bindSource.bossView), zeichnet über
 *    hudViewModelWithBoss und exponiert post.tSec/renderMs (__lf3d.post).
 * 4. post.render-tSec (K3): tSec ist die tick-gebundene Sim-Zeit (keine
 *    Konstante, folgt dem Tick-Generator).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { createSimBindSource, SIM_BIND_SEED, SimBindSource } from "../src/render3d/simSource";
import { BOSS_ANNOUNCE_LEAD_S, liveBossBannerFields } from "../src/render3d/main";
import { demoHudCoreState, hudViewModelWithBoss } from "../src/render3d/hud";
import { BOSSES } from "../src/data/bosses";
import { SIM_TICK_HZ } from "../src/sim/clock";

/** Spielt EXAKT `seconds` Sim-Sekunden (tick-weise — SimClock.advance ist
 * pro Aufruf auf 5 Ticks gedeckelt, Spiral-of-death-Schutz clock.ts). */
function playSeconds(src: SimBindSource, seconds: number): void {
  const ticks = Math.round(seconds * SIM_TICK_HZ);
  for (let i = 0; i < ticks; i++) src.stepTick();
}

const MAIN_SOURCE = render3dMainSource();

describe("K1 Live-Quelle: BossMirror → Boss-Banner-Felder (Seed 90210, deterministisch)", () => {
  it("ohne Boss: Countdown aus dem echten Schedule, NICHT aus dem 300-s-Demo-Zyklus", () => {
    const src = createSimBindSource();
    // Fester Seed (Label-Vertrag wie tests/render3d-sim-bind.test.ts)
    expect(src.label).toContain(String(SIM_BIND_SEED));
    playSeconds(src, 120.5);
    const live = liveBossBannerFields(src.bossView, src.view.time);
    // Echter Schedule: Boss 0 fällig bei 300 s → ceil(300 − 120,5) = 180
    expect(live.bossPhase).toBe("none");
    expect(live.nextBossIn_s).toBe(180);
    expect(live.bossName).toBeUndefined();
    expect(live.bossHpRatio).toBeUndefined();
    // Live-Felder ≠ Demo-Felder: die Legacy-Demo hat KEINE Countdown-Quelle
    const demo = demoHudCoreState(src.view.time);
    expect(demo.bossPhase).toBe("none");
    expect(demo.nextBossIn_s).toBeUndefined();
  });

  it("bei Spawn: echte Felder (Name 'Moorkönigin', HP-Ratio) statt Demo-Daten", () => {
    const src = createSimBindSource();
    playSeconds(src, 120.5);
    src.debugSpawnBoss(0); // deterministisch, kein RNG-Verbrauch
    const live = liveBossBannerFields(src.bossView, src.view.time);
    expect(live.bossPhase).toBe("active");
    expect(live.bossName).toBe(BOSSES[0].name); // "Moorkönigin" — aus der Sim, nicht DEMO_BOSS_NAME
    expect(live.bossName).not.toBe(demoHudCoreState(0, "active").bossName);
    expect(live.bossHpRatio).toBe(1);
    expect(live.nextBossIn_s).toBeUndefined();
  });

  it("HP folgt dem Mirror tick-genau: hurtBoss senkt bossHpRatio", () => {
    const src = createSimBindSource();
    src.debugSpawnBoss(0);
    // K448: Moorqueen ist waehrend ihres 2,4-s-Auftritts unverwundbar; erst
    // danach nimmt hurtBoss Schaden (Testintent HP-Mirror bleibt).
    playSeconds(src, 3);
    src.hurtBoss(0, BOSSES[0].hp * 0.25);
    const live = liveBossBannerFields(src.bossView, src.view.time);
    expect(live.bossHpRatio).toBeCloseTo(0.75, 5);
    // Und dasselbe Feld ist im SoA-Mirror selbst so gepflegt (eine Quelle):
    expect(src.bossView.hpRatio[0]).toBeCloseTo(0.75, 5);
  });

  it("Announce-Fenster: kurz vor dem Schedule-Boss Phase announce mit echtem Namen", () => {
    const src = createSimBindSource();
    // Bis 291 s spielen: Boss 0 (300 s) noch nicht gespawnt, Rest = 9 s ≤ Lead.
    playSeconds(src, 291);
    expect(src.bossAliveCount()).toBe(0);
    const live = liveBossBannerFields(src.bossView, src.view.time);
    expect(live.bossPhase).toBe("announce");
    expect(live.bossName).toBe(BOSSES[0].name);
    expect(live.nextBossIn_s).toBeGreaterThan(0);
    expect(live.nextBossIn_s!).toBeLessThanOrEqual(BOSS_ANNOUNCE_LEAD_S);
    // Danach: echter Spawn über stepBossDirector → Phase active.
    playSeconds(src, 12);
    expect(src.bossAliveCount()).toBe(1);
    expect(liveBossBannerFields(src.bossView, src.view.time).bossPhase).toBe("active");
  });

  it("tSec-Quelle ist die tick-gebundene Sim-Zeit (K3-Vorarbeit, keine Konstante)", () => {
    const src = createSimBindSource();
    playSeconds(src, 2);
    const t0 = src.animTime();
    src.advance(1 / 60); // ein Frame-Dt → genau EIN fester Tick (Akkumulator)
    expect(src.tick.value).toBe(2 * SIM_TICK_HZ + 1);
    expect(src.animTime()).toBeCloseTo(t0 + 1 / 60, 5);
    expect(src.animTime()).toBeCloseTo(src.tick.value / SIM_TICK_HZ, 5);
  });
});

describe("K2 Draw-Pfad: hudViewModelWithBoss über Live-Feldern", () => {
  it("active-Felder erzeugen ein Banner mit dem echten Namen + HP-Blöcken", () => {
    const src = createSimBindSource();
    src.debugSpawnBoss(1); // bone_lord (Forge-Typ)
    const state = { ...demoHudCoreState(120.5), ...liveBossBannerFields(src.bossView, 120.5) };
    const vm = hudViewModelWithBoss(640, 360, state);
    expect(vm.boss).not.toBeNull();
    expect(vm.boss!.phase).toBe("active");
    expect(vm.boss!.title!.text).toBe(BOSSES[1].name.toUpperCase());
    expect(vm.boss!.blocks.length).toBeGreaterThan(0);
  });

  it("Demo-Pfad ohne Boss-Felder bleibt ohne Banner (op-identisch, kein Doppelbau)", () => {
    const vm = hudViewModelWithBoss(640, 360, demoHudCoreState(120.5));
    expect(vm.boss).toBeNull();
  });
});

describe("K4 Verkabelungs-Wächter (Rohtext-Muster, wie tests/render3d-sim-bind.test.ts)", () => {
  it("main.ts: hudSource liest je Frame den BossMirror; Demo-Fallback bleibt getrennt", () => {
    // Live-Pfad: Bind-Quelle → liveBossBannerFields(bossView, Sim-Zeit)
    expect(MAIN_SOURCE).toContain("liveBossBannerFields(bindSource.bossView, sim.time)");
    // Demo-Pfad UNVERÄNDERT als Fallback ohne Bindung:
    expect(MAIN_SOURCE).toContain(": () => demoHudCoreState(sim.time)");
  });

  it("main.ts: Draw-Pfad über hudViewModelWithBoss (K2), Banner-Hook im Beleg", () => {
    // m11-render3d-entry-hud (AD-R1-Nachbesserung, d8c3206a9): das HUD-ViewModel
    // wird seitdem auf der ANZEIGE-Aufloesung geplant (hudRes = Anzeige-Gerätepixel,
    // 1:1-Raster) statt auf der Render-Aufloesung (lowRes). Der Vertrag dieses
    // Waechters (VM ueber hudViewModelWithBoss + Banner-Hook, kein Demo-Doppelbau)
    // ist unveraendert — nur die Dimensionsquelle ist jetzt explizit zulaessig.
    expect(MAIN_SOURCE).toMatch(
      /hudViewModelWithBoss\((?:lowRes|hudRes)\.w, (?:lowRes|hudRes)\.h, lastHudState\)/,
    );
    expect(MAIN_SOURCE).toContain("banner: () => ctx.hud.lastHudBanner");
  });

  it("main.ts: post.render-tSec als Messwert über __lf3d.post exponiert (K3)", () => {
    expect(MAIN_SOURCE).toContain("post: {");
    expect(MAIN_SOURCE).toContain("tSec: () => ctx.metrics.postTSec");
    expect(MAIN_SOURCE).toContain("renderMs: () => ({ avg: ctx.metrics.postRenderAvg, max: ctx.metrics.postRenderMax })");
    // Messwert, kein Verhalten-Change: post.render selbst bleibt 2-arg
    expect(MAIN_SOURCE).toContain("post.render(scene, camera);");
  });

  it("main.ts: syncMirror je Frame aus dem BossMirror (Muster scene-abnahme Z.180)", () => {
    expect(MAIN_SOURCE).toContain("bossLayer.syncMirror(bindSource.bossView");
    expect(MAIN_SOURCE).toContain("bossLayer.setLantern(lights.lantern.position)");
  });

  it("main.ts: Browser-Boot guarded — Modul für Tests importierbar (K4-Voraussetzung)", () => {
    expect(MAIN_SOURCE).toContain('if (typeof window !== "undefined") {');
    // v3 A3: keine modulweite location-Abfrage mehr; res ist ein Faktor 0.5..1.
    expect(MAIN_SOURCE).toContain("resFactorFromQuery(");
    expect(MAIN_SOURCE).not.toContain("typeof location === \"undefined\"");
  });
});
