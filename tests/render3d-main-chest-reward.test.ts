/**
 * K4 Lane m11-render3d-main-chest-reward-target: Evolution-Annahme im Live-Pfad
 * an die Build-SSOT gebunden.
 *
 * Belegt:
 * 1. Verkabelungs-Wächter (Rohtext-Muster wie tests/main-bossmirror-live.test.ts):
 *    main.ts registriert beim Quellenbau `bindSource.chestRewardTarget` mit
 *    `getBuild: () => powerupsLayer.build` / `setBuild: (b) => { powerupsLayer.build = b; }`
 *    — exakt das Muster aus dem ChestRewardTarget-Kommentar in simSource.ts
 *    (Folgebedarf m11-sim-evo-chest-bind K4, requests.md 14:40Z).
 * 2. Consumer-Verhalten an Fixtures (node-seitig, kein window): eine echte
 *    SimBindSource mit Fixtur-Ziel wendet die Truhen-Belohnung auf den
 *    Fixtur-Build an (applyEvolution ersetzt die Basiswaffe, maxLevel) und ruft
 *    `setBuild` mit dem nächsten Build (immutable Datenmuster der Progressions-
 *    API). Der Quellen-Ring enthält das CHEST-Ereignis (Drain bleibt beim
 *    LEVEL_UP-Fanout — der Consumer wird beim Öffnen SOFORT gerufen).
 * 3. Fixtur-Vertrag: `getBuild() = null` → dokumentierter No-op (Öffnung +
 *    Ereignis + Telemetrie laufen, `setBuild` wird NICHT gerufen, keine
 *    erfundene SSOT).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import {
  createSimBindSource,
  type SimBindSource,
} from "../src/render3d/simSource";
import { SIM_EVENT, type SimEvent } from "../src/sim/events";
import type { ProgressionBuild } from "../src/sim/systems-progression";
import { EVOLUTIONS } from "../src/data/evolutions";
import { weaponDef } from "../src/data/weaponIds";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

/** Ember L8 + Tome L1 als Annahme-Build (Muster evo-hint-Probe, echte API-Form). */
const emberTomeBuild = (): ProgressionBuild => ({
  weapons: [{ id: "ember", level: 8, timer: 0 }],
  passives: [{ id: "tome", level: 1 }],
});

/** Fixtur-Ziel: hält EINEN Build-Verweis, protokolliert setBuild-Aufrufe. */
interface FixtureTarget {
  target: {
    getBuild(): ProgressionBuild | null;
    setBuild(build: ProgressionBuild): void;
  };
  setCalls: ProgressionBuild[];
  read(): ProgressionBuild | null;
}

const fixtureTarget = (build: ProgressionBuild | null): FixtureTarget => {
  let ref = build;
  const setCalls: ProgressionBuild[] = [];
  return {
    target: {
      getBuild: () => ref,
      setBuild: (b) => { ref = b; setCalls.push(b); },
    },
    setCalls,
    read: () => ref,
  };
};

const drainKinds = (src: SimBindSource): SimEvent[] => {
  const got: SimEvent[] = [];
  src.events.drain({ onSimEvent: (e) => got.push({ ...e }) });
  return got;
};

describe("K4 m11-render3d-main-chest-reward-target: main.ts-Registrierung (Build-SSOT)", () => {
  it("Rohtext-Pin: main.ts registriert bindSource.chestRewardTarget an powerupsLayer.build (Muster simSource.ts)", () => {
    // Die drei Vertragszeilen exakt nach dem ChestRewardTarget-Muster:
    expect(MAIN_SOURCE).toContain("bindSource.chestRewardTarget = {");
    expect(MAIN_SOURCE).toContain("getBuild: () => powerupsLayer.build,");
    expect(MAIN_SOURCE).toContain("setBuild: (b) => { powerupsLayer.build = b; },");
    // Wächter: die Registrierung hängt an der ECHTEN Bind-Quelle (nicht Mock):
    expect(MAIN_SOURCE).toContain("if (bindSource) {");
  });

  it("simSource.ts bietet den Anschluss (Konsum, Merge m11-sim-evo-chest-bind): Feld default null", () => {
    const SIM_SOURCE = readFileSync(
      fileURLToPath(new URL("../src/render3d/simSource.ts", import.meta.url)),
      "utf8",
    );
    expect(SIM_SOURCE).toContain("chestRewardTarget: ChestRewardTarget | null = null;");
  });
});

describe("K4 m11-render3d-main-chest-reward-target: Consumer-Verhalten an Fixtures", () => {
  it("Truhen-Öffnung → Rewards auf den Fixtur-Build, setBuild mit dem nächsten Build (immutable Progressions-API)", () => {
    const src = createSimBindSource();
    const fx = fixtureTarget(emberTomeBuild());
    src.chestRewardTarget = fx.target;

    expect(src.debugOpenChest()).toBe(true);

    // CHEST-Ereignis liegt im Quellen-Ring (Vertrag v1 Run.openChest); der
    // Consumer wird SOFORT gerufen (kein zweiter Drain neben dem LEVEL_UP-Fanout).
    const chestEvents = drainKinds(src).filter((e) => e.kind === SIM_EVENT.CHEST);
    expect(chestEvents.length).toBe(1);

    // applyEvolution hat die Basiswaffe ersetzt (Stufe = maxLevel, EVOLUTIONS-SSOT).
    const evoId = EVOLUTIONS.find((e) => e.baseWeapon === "ember")!.id;
    expect(src.chestOpenEvents[0].evolutionAccepted).toBe(evoId);
    expect(src.evolutionsAccepted).toEqual([{ id: evoId, tick: chestEvents[0].tick }]);

    // Fixtur-Build aktualisiert — genau EIN setBuild mit dem nächsten Build.
    expect(fx.setCalls.length).toBe(1);
    const after = fx.read()!;
    const slot = after.weapons.find((w) => w.id === evoId);
    expect(slot).toBeDefined();
    expect(slot!.level).toBe(weaponDef(evoId)!.maxLevel);
    expect(after.weapons.some((w) => w.id === "ember")).toBe(false);
    expect(after.passives.some((p) => p.id === "tome")).toBe(true);
    expect(fx.read()).not.toBe(emberTomeBuild()); // neue Referenz (immutable)
  });

  it("Fixtur getBuild() = null: dokumentierter No-op — Öffnung + Ereignis laufen, setBuild wird NICHT gerufen", () => {
    const src = createSimBindSource();
    const fx = fixtureTarget(null);
    src.chestRewardTarget = fx.target;

    expect(src.debugOpenChest()).toBe(true);
    expect(src.chestOpenEvents.length).toBe(1);
    expect(src.chestOpenEvents[0].rewards).toEqual([]);
    expect(src.chestOpenEvents[0].evolutionAccepted).toBe(null);
    expect(src.evolutionsAccepted).toEqual([]);
    expect(drainKinds(src).some((e) => e.kind === SIM_EVENT.CHEST)).toBe(true);
    expect(fx.setCalls.length).toBe(0);
    expect(fx.read()).toBe(null); // keine erfundene SSOT
  });
});
