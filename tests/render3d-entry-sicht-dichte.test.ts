/**
 * K2/K3 m11-render3d-entry-sicht-dichte: Waffenmodell je Waffe + Spawn-Ring.
 *
 * Befund (K1-Vorher-Probe, 3 Seeds × 0:00–3:00, 640×360): 91,6 % aller Kills
 * lagen AUSSERHALB des Bildes (Ø 0,13 Gegner im Bild), weil der Bind-Pfad JEDE
 * Waffe als Homing-Projektil feuerte — der v1-Kettenflegel (Nahkampf-Halbkreis
 * Radius 56 um den Spieler) wurde zum Geschoss mit 56 px Trefferradius und
 * 440 px Reichweite und tötete am 380-px-Spawnring.
 *
 * Gepinnt:
 * 1. flail (v1 "Halbkreis") und frost (v1 "Puls") treffen im Spielermodus DIREKT
 *    im Radius um den Spieler, ohne Projektil; andere Waffen bleiben Projektil.
 * 2. Halbkreis trifft nur in Blickrichtung, `count>=2` beidseitig (v1 L5).
 * 3. Kein Treffer außerhalb des v1-Radius (kein Offscreen-Kill am Spawnring).
 * 4. Bot-Modus unverändert: flail landet dort weiter als Projektil.
 * 5. Spawn-Ring ist an das Sichtfeld gebunden (<= 380, < halbe Diagonale @640).
 */
import { describe, expect, it } from "vitest";
import {
  createSimBindSource,
  spawnRingRadiusPx,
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
  timer: number;
}

interface BindEnemyView {
  uid: number;
  defIndex: number;
  elite: boolean;
  hp: number;
  x: number;
  y: number;
  radius: number;
  alive: boolean;
  slowTimer: number;
  freezeTimer: number;
}

interface Probe {
  px: number;
  py: number;
  lookX: number;
  lookY: number;
  weapons: BindWeaponView[];
  entities: BindEnemyView[];
  // K7 (Lane waffenparitaet): Direkt-Schuesse tragen einen inerten SICHT-Eintrag
  // (visual, Schaden 0, keine Kollision) fuer den Schuss-Effekt-Pfad — zaehlt
  // nicht als Waffen-Projektil.
  projectiles: { active: boolean; visual?: boolean }[];
  fireDirectWeapon(w: BindWeaponView, behavior: string): number;
  spawnAt(id: string, x: number, y: number, elite?: boolean): void;
  spawnRingRadiusPx?(): number;
}

const probeOf = (src: SimBindSource): Probe => src as unknown as Probe;

/** Platziert EINEN echten Gegner (voller BindEnemy-Record) am Offset. */
function placeEnemy(src: SimBindSource, dx: number, dy: number, hp = 100): BindEnemyView {
  const p = probeOf(src);
  p.spawnAt("bogzombie", p.px + dx, p.py + dy);
  const e = p.entities[p.entities.length - 1];
  e.hp = hp;
  return e;
}

function clearEnemies(src: SimBindSource): void {
  probeOf(src).entities.length = 0;
}

/** Frischer Spielermodus + Kampfsteuerung auf einen Tick vorbereitet. */
function playerSource(): SimBindSource {
  const src = createSimBindSource(101, { combat: "player" });
  // Ein Tick initialisiert Look-Richtung/Bewegung; danach nur noch Test-Gegner.
  src.stepTick();
  clearEnemies(src);
  return src;
}

describe("m11-entry-sicht-dichte: Waffenmodell je Waffe (K2)", () => {
  it("v1-Definition: flail = Halbkreis, frost = Puls, ember/thorn = Projektil", () => {
    expect(WEAPONS.flail.behavior).toBe("flail");
    expect(WEAPONS.frost.behavior).toBe("frost");
    expect(WEAPONS.ember.behavior).toBe("ember");
    expect(WEAPONS.thorn.behavior).toBe("thorn");
    // v1-Nahkampf/Puls haben kein `speed` (Radius um den Spieler).
    expect(WEAPONS.flail.levels[0].speed).toBeUndefined();
    expect(WEAPONS.frost.levels[0].speed).toBeUndefined();
    expect(WEAPONS.ember.levels[0].speed).toBeGreaterThan(0);
  });

  it("flail trifft im Spielermodus direkt im Halbkreis, ohne Projektil", () => {
    const src = playerSource();
    const p = probeOf(src);
    // Blickrichtung +x pinnen — der Tick hat sie überschrieben.
    p.lookX = 1;
    p.lookY = 0;
    const front = placeEnemy(src, 30, 0);
    const behind = placeEnemy(src, -30, 0);
    const far = placeEnemy(src, 300, 0);

    const w = p.weapons[0];
    expect(w.weaponId).toBe("flail");
    const hits = p.fireDirectWeapon(w, "flail");

    expect(hits).toBe(1);
    expect(front.hp).toBeLessThan(100);
    expect(behind.hp).toBe(100); // Halbkreis: hinter dem Spieler kein Treffer
    expect(far.hp).toBe(100);    // 300 px: weit außerhalb von radius 56
    expect(p.projectiles.filter((q) => q.active && !q.visual)).toHaveLength(0);
  });

  it("flail count>=2 (v1 L5 'beidseitig') trifft beide Halbkreise", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const front = placeEnemy(src, 30, 0);
    const behind = placeEnemy(src, -30, 0);
    const w = { ...p.weapons[0], count: 2 };
    const hits = p.fireDirectWeapon(w, "flail");
    expect(hits).toBe(2);
    expect(front.hp).toBeLessThan(100);
    expect(behind.hp).toBeLessThan(100);
  });

  it("frost wirkt als Puls um den Spieler (Kreis, Slow/Freeze), kein Projektil", () => {
    const src = playerSource();
    const p = probeOf(src);
    const enemy = placeEnemy(src, -40, 10);
    enemy.hp = 100;
    const w: BindWeaponView & { slow: number; freeze: number } = {
      id: "frost", weaponId: "frost", damage: 12, cooldown: 2, count: 1,
      radius: 60, timer: 0, slow: 0.5, freeze: 0.3,
    };
    const hits = p.fireDirectWeapon(w, "frost");

    expect(hits).toBe(1);
    expect(enemy.hp).toBeLessThan(100);
    expect(enemy.slowTimer).toBeGreaterThan(0);
    expect(p.projectiles.filter((q) => q.active && !q.visual)).toHaveLength(0);
  });

  it("Spielermodus: flail-Step tötet nur im Bild und erzeugt kein Projektil", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.weapons[0].timer = 0; // feuerbereit (der Init-Tick hat den Timer gestartet)
    // 30 px VOR dem Spieler (Blickrichtung des Bots) — Halbkreis trifft.
    const near = placeEnemy(src, p.lookX * 30, p.lookY * 30, 10);
    const outside = placeEnemy(src, p.lookX * 360, p.lookY * 360, 10); // alter Spawnring

    src.stepTick();

    expect(near.alive).toBe(false);
    expect(outside.hp).toBe(10); // 360 px > flail-Radius: kein Offscreen-Kill
    expect(p.projectiles.filter((q) => q.active && !q.visual)).toHaveLength(0);
  });

  it("Bot-Modus bleibt Projektil-Pfad (flail feuert dort als Geschoss)", () => {
    const src = createSimBindSource(101, { combat: "bot" });
    src.stepTick();
    clearEnemies(src);
    placeEnemy(src, 200, 0, 100);
    const p = probeOf(src);
    // Bot-Waffen feuern sofort (timer 0); nach einem Tick ist ein Projektil aktiv.
    src.stepTick();
    const active = p.projectiles.filter((q) => q.active).length;
    expect(active).toBeGreaterThan(0);
  });
});

describe("m11-entry-sicht-dichte: Spawn-Ring an das Sichtfeld (K3)", () => {
  it("Ring @640x360: 351 px — knapp HINTER dem Bildrand, unter der halben Diagonale", () => {
    setGameView(640, 360, 1);
    const r = spawnRingRadiusPx();
    expect(r).toBeCloseTo(351.15, 1);
    expect(r).toBeLessThan(Math.hypot(320, 180)); // 367 px: nicht mehr außerhalb der Diagonale
    expect(r).toBeGreaterThan(320);               // aber hinter der horizontalen Bildkante
    setGameView(640, 360, 1);
  });

  it("Ring @1280x720 bleibt an der Obergrenze 380 px", () => {
    setGameView(1280, 720, 1);
    expect(spawnRingRadiusPx()).toBe(380);
    setGameView(640, 360, 1);
  });

  it("Projektil zielt nur auf Gegner im Bild — kein Schuss auf den Spawnring", () => {
    setGameView(640, 360, 1);
    const src = playerSource();
    const p = probeOf(src);
    p.weapons[0].timer = 999; // flail (Direkttreffer) stilllegen
    p.weapons.push({
      id: "ember", weaponId: "ember", damage: 10, cooldown: 0.9,
      count: 1, radius: 8, timer: 0,
    } as unknown as BindWeaponView);
    placeEnemy(src, 360, 0, 999); // außerhalb des Bildes (halbe Breite 320)
    src.stepTick();
    expect(p.projectiles.filter((q) => q.active && !q.visual)).toHaveLength(0);

    placeEnemy(src, 200, 0, 999); // im Bild
    src.stepTick();
    expect(p.projectiles.filter((q) => q.active).length).toBeGreaterThan(0);
  });
});
