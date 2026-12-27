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
import { createSimBindSource, THORN_SPEC, THORN_STORM_SPEC } from "../src/render3d/simSource";
import { setGameView } from "../src/config";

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

/** Sicht der Probe auf die privaten Bind-Felder (Muster m11-waffen-dauer-mods). */
interface ProbeEnemy {
  uid: number; x: number; y: number; vx: number; vy: number; hp: number; alive: boolean;
}
interface ProbeSource {
  px: number; py: number;
  entities: ProbeEnemy[];
  projectiles: { active: boolean; visual: boolean; radius: number }[];
  weapons: { id: string; radius: number }[];
  stepTick(alpha?: number): void;
  spawnAt(id: string, x: number, y: number): void;
  addHitSink(sink: { onSimHit(): void }): boolean;
}

/**
 * K0-Paritaetsaufbau (scripts/m11-thorn-radius-probe.mjs, 1:1): Default-Charakter
 * (kael), keine Passives, thorn_storm L8, 12 stehende Gegner im 56-px-Ring,
 * 600 Ticks = 10 s. Treffer ueber den HIT-Sink (ueberlebte Treffer).
 */
function tenSecondHits(): { hits: number; projectileRadius: number | null; weaponRadius: number } {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  let build = { weapons: [{ id: "thorn_storm", level: 8, timer: 0 }], passives: [] as { id: string; level: number }[] };
  src.chestRewardTarget = { getBuild: () => build, setBuild: (b) => { build = b as typeof build; } };
  src.stepTick();
  const p = src as unknown as ProbeSource;
  p.entities.length = 0;
  const uids = new Set<number>();
  const base = new Map<number, { x: number; y: number }>();
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12;
    p.spawnAt("bogzombie", p.px + Math.cos(a) * 56, p.py + Math.sin(a) * 56);
    const e = p.entities[p.entities.length - 1];
    e.hp = 1e9;
    uids.add(e.uid);
    base.set(e.uid, { x: e.x, y: e.y });
  }
  let hits = 0;
  src.addHitSink({ onSimHit() { hits++; } });
  let projectileRadius: number | null = null;
  for (let t = 0; t < 600; t++) {
    for (let i = p.entities.length - 1; i >= 0; i--) {
      const e = p.entities[i];
      if (!uids.has(e.uid)) { p.entities.splice(i, 1); continue; }
      const b = base.get(e.uid)!;
      e.x = b.x; e.y = b.y; e.vx = 0; e.vy = 0; e.hp = 1e9; e.alive = true;
    }
    p.stepTick();
    if (projectileRadius === null) {
      const shot = p.projectiles.find((q) => q.active && !q.visual);
      if (shot) projectileRadius = shot.radius;
    }
  }
  return {
    hits,
    projectileRadius,
    weaponRadius: p.weapons.find((w) => w.id === "thorn_storm")!.radius,
  };
}

describe("thorn_storm Radius-Paritaet (K0/K2)", () => {
  it("Sim liest den Tabellenradius: w.radius = 5 und p.radius = 5 (Default, kael)", () => {
    const r = tenSecondHits();
    const tableLevel8 = EVOLUTION_WEAPONS.thorn_storm!.levels[7];
    expect(r.weaponRadius).toBe(tableLevel8.radius);
    expect(r.projectileRadius).toBe(tableLevel8.radius);
  });

  it("10-s-Trefferzahl Pin (K0-Baseline 125; v3 M2: 142; K341 R2: 215 mit +25 % Dornen-Tempo)", () => {
    // Baseline: (interner Beleg)
    // v3 M1: Skeleton-Fruehwelle aenderte die Zahl auf 124.
    // v3 M2 (bewusste Balance-Aenderung, LOG): Thorn-Sturm-Kranz folgt der
    // Blickrichtung (statt Vollkreis) -> 142 Treffer in 10 s.
    expect(tenSecondHits().hits).toBe(215);
  }, 30000);

  it("kein radius-Literal im thorn-Pfad: THORN_STORM_SPEC traegt nur Flugdaten", () => {
    // K2: der Spez-Radius ist entfernt (keine zweite Wahrheit). Der Treffer-
    // radius kommt ausschliesslich aus der Evo-Tabelle via w.radius.
    expect("radius" in THORN_STORM_SPEC).toBe(false);
    expect(THORN_STORM_SPEC.life).toBe(1.5);
    // Basis-thorn behaelt den v1-Radius 4 (src/data/weapons.ts ist nicht Claim).
    expect(THORN_SPEC.radius).toBe(4);
  });
});
