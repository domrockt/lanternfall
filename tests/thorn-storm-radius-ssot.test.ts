/**
 * m11-render3d-thorn-storm-radius-ssot — Trefferradius als Datentabelle (SSOT).
 *
 * Vertrag (Offener Punkt 2 der Lane m11-render3d-waffen-dauer-mods):
 * `thorn_storm` fuehrt seinen Projektil-Trefferradius in `EVOLUTION_WEAPONS`
 * (jede Stufe), nicht als Literal im Sim-Pfad. Jede implemented Evolution mit
 * Projektil-Behavior muss ihren Radius fuehren — der Guard wird rot, wenn eine
 * neue Evo/Stufe ohne `radius` dazukommt.
 *
 * Projektil-Behaviors im Bind-Dispatch (`simSource.ts`): `ember` (Homing-Salve
 * über `spawnProjectile` ohne Spec → `w.radius`) und `thorn`/`thorn_storm`
 * (Fächer/Kranz über `fireThornFan`). Sektor-/Puls-/Orbit-Evos
 * (wrath_pendulum/eternal_winter/thunder_seal/soul_beacon) tragen ihren Radius
 * ebenfalls in der Tabelle, sind aber keine Projektil-Waffen.
 */
import { describe, expect, it } from "vitest";
import { EVOLUTIONS } from "../src/data/evolutions";
import { EVOLUTION_WEAPONS } from "../src/data/evolution-weapons";
import { WEAPONS } from "../src/data/weapons";

/** Basiswaffen, deren Stufen als Projektil spawnen (fireWeapon-Dispatch). */
const PROJECTILE_BASE_WEAPONS = new Set(["ember", "thorn"]);

describe("thorn_storm Radius-SSOT", () => {
  it("jede implemented Evo mit Projektil-Behavior fuehrt radius auf jeder Stufe", () => {
    const projectileEvos = EVOLUTIONS.filter(
      (e) => e.implemented && PROJECTILE_BASE_WEAPONS.has(e.baseWeapon),
    );
    // Selbstschutz: der Guard darf nicht leer laufen.
    expect(projectileEvos.map((e) => e.id).sort()).toEqual(["phoenix", "thorn_storm"]);
    for (const evo of projectileEvos) {
      const def = EVOLUTION_WEAPONS[evo.id];
      expect(def, `${evo.id}: Evo-Tabelle fehlt`).toBeDefined();
      expect(def?.levels.length, `${evo.id}: 8 Stufen`).toBe(8);
      for (const level of def!.levels) {
        expect(
          typeof level.radius === "number" && level.radius > 0,
          `${evo.id} Stufe ${level.level}: radius fehlt/ungueltig (${String(level.radius)})`,
        ).toBe(true);
      }
    }
  });

  it("thorn_storm fuehrt den bisherigen Spec-Radius 5 px in allen 8 Stufen", () => {
    const levels = EVOLUTION_WEAPONS.thorn_storm?.levels ?? [];
    expect(levels.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const level of levels) expect(level.radius, `Stufe ${level.level}`).toBe(5);
  });

  it("phoenix fuehrt den bisherigen Default-Radius 8 px (deklarativ, bitgleich)", () => {
    // Vorher: kein radius → spawnProjectile nahm PROJECTILE_RADIUS_PX (8).
    // Der Tabellenwert ist exakt dieser Wert; effectiveRadius(8) = 8 ohne areaPct.
    const levels = EVOLUTION_WEAPONS.phoenix?.levels ?? [];
    expect(levels.length).toBe(8);
    for (const level of levels) expect(level.radius, `Stufe ${level.level}`).toBe(8);
  });

  it("Basis-thorn bleibt unberuehrt (Radius kommt aus THORN_SPEC, nicht dieser Tabelle)", () => {
    // src/data/weapons.ts ist nicht Claim dieser Lane — der Basis-Radius (4 px)
    // liegt weiter im Sim-Spec. Der Test haelt den Ist-Stand fest, damit ein
    // spaeterer Umbau die Basiswaffe bewusst mitnimmt.
    expect(WEAPONS.thorn.levels.every((l) => l.radius === undefined)).toBe(true);
  });
});
