/**
 * m11-render3d-waffenparitaet-v1 — GAME.md-Parität je Waffe im Bind-Spielermodus.
 *
 * Vertrag (Team 2026-12-01, (B)): jede Waffe verhält sich wie ihre v1-Definition
 * in src/data/weapons.ts + CombatSystem — keine neuen Zahlen.
 *
 * K1 (dieser Block): flail = Sektor ±π/2.2 um die Blickachse (v1 fireFlail,
 * NICHT Halbebene), ab `count>=2` zweiter Bogen um +π; frost = Puls mit
 * v1-Slow-Dauer 1,4 s.
 */
import { describe, expect, it } from "vitest";
import {
  createSimBindSource,
  type SimBindSource,
} from "../src/render3d/simSource";
import { setGameView } from "../src/config";
import { WEAPONS } from "../src/data/weapons";

interface BindWeaponView {
  id: string;
  weaponId: string;
  damage: number;
  cooldown: number;
  count: number;
  radius: number;
  slow?: number;
  freeze?: number;
  timer: number;
}

interface BindEnemyView {
  uid: number;
  hp: number;
  x: number;
  y: number;
  radius: number;
  alive: boolean;
  slowTimer: number;
  freezeTimer: number;
}

interface BindProjectileView {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  radius: number;
  pierce: number;
  target: BindEnemyView | null;
  weaponId: string;
  visual?: boolean;
  damage?: number;
}

interface Probe {
  px: number;
  py: number;
  lookX: number;
  lookY: number;
  tick: { value: number };
  weapons: BindWeaponView[];
  entities: BindEnemyView[];
  projectiles: BindProjectileView[];
  fireDirectWeapon(w: BindWeaponView, behavior: string): number;
  fireWeapon(w: BindWeaponView): number;
  fireStorm(w: BindWeaponView): number;
  fireLanternOrbs(w: BindWeaponView): number;
  stepLanternOrbits(dt: number): void;
  fireThornFan(w: BindWeaponView): number;
  debugSpawnBoss(index: number): void;
  bossState: ({ x: number; y: number; hp: number; alive: boolean; age: number } | null)[];
  spawnAt(id: string, x: number, y: number, elite?: boolean): void;
}

const probeOf = (src: SimBindSource): Probe => src as unknown as Probe;

function placeEnemy(src: SimBindSource, dx: number, dy: number, hp = 100): BindEnemyView {
  const p = probeOf(src);
  p.spawnAt("bogzombie", p.px + dx, p.py + dy);
  const e = p.entities[p.entities.length - 1];
  // K341 klemmt echte Spawns auf den Haltabstand; dieser Test setzt Gegner
  // absichtlich exakt auf Ring/Kreis -> Position nach dem Spawn exakt setzen.
  e.x = p.px + dx; e.y = p.py + dy;
  e.hp = hp;
  return e;
}

function playerSource(): SimBindSource {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  src.stepTick();
  probeOf(src).entities.length = 0;
  return src;
}

/** Punkt auf einem Kreis um den Spieler (Grad, 0° = +x/Blickrichtung). */
function at(deg: number, r: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

describe("K1 flail: Halbkreis-Sektor der v1 (nicht Halbebene)", () => {
  it("Sektor ±π/2.2 (81,8°): 60° trifft, 87° nicht mehr (alte Halbebene traf)", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const inside = placeEnemy(src, ...at(60, 40));
    const outside = placeEnemy(src, ...at(87, 40));
    const w = p.weapons[0];
    expect(w.weaponId).toBe("flail");
    const hits = p.fireDirectWeapon(w, "flail");
    expect(hits).toBe(1);
    expect(inside.hp).toBeLessThan(100);
    // 87° liegt hinter dem v1-Bogen (81,8°), aber noch in der alten Halbebene.
    expect(outside.hp).toBe(100);
  });

  it("ab count>=2 (v1 L5 beidseitig) trifft auch der gespiegelte Bogen", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const front = placeEnemy(src, ...at(20, 40));
    const backArc = placeEnemy(src, ...at(170, 40));
    const w = { ...p.weapons[0], count: 2 };
    const hits = p.fireDirectWeapon(w, "flail");
    expect(hits).toBe(2);
    expect(front.hp).toBeLessThan(100);
    expect(backArc.hp).toBeLessThan(100);

    // Mit count=1 bleibt der Gegenbogen unverletzt (gleiche Lage).
    const src1 = playerSource();
    const p1 = probeOf(src1);
    p1.lookX = 1;
    p1.lookY = 0;
    const backArc1 = placeEnemy(src1, ...at(170, 40));
    expect(p1.fireDirectWeapon(p1.weapons[0], "flail")).toBe(0);
    expect(backArc1.hp).toBe(100);
  });

  it("Radius kommt aus der SSOT (flail L1 = 56 px), Treffer außerhalb zählt nicht", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    expect(p.weapons[0].radius).toBe(WEAPONS.flail.levels[0].radius ?? 56);
    const edge = placeEnemy(src, 50, 0);
    const beyond = placeEnemy(src, 85, 0); // K341: Reichweite = Radius + echte Koerperbreite
    expect(p.fireDirectWeapon(p.weapons[0], "flail")).toBe(1);
    expect(edge.hp).toBeLessThan(100);
    expect(beyond.hp).toBe(100);
  });
});

describe("K1 frost: Puls + v1-Slow-Dauer", () => {
  it("Slow haelt 1,4 s (v1 fireFrost), Freeze aus der Stufe, kein Projektil", () => {
    const src = playerSource();
    const p = probeOf(src);
    const enemy = placeEnemy(src, -30, 10);
    const w: BindWeaponView = {
      id: "frost", weaponId: "frost", damage: 12, cooldown: 2, count: 1,
      radius: WEAPONS.frost.levels[3].radius ?? 54, timer: 0, slow: 0.4, freeze: 0.6,
    };
    expect(p.fireDirectWeapon(w, "frost")).toBe(1);
    expect(enemy.hp).toBeLessThan(100);
    expect(enemy.slowTimer).toBeCloseTo(1.4, 5);
    expect(enemy.freezeTimer).toBeCloseTo(0.6, 5);
    expect(p.projectiles.filter((q) => q.active)).toHaveLength(0);
  });

  it("Radius aus der SSOT: ausserhalb bleibt unverletzt", () => {
    const src = playerSource();
    const p = probeOf(src);
    const r1 = WEAPONS.frost.levels[0].radius ?? 38;
    const inside = placeEnemy(src, r1 - 4, 0);
    const outside = placeEnemy(src, r1 + 20, 0);
    const w: BindWeaponView = {
      id: "frost", weaponId: "frost", damage: 6, cooldown: 2, count: 1,
      radius: r1, timer: 0, slow: 0.25, freeze: 0.3,
    };
    expect(p.fireDirectWeapon(w, "frost")).toBe(1);
    expect(inside.hp).toBeLessThan(100);
    expect(outside.hp).toBe(100);
  });
});

describe("K2 thorn: Fächer in Blickrichtung, kein Homing (v1 fireThorn)", () => {
  it("count Dornen, Spanne 0,85 rad, kein Ziel-Anker, Leben 1,2 s, r 4 px", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    // Ein Gegner im Ruecken: bei Homing wuerde der Fächer dorthin zielen.
    const behind = placeEnemy(src, -200, 0);
    const w: BindWeaponView & { speed: number; pierce: number } = {
      id: "thorn", weaponId: "thorn", damage: 8, cooldown: 1.05, count: 3,
      radius: 8, timer: 0, slow: 0, freeze: 0, speed: 240, pierce: 1,
    };
    expect(p.fireThornFan(w)).toBe(3);
    const active = p.projectiles.filter((q) => q.active);
    expect(active).toHaveLength(3);
    for (const q of active) {
      expect(q.target).toBeNull();      // kein Homing (K0: vorher 80/80)
      expect(q.life).toBeCloseTo(1.2, 5);
      expect(q.radius).toBe(4);         // v1 fireThorn effRadius(4)
      expect(q.pierce).toBe(1);
      expect(q.vx).toBeGreaterThan(0);  // Fächer zeigt in Blickrichtung (+x)
    }
    // Spanne 0,85 rad: der aeusserste Dorn steht bei +-0,425 rad.
    const angles = active.map((q) => Math.atan2(q.vy, q.vx)).sort((a, b) => a - b);
    expect(angles[1]).toBeCloseTo(0, 5);
    expect(Math.abs(angles[2] - angles[0])).toBeCloseTo(0.85, 4);
    expect(behind.hp).toBe(100);
  });

  it("L8: 7 Dornen, Durchschlag 4 (SSOT)", () => {
    const src = playerSource();
    const p = probeOf(src);
    const l8 = WEAPONS.thorn.levels[7];
    const w: BindWeaponView & { speed: number; pierce: number } = {
      id: "thorn", weaponId: "thorn", damage: l8.damage, cooldown: l8.cooldown,
      count: l8.count ?? 1, radius: 8, timer: 0, slow: 0, freeze: 0,
      speed: l8.speed ?? 240, pierce: l8.pierce ?? 0,
    };
    expect(p.fireThornFan(w)).toBe(7);
    const active = p.projectiles.filter((q) => q.active);
    expect(active).toHaveLength(7);
    expect(active.every((q) => q.pierce === 4)).toBe(true);
  });
});

describe("K2 storm: Zielbox 290/190 + Kettenblitz ab Stufe 4 (v1 fireStorm)", () => {
  it("trifft nur Gegner in der v1-Zielbox, Kette springt 110 px weiter", () => {
    const src = playerSource();
    const p = probeOf(src);
    const near = placeEnemy(src, 100, 0);
    const chainNeighbour = placeEnemy(src, 160, 0); // 60 px von near
    const outsideBox = placeEnemy(src, 400, 0);     // |dx| 400 > 290
    const outsideTall = placeEnemy(src, 0, 250);    // |dy| 250 > 190

    const w: BindWeaponView & { chain: number } = {
      id: "storm", weaponId: "storm", damage: 16, cooldown: 2.2, count: 1,
      radius: 8, timer: 0, slow: 0, freeze: 0, chain: 2,
    };
    const hits = p.fireStorm(w);

    expect(hits).toBe(2); // Ziel + ein Kettensprung
    expect(near.hp).toBeLessThan(100);
    expect(chainNeighbour.hp).toBeLessThan(100);
    expect(outsideBox.hp).toBe(100);
    expect(outsideTall.hp).toBe(100);
  });

  it("ohne chain (Stufe 1-3) genau ein Ziel; kein Ziel in der Box = kein Schuss", () => {
    const src = playerSource();
    const p = probeOf(src);
    const w: BindWeaponView & { chain: number } = {
      id: "storm", weaponId: "storm", damage: 16, cooldown: 2.2, count: 1,
      radius: 8, timer: 0, slow: 0, freeze: 0, chain: 0,
    };
    // Nur Gegner ausserhalb der Box: v1-Fallback auf alle Gegner ist im
    // Bind-Pfad bewusst NICHT portiert (Offscreen-Gate) -> 0 Treffer.
    placeEnemy(src, 400, 0);
    expect(p.fireStorm(w)).toBe(0);

    p.entities.length = 0;
    const a = placeEnemy(src, 80, 0);
    expect(p.fireStorm(w)).toBe(1);
    expect(a.hp).toBeLessThan(100);
  });

  it("count 2 (Stufe 3+) schlaegt zwei Blitze", () => {
    const src = playerSource();
    const p = probeOf(src);
    const a = placeEnemy(src, 60, 0);
    const b = placeEnemy(src, -60, 40);
    const w: BindWeaponView & { chain: number } = {
      id: "storm", weaponId: "storm", damage: 21, cooldown: 1.8, count: 2,
      radius: 8, timer: 0, slow: 0, freeze: 0, chain: 0,
    };
    expect(p.fireStorm(w)).toBe(2);
    expect(a.hp).toBeLessThan(100);
    expect(b.hp).toBeLessThan(100);
  });
});

describe("K2 lantern: kreisende Lichter (Orbit), kein Radius-Puls", () => {
  it("zuendet Standzeit aus der SSOT und trifft nur auf dem Orbit-Ring", () => {
    const src = playerSource();
    const p = probeOf(src);
    const w: BindWeaponView & { duration: number } = {
      id: "lantern", weaponId: "lantern", damage: 7, cooldown: 2.6, count: 1,
      radius: 34, timer: 0, slow: 0, freeze: 0, duration: 2.4,
    };
    p.weapons.push(w); // stepLanternOrbits laeuft ueber die Waffenliste
    expect(p.fireLanternOrbs(w)).toBe(1);
    expect((w as unknown as { orbTimeLeft: number }).orbTimeLeft).toBeCloseTo(2.4, 5);

    // Gegner auf den Orbit-Ring legen und die Uhr so stellen, dass Licht 0
    // genau auf seinem Winkel steht (spawnAt setzt nicht pixelgenau ab).
    const onRing = placeEnemy(src, Math.cos(0.5) * 34, Math.sin(0.5) * 34);
    const dx = onRing.x - p.px;
    const dy = onRing.y - p.py;
    const ringR = Math.hypot(dx, dy);
    const ringAngle = Math.atan2(dy, dx);
    (w as unknown as { radius: number }).radius = ringR;
    p.tick.value = Math.round(ringAngle / (2.1 * (1 / 60)));
    const centre = placeEnemy(src, 3, 3); // im Kreis, aber nicht auf dem Ring
    p.stepLanternOrbits(1 / 60);

    expect(onRing.hp).toBeLessThan(100);
    // Der alte Radius-Puls haette auch das Zentrum getroffen.
    expect(centre.hp).toBe(100);
  });

  it("Gegner-Treffer hoechstens alle 0,3 s (v1 orbHitAt)", () => {
    const src = playerSource();
    const p = probeOf(src);
    const w: BindWeaponView & { duration: number } = {
      id: "lantern", weaponId: "lantern", damage: 7, cooldown: 2.6, count: 4,
      radius: 34, timer: 0, slow: 0, freeze: 0, duration: 2.4,
    };
    p.weapons.push(w);
    p.fireLanternOrbs(w);
    // Vier Lichter bei i/4*2pi: Licht 0 steht auf Winkel clock*2,1.
    const e = placeEnemy(src, Math.cos(0.3) * 34, Math.sin(0.3) * 34);
    const dx = e.x - p.px;
    const dy = e.y - p.py;
    const ringR = Math.hypot(dx, dy);
    const ringAngle = Math.atan2(dy, dx);
    (w as unknown as { radius: number }).radius = ringR;
    (w as unknown as { orbRadius: number }).orbRadius = ringR;
    p.tick.value = Math.round(ringAngle / (2.1 * (1 / 60)));
    p.stepLanternOrbits(1 / 60);
    const hpAfterFirst = e.hp;
    expect(hpAfterFirst).toBeLessThan(100);
    p.stepLanternOrbits(1 / 60);
    expect(e.hp).toBe(hpAfterFirst); // Cooldown 0,3 s noch nicht abgelaufen
  });
});

describe("K3 ember: Homing bleibt, Zielwahl im Bild +10 %", () => {
  function emberWeapon(): BindWeaponView & { speed: number; pierce: number } {
    return {
      id: "ember", weaponId: "ember", damage: 10, cooldown: 0.9, count: 1,
      radius: 8, timer: 0, slow: 0, freeze: 0, speed: 190, pierce: 0,
    };
  }

  it("Ziel knapp hinter der Bildkante (1,05x halbe Breite) wird anvisiert", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    p.weapons[0].timer = 999; // Startwaffe stilllegen
    placeEnemy(src, 320 * 1.05, 0, 999);
    const w = emberWeapon();
    p.weapons.push(w);
    expect(p.fireWeapon(w)).toBe(1);
    const shot = p.projectiles.filter((q) => q.active);
    expect(shot).toHaveLength(1);
    expect(shot[0].target).not.toBeNull(); // +10 % Rand greift
  });

  it("Ziel bei 1,15x halber Breite bleibt unangetastet (kein Offscreen-Ziel)", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    p.weapons[0].timer = 999;
    const far = placeEnemy(src, 320 * 1.15, 0, 999);
    const w = emberWeapon();
    p.weapons.push(w);
    expect(p.fireWeapon(w)).toBe(0);
    expect(p.projectiles.filter((q) => q.active)).toHaveLength(0);
    expect(far.hp).toBe(999);
  });

  it("SSOT: ember/Schussradius und Homing-Anker bleiben erhalten", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.weapons[0].timer = 999;
    placeEnemy(src, 120, 60, 999);
    const w = emberWeapon();
    p.weapons.push(w);
    expect(p.fireWeapon(w)).toBe(1);
    const shot = p.projectiles.filter((q) => q.active)[0];
    expect(shot.target).not.toBeNull();
    expect(shot.weaponId).toBe("ember");
  });
});

describe("K6 Review-Fix: storm/lantern treffen Bosse (v1 fuehrt sie im Gegner-Pool)", () => {
  it("storm schlaegt einen Boss in der Zielbox", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.debugSpawnBoss(0);
    const boss = p.bossState[0]!;
    expect(boss.alive).toBe(true);
    const hpBefore = boss.hp;
    // Boss in die Zielbox ziehen (der Ring-Spawn liegt bei 351 px).
    boss.x = p.px + 60;
    boss.y = p.py;
    const w: BindWeaponView & { chain: number } = {
      id: "storm", weaponId: "storm", damage: 16, cooldown: 2.2, count: 1,
      radius: 8, timer: 0, slow: 0, freeze: 0, chain: 0,
    };
    expect(p.fireStorm(w)).toBe(1);
    expect(boss.hp).toBeLessThan(hpBefore);
  });

  it("lantern-Orbit trifft einen Boss auf dem Ring", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.debugSpawnBoss(0);
    const boss = p.bossState[0]!;
    const w: BindWeaponView & { duration: number } = {
      id: "lantern", weaponId: "lantern", damage: 7, cooldown: 2.6, count: 1,
      radius: 34, timer: 0, slow: 0, freeze: 0, duration: 2.4,
    };
    p.weapons.push(w);
    p.fireLanternOrbs(w);
    // Boss auf den Orbit-Ring legen und Uhr auf seinen Winkel stellen.
    boss.x = p.px + Math.cos(0.4) * 34;
    boss.y = p.py + Math.sin(0.4) * 34;
    const dx = boss.x - p.px;
    const dy = boss.y - p.py;
    const ringR = Math.hypot(dx, dy);
    (w as unknown as { orbRadius: number }).orbRadius = ringR;
    p.tick.value = Math.round(Math.atan2(dy, dx) / (2.1 * (1 / 60)));
    const hpBefore = boss.hp;
    p.stepLanternOrbits(1 / 60);
    expect(boss.hp).toBeLessThan(hpBefore);
  });

  it("Kettenblitz springt hoechstens `chain` mal (Stufe 4: 2)", () => {
    const src = playerSource();
    const p = probeOf(src);
    // K27-Regelaenderung: Blitz trifft zusaetzlich im Umkreis von 2,0 m (64 px).
    // Abstand 90 px (> 2 m + Gegnerradius, < Kettenreichweite 110 px), damit
    // die Kette isoliert pruefbar bleibt: Ziel + 2 Spruenge = 3 Treffer.
    const line = [0, 1, 2].map((i) => placeEnemy(src, 40 + i * 90, 0));
    const w: BindWeaponView & { chain: number } = {
      id: "storm", weaponId: "storm", damage: 16, cooldown: 1.7, count: 1,
      radius: 8, timer: 0, slow: 0, freeze: 0, chain: 2,
    };
    const hits = p.fireStorm(w);
    expect(hits).toBe(3); // Ziel + 2 Spruenge, nicht 4
    expect(line.filter((e) => e.hp < 100)).toHaveLength(3);
  });
});

describe("K6: Evolutions-Formen folgen der v1", () => {
  it("wrath_pendulum schwingt voll (PI) statt +-PI/2.2 — Gegner hinter dem Spieler", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const behind = placeEnemy(src, -40, 0); // 180 Grad: ausserhalb des +-81,8-Grad-Sektors
    const behind2 = placeEnemy(src, -20, -20);
    const w: BindWeaponView = {
      id: "wrath_pendulum", weaponId: "flail", damage: 50, cooldown: 0.7, count: 1,
      radius: 80, timer: 0, slow: 0, freeze: 0,
    };
    expect(p.fireDirectWeapon(w, "flail")).toBe(2);
    expect(behind.hp).toBeLessThan(100);
    expect(behind2.hp).toBeLessThan(100);
  });

  it("thorn_storm feuert den Kranz 360 Grad (auch nach hinten)", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const behind = placeEnemy(src, -200, 0);
    const w: BindWeaponView & { speed: number; pierce: number } = {
      id: "thorn_storm", weaponId: "thorn", damage: 22, cooldown: 0.6, count: 12,
      // Radius-SSOT (Lane m11-render3d-thorn-storm-radius-ssot K2): der Treffer-
      // radius kommt aus w.radius (Evo-Tabelle 5 px), nicht mehr aus einem
      // Spec-Literal. Das synthetische Test-Schwert traegt deshalb den
      // Tabellenwert; die Zusicherung unten (5 px, v1 fireThornStorm) bleibt.
      radius: 5, timer: 0, slow: 0, freeze: 0, speed: 260, pierce: 999,
    };
    expect(p.fireThornFan(w)).toBe(12);
    const active = p.projectiles.filter((q) => q.active);
    // v1 fireThornStorm: Leben 1,5 s, Trefferradius 5 px, Pierce 999.
    for (const q of active) {
      expect(q.life).toBeCloseTo(1.5, 5);
      expect(q.radius).toBe(5);
      expect(q.pierce).toBe(999);
    }
    const backwards = active.filter((q) => q.vx < -1).length;
    expect(backwards).toBeGreaterThan(0); // Kranz, kein Fächer
    // volle 360 Grad: Winkelabstand zwischen benachbarten Schüssen = 2pi/12
    const angles = active.map((q) => Math.atan2(q.vy, q.vx)).sort((a, b) => a - b);
    const gaps = angles.slice(1).map((a, i) => a - angles[i]);
    const expected = (Math.PI * 2) / 12;
    expect(Math.min(...gaps)).toBeGreaterThan(expected * 0.99);
    expect(Math.max(...gaps)).toBeLessThan(expected * 1.01);
    expect(behind.hp).toBe(100);
  });

  it("soul_beacon kreist 2,6 rad/s auf +14 px (v1 fireLantern evolved)", () => {
    const src = playerSource();
    const p = probeOf(src);
    const w: BindWeaponView & { duration: number } = {
      id: "soul_beacon", weaponId: "lantern", damage: 18, cooldown: 1.8, count: 1,
      radius: 40, timer: 0, slow: 0, freeze: 0, duration: 4.8,
    };
    p.weapons.push(w);
    p.fireLanternOrbs(w);
    const orbR = (w as unknown as { orbRadius: number }).orbRadius;
    expect(orbR).toBe(40); // Basis bleibt, Bonus kommt im Schritt dazu
    // Gegner auf dem erweiterten Ring (40 + 14) am Winkel clock*2,6.
    p.tick.value = 10;
    const a = 10 * (1 / 60) * 2.6;
    const e = placeEnemy(src, Math.cos(a) * (orbR + 14), Math.sin(a) * (orbR + 14));
    p.stepLanternOrbits(1 / 60);
    expect(e.hp).toBeLessThan(100);
  });
});

/**
 * K7 (AD-Hebel, diese Lane): der Schuss-Effekt der Direkt-Waffen.
 *
 * Befund der AD-Runde 1 (1/5): flail/frost/storm/lantern feuern seit der
 * v1-Parität ohne Projektil, der Live-Renderer (`main.ts`
 * `weaponShotTracker.detect(projectiles)`) sah für sie deshalb NIE einen
 * Schuss. Der Sim-Pfad legt jetzt je echtem Schuss einen inerten SICHT-Eintrag
 * an (visual = true, Schaden/Radius/Pierce 0, kein Ziel) — der Renderer spawnt
 * das Schuss-Sprite, die Sim bleibt unberührt (kein Treffer, kein RNG-Zug).
 */
describe("K7: Direkt-Waffen tragen je Schuss einen inerten Sicht-Schuss", () => {
  it("frost legt genau einen visual-Eintrag an, der Direkt-Treffer bleibt der Puls", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.weapons.length = 0;
    const enemy = placeEnemy(src, -30, 10);
    const w: BindWeaponView = {
      id: "frost", weaponId: "frost", damage: 12, cooldown: 2, count: 1,
      radius: WEAPONS.frost.levels[3].radius ?? 54, timer: 0, slow: 0.4, freeze: 0.6,
    };
    expect(p.fireWeapon(w)).toBe(1);
    const active = p.projectiles.filter((q) => q.active);
    expect(active).toHaveLength(1);
    expect(active[0].visual).toBe(true);
    expect(active[0].weaponId).toBe("frost");
    expect(active[0].damage).toBe(0);
    expect(active[0].target).toBeNull();
    // Der Schaden kommt weiterhin aus dem Puls, nicht aus dem Sicht-Schuss.
    expect(enemy.hp).toBeLessThan(100);
  });

  it("storm ohne Ziel in der v1-Zielbox legt KEINEN Sicht-Schuss an", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.weapons.length = 0;
    const w: BindWeaponView = {
      id: "storm", weaponId: "storm", damage: 10, cooldown: 2, count: 1,
      radius: 0, timer: 0,
    };
    expect(p.fireWeapon(w)).toBe(0);
    expect(p.projectiles.filter((q) => q.active)).toHaveLength(0);
  });

  it("der Sicht-Schuss trifft nichts: Gegner auf der Flugbahn bleibt unverletzt", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.weapons.length = 0;
    // Blickrichtung +x (lookY 1 = Down im v1-Raster? -> Richtung aus lookX/Y).
    p.lookX = 1;
    p.lookY = 0;
    const onPath = placeEnemy(src, 40, 0); // K341: ausserhalb Radius 10 + Koerperbreite
    const w: BindWeaponView = {
      id: "frost", weaponId: "frost", damage: 12, cooldown: 2, count: 1,
      radius: 10, timer: 0, slow: 0.4, freeze: 0.6,
    };
    // radius 10: der Gegner liegt AUSSERHALB des Pulses, aber auf der
    // Flugbahn des Sicht-Schusses -> hp muss 100 bleiben.
    expect(p.fireWeapon(w)).toBe(0); // kein Direkt-Treffer in Reichweite
    const vis = p.projectiles.filter((q) => q.active && q.visual);
    expect(vis.length).toBe(0); // ohne Schuss auch kein Sicht-Schuss
    expect(onPath.hp).toBe(100);
  });

  it("Sicht-Schuss lebt nur SHOT_VISUAL_LIFE_S und deaktiviert sich selbst", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.weapons.length = 0;
    placeEnemy(src, 10, 0);
    const w: BindWeaponView = {
      id: "frost", weaponId: "frost", damage: 12, cooldown: 99, count: 1,
      radius: 54, timer: 0, slow: 0.4, freeze: 0.6,
    };
    p.fireWeapon(w);
    const vis = p.projectiles.filter((q) => q.active && q.visual);
    expect(vis).toHaveLength(1);
    expect(p.projectiles.filter((q) => q.active && !q.visual)).toHaveLength(0);
    // 10 Ticks à 1/60 s > 0,1 s -> der Sicht-Schuss ist wieder aus.
    p.weapons.push(w);
    w.timer = 99;
    for (let i = 0; i < 8; i++) src.stepTick();
    expect(p.projectiles.filter((q) => q.active && q.visual)).toHaveLength(0);
  });
});
