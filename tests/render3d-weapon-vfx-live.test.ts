/**
 * K3 Lane m11-render3d-weapon-vfx-live: Pin des LIVE-Waffen-VFX.
 *
 * Belegt:
 * 1. Delta-Detektor (WeaponShotTracker): nur NEU aktive Projektile zählen als
 *    Schuss; Baseline emittiert nicht (Anschluss an laufende Sim), ohne Events
 *    exakt 0, Reaktivierung eines Slots = neuer Schuss.
 * 2. Determinismus: zwei Läufe über dieselbe Projektilsatz-Folge liefern exakt
 *    dieselben Schüsse (Seed-Salt = Slot, keine RNG).
 * 3. Echter Sim-Pfad: aktivierte Combat-Bind-Quelle feuert Projektile, der
 *    Detektor liefert >= 1 Schuss (Grundlage für spawnWeaponFx in main.ts).
 * 4. Verkabelungs-Wächter (Rohtext-Muster der Sim-Bind-Tests): main.ts ruft
 *    spawnWeaponFx mit weaponVfxPlan(id) im Frame-Pfad, gated über ?fx=0, und
 *    schaltet für ?sim=bind den Combat-Opt-in frei (sonst kein Waffenfeuer).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import { createSimBindSource, enableBindCombat, type SimBindSource } from "../src/render3d/simSource";
import {
  WeaponShotTracker,
  LIVE_EVO_SIGNATURE_IDS,
  LIVE_EVO_ANGLE_DEG,
  LIVE_EVO_RADIUS_M,
  LIVE_EVO_RADIUS_STEP_M,
  LIVE_SHOT_MUZZLE_OFFSET_M,
  type LiveWeaponShot,
  type WeaponProjectileView,
} from "../src/render3d/main";
import { weaponVfxPlan } from "../src/render3d/weaponsVfx";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

function makeOut(cap = 16): LiveWeaponShot[] {
  const out: LiveWeaponShot[] = new Array(cap);
  for (let i = 0; i < cap; i++) out[i] = { weaponId: "", slot: 0, x: 0, y: 0, vx: 0, vy: 0 };
  return out;
}

function proj(active: boolean, weaponId = "ember", x = 0, y = 0, vx = 0, vy = 0, life = 2): WeaponProjectileView {
  return { active, weaponId, x, y, vx, vy, life };
}

describe("K3 WeaponShotTracker: Delta-Erkennung neuer Schüsse", () => {
  it("Baseline emittiert nicht, danach zählt genau der NEU aktive Slot", () => {
    const t = new WeaponShotTracker(8);
    const out = makeOut(8);
    // Baseline: ein Slot war schon aktiv (laufende Sim) → kein Schuss.
    expect(t.detect([proj(true), proj(false), proj(false)], out)).toBe(0);
    // Slot 1 feuert, Slot 0 bleibt aktiv (kein Doppel-Schuss).
    expect(t.detect([proj(true), proj(true, "frost", 5, 6), proj(false)], out)).toBe(1);
    expect(out[0]).toEqual({ weaponId: "frost", slot: 1, x: 5, y: 6, vx: 0, vy: 0 });
    // Unverändert → 0.
    expect(t.detect([proj(true), proj(true, "frost", 5, 6), proj(false)], out)).toBe(0);
  });

  it("ohne Events (alle Slots inaktiv) exakt 0", () => {
    const t = new WeaponShotTracker(8);
    const out = makeOut(8);
    expect(t.detect([proj(false), proj(false)], out)).toBe(0);
    expect(t.detect([proj(false), proj(false)], out)).toBe(0);
    expect(t.detect([], out)).toBe(0);
  });

  it("Reaktivierung eines Slots (Projektil stirbt, neuer Schuss) = neuer Schuss", () => {
    const t = new WeaponShotTracker(4);
    const out = makeOut(4);
    t.detect([proj(false)], out); // Baseline
    expect(t.detect([proj(true, "thorn", 1, 1)], out)).toBe(1);
    expect(t.detect([proj(false)], out)).toBe(0);
    expect(t.detect([proj(true, "lantern", 2, 2)], out)).toBe(1);
    expect(out[0]).toEqual({ weaponId: "lantern", slot: 0, x: 2, y: 2, vx: 0, vy: 0 });
  });

  it("Determinismus: gleiche Folge → identische Schüsse (zwei Läufe)", () => {
    const seq: WeaponProjectileView[][] = [
      [proj(false), proj(false), proj(false)],
      [proj(true, "ember", 10, 10), proj(false), proj(false)],
      [proj(true, "ember", 12, 10), proj(true, "frost", 3, 4), proj(false)],
      [proj(false), proj(true, "frost", 4, 4), proj(true, "flail", 7, 8)],
      [proj(true, "storm", 1, 1), proj(false), proj(true, "flail", 7, 8)],
    ];
    const run = (): LiveWeaponShot[] => {
      const t = new WeaponShotTracker(8);
      const out = makeOut(8);
      const seen: LiveWeaponShot[] = [];
      for (const frame of seq) {
        const n = t.detect(frame, out);
        for (let i = 0; i < n; i++) seen.push({ ...out[i] });
      }
      return seen;
    };
    const a = run();
    const b = run();
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(b).toEqual(a);
  });

  it("Slot-Reuse im selben Frame (Lebenszeit springt) = neuer Schuss", () => {
    const t = new WeaponShotTracker(4);
    const out = makeOut(4);
    t.detect([proj(true, "ember", 0, 0, 1, 0, 1.2)], out); // Baseline, halb verbraucht
    // Neuer Schuss belegt denselben Slot: life springt 1.2 -> 2.0
    expect(t.detect([proj(true, "frost", 9, 9, 0, 1, 2.0)], out)).toBe(1);
    expect(out[0].weaponId).toBe("frost");
    // Normaler Flug (life sinkt) = KEIN neuer Schuss
    expect(t.detect([proj(true, "frost", 9, 9, 0, 1, 1.97)], out)).toBe(0);
  });

  it("reset() setzt die Baseline zurück (nächster Sample emittiert nicht)", () => {
    const t = new WeaponShotTracker(4);
    const out = makeOut(4);
    t.detect([proj(true, "ember", 0, 0)], out);
    t.reset();
    expect(t.detect([proj(true, "ember", 0, 0)], out)).toBe(0);
  });

  it("defensiv: out kleiner als Treffer und Pool-Wachstum über Kapazität", () => {
    const t = new WeaponShotTracker(2);
    const small = makeOut(1);
    t.detect([proj(false), proj(false)], small);
    // Drei neue Schüsse, out hat nur 1 Platz -> kein Crash, 1 Treffer.
    expect(t.detect([proj(true, "ember", 1, 1), proj(true, "frost", 2, 2), proj(true, "flail", 3, 3)], small)).toBe(1);
    // Pool wächst über die Konstruktor-Kapazität -> nachziehen statt abschneiden.
    const t2 = new WeaponShotTracker(2);
    const grown = makeOut(8);
    t2.detect([proj(false), proj(false)], grown); // Baseline auf 2 Slots
    const big = [proj(false), proj(false), proj(true, "storm", 4, 4), proj(true, "thorn", 5, 5)];
    expect(t2.detect(big, grown)).toBe(2);
  });
});

describe("K3 echter Sim-Pfad: Combat-Bind-Quelle feuert, Detektor liefert Schüsse", () => {
  it("aktivierter Waffen-Auto-Bot erzeugt >= 1 erkannten Schuss", () => {
    // Opt-in der Quelle (dokumentiertes Muster des Fullrun-Guards).
    enableBindCombat();
    const src: SimBindSource = createSimBindSource();
    const pool = (src as unknown as { projectiles: WeaponProjectileView[] }).projectiles;
    const t = new WeaponShotTracker(512);
    const out = makeOut(512);
    let shots = 0;
    let ids = new Set<string>();
    // 4 Sim-Sekunden tick-weise: Wellen spawnen, Bot zielt und feuert.
    for (let i = 0; i < 4 * 60; i++) {
      src.stepTick();
      const n = t.detect(pool, out);
      for (let k = 0; k < n; k++) {
        shots++;
        ids.add(out[k].weaponId);
      }
    }
    expect(pool.length).toBeGreaterThan(0);
    expect(shots).toBeGreaterThanOrEqual(1);
    // Die Waffen-Id kommt aus dem echten Projektil (Basis-Waffe der 6 Evos).
    for (const id of ids) expect(weaponVfxPlan(id)).not.toBeNull();
  });
});

describe("K4c Evo-Signatur-Fächer: SSOT-Ableitung + Referenz-Geometrie", () => {
  it("genau die 6 Evolutions-Pläne (evolution=true), keine Basis-Waffe", () => {
    expect(LIVE_EVO_SIGNATURE_IDS.length).toBe(6);
    for (const id of LIVE_EVO_SIGNATURE_IDS) {
      expect(weaponVfxPlan(id)?.evolution).toBe(true);
      expect(weaponVfxPlan(id)).not.toBeNull();
    }
    expect(LIVE_EVO_ANGLE_DEG.length).toBe(LIVE_EVO_SIGNATURE_IDS.length);
  });

  it("Fächer/Radien/Mündungs-Offset sind endliche, plausible Werte", () => {
    expect(LIVE_EVO_ANGLE_DEG).toEqual([-60, -36, -12, 12, 36, 60]);
    expect(LIVE_EVO_RADIUS_M).toBeGreaterThan(0);
    expect(LIVE_EVO_RADIUS_STEP_M).toBeGreaterThan(0);
    expect(LIVE_SHOT_MUZZLE_OFFSET_M).toBeGreaterThan(0);
    expect(LIVE_SHOT_MUZZLE_OFFSET_M).toBeLessThan(3);
  });
});

describe("K2 Verkabelungs-Wächter: main.ts spawnt Waffen-VFX am echten Feuer", () => {
  it("spawnWeaponFx(weaponVfxPlan(id), …) im Frame-Pfad", () => {
    expect(MAIN_SOURCE).toContain('import { WEAPON_VFX_IDS, weaponVfxPlan } from "./weaponsVfx";');
    expect(MAIN_SOURCE).toContain("const plan = weaponVfxPlan(s.weaponId);");
    expect(MAIN_SOURCE).toContain("fx.spawnWeaponFx(plan, mx, mz, s.slot + 1);");
  });

  it("Mündungs-Offset + Evo-Signatur-Fächer im Frame-Pfad", () => {
    expect(MAIN_SOURCE).toContain("(s.vx / vlen) * LIVE_SHOT_MUZZLE_OFFSET_M");
    expect(MAIN_SOURCE).toContain("fx.spawnWeaponFx(plan, sim.playerX + Math.cos(a) * r, sim.playerZ + Math.sin(a) * r, i + 1);");
    expect(MAIN_SOURCE).toContain("maybeSpawnLiveEvoSignature();");
    expect(MAIN_SOURCE).toContain("LIVE_EVO_SIGNATURE_IDS.length");
  });

  it("Frame-Reihenfolge: Feed VOR fx.update (Quads rendern im selben Frame)", () => {
    const feed = MAIN_SOURCE.indexOf("feedLiveWeaponVfx(dt);");
    const update = MAIN_SOURCE.indexOf("fx.update(dt, camera);");
    expect(feed).toBeGreaterThan(0);
    expect(update).toBeGreaterThan(feed);
  });

  it("?fx=0 schaltet die Spawns ab", () => {
    expect(MAIN_SOURCE).toContain('const fxWeaponEnabled = q.get("fx") !== "0";');
    expect(MAIN_SOURCE).toContain("if (!fxWeaponEnabled) return;");
  });

  it("?sim=bind aktiviert den Combat-Opt-in (sonst kein Waffenfeuer)", () => {
    expect(MAIN_SOURCE).toContain("enableBindCombat");
    // Pin-Umstellung K2d (Lane m11-render3d-entry-spielerkampf, Dom 2026-12-01):
    // Der alte Pin wächterte WÖRTLICH den Bot-Default ("enableBindCombat();"
    // ohne Argument) — genau den Fehler, den Dom meldet ("Test-Charakter tötet
    // die Gegner zu schnell", K1-Probe: 1,00 Treffer/Kill, 0,03 Gegner im Bild).
    // Neues Soll: Spieler-Build ist Default, Bot nur noch auf ?combat=bot.
    expect(MAIN_SOURCE).toContain(
      'if (simBind && q.get("combat") !== "0") enableBindCombat(q.get("combat") === "bot" ? "bot" : "player");',
    );
  });

  it("Beleg-Hook __lf3d.weaponVfx vorhanden", () => {
    expect(MAIN_SOURCE).toContain("weaponVfx: {");
    expect(MAIN_SOURCE).toContain("spawns: () => weaponVfxSpawns,");
  });
});
