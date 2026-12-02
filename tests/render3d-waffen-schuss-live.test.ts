/**
 * m11-render3d-waffen-schuss-live — K1: Direkt-Waffen (flail/frost) zeigen ihren
 * Schuss auch OHNE Treffer.
 *
 * K0-Befund (docs/lanes/m11-render3d-waffen-schuss-live.md): im Default-Lauf
 * hatten flail/frost in 10 s KEINEN Schuss-Sprite, weil `spawnShotVisual()`
 * (der einzige Trigger des Live-Renderers) nur bei `fireDirectWeapon() > 0`
 * lief. Zusätzlich setzte der Step-Loop den Cooldown nur bei Treffern zurück —
 * v1 ist rein timer-gebunden.
 *
 * Vertrag dieser Lane:
 *  - flail/frost feuern genau EINMAL je Cooldown, auch ohne Ziel (Timer).
 *  - ohne Treffer: genau EIN tick-gestempeltes Fire-Event, kein Sicht-Schuss.
 *  - mit Treffer: genau EIN Sicht-Schuss (Projektil-Pool), KEIN Fire-Event.
 *  => genau ein Sprite je Schuss, keine Doppel-Spur.
 */
import { describe, expect, it } from "vitest";
import { createSimBindSource, type SimBindSource, type BindFireEvent } from "../src/render3d/simSource";
import { setGameView } from "../src/config";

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

interface BindProjectileView {
  active: boolean;
  weaponId: string;
  visual?: boolean;
  life: number;
}

interface BindEnemyView {
  uid: number;
  hp: number;
  x: number;
  y: number;
  alive: boolean;
}

interface Probe {
  px: number;
  py: number;
  lookX: number;
  lookY: number;
  weapons: BindWeaponView[];
  entities: BindEnemyView[];
  projectiles: BindProjectileView[];
  spawnAt(id: string, x: number, y: number): void;
}

const probeOf = (src: SimBindSource): Probe => src as unknown as Probe;
const fireEventsOf = (src: SimBindSource): BindFireEvent[] =>
  (src as unknown as { fireEvents: BindFireEvent[] }).fireEvents;

/** Spielerquelle mit Startbuild (Kael = flail L1), Wellen raus. */
function playerSource(): SimBindSource {
  setGameView(640, 360, 1);
  const src = createSimBindSource(101, { combat: "player" });
  // OHNE stepTick: kein Vorab-Schuss im Sicht-Fenster (Throttle sauber).
  probeOf(src).entities.length = 0;
  return src;
}

function placeEnemy(src: SimBindSource, dx: number, dy: number, hp = 1e9): BindEnemyView {
  const p = probeOf(src);
  p.spawnAt("bogzombie", p.px + dx, p.py + dy);
  const e = p.entities[p.entities.length - 1];
  e.hp = hp;
  (e as unknown as { speed: number }).speed = 0; // Ziel bleibt im Radius
  return e;
}

const visualShots = (src: SimBindSource) =>
  probeOf(src).projectiles.filter((q) => q.active && q.visual);

describe("K1: flail/frost feuern timer-gebunden auch ohne Treffer", () => {
  it("flail ohne Ziel: ein Fire-Event je Cooldown (nicht je Tick), kein Sicht-Schuss", () => {
    const src = playerSource();
    const p = probeOf(src);
    expect(p.weapons[0].weaponId).toBe("flail");
    expect(fireEventsOf(src)).toHaveLength(0);

    // 5 s bei Cooldown 1,1 s -> 5 Schüsse (Alt-Verhalten ohne Fix: keiner).
    for (let t = 0; t < 300; t++) src.stepTick();
    const evs = fireEventsOf(src);
    expect(evs.length).toBeGreaterThanOrEqual(4);
    expect(evs.length).toBeLessThanOrEqual(6);
    for (const ev of evs) {
      expect(ev.weaponId).toBe("flail");
      expect(ev.tick).toBeGreaterThan(0);
      expect(Math.hypot(ev.dirX, ev.dirY)).toBeCloseTo(1, 6);
    }
    // Kein Treffer -> kein inertes Projektil (kein Doppel-Sprite).
    expect(visualShots(src)).toHaveLength(0);
  });

  it("frost ohne Ziel: Fire-Events tragen frost, Cooldown 2 s -> 2 Schüsse in 4,5 s", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.weapons.length = 0;
    p.weapons.push({
      id: "frost", weaponId: "frost", damage: 12, cooldown: 2, count: 1,
      radius: 38, slow: 0.4, freeze: 0.6, timer: 0,
    });
    for (let t = 0; t < 270; t++) src.stepTick();
    const evs = fireEventsOf(src).filter((e) => e.weaponId === "frost");
    expect(evs.length).toBeGreaterThanOrEqual(2);
    expect(evs.length).toBeLessThanOrEqual(3);
    expect(visualShots(src)).toHaveLength(0);
  });

  it("mit Treffer: genau ein Sicht-Schuss und KEIN Fire-Event (keine Doppel-Spur)", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    placeEnemy(src, 10, 0); // im flail-Radius L1 (56) + Gegnerradius
    src.stepTick();
    expect(visualShots(src)).toHaveLength(1);
    expect(visualShots(src)[0].weaponId).toBe("flail");
    expect(fireEventsOf(src)).toHaveLength(0);
  });

  it("Treffer/Fehlschuss im Wechsel: nie beide Pfade im selben Tick, Summe = Schüsse", () => {
    const src = playerSource();
    const p = probeOf(src);
    p.lookX = 1;
    p.lookY = 0;
    const e = placeEnemy(src, 20, 0);
    const prevVisual = new Uint8Array(600);
    let shots = 0;
    let doubles = 0;
    let prevEvents = fireEventsOf(src).length;
    for (let t = 0; t < 600; t++) {
      // Ziel nach 3 s aus dem Radius nehmen (Fehlschuss-Phase).
      if (t === 180) { e.x = p.px + 400; e.y = p.py; }
      src.stepTick();
      if (t === 180) { e.hp = 1e9; e.alive = true; }
      let newVisual = 0;
      for (let i = 0; i < p.projectiles.length; i++) {
        const active = p.projectiles[i].active && p.projectiles[i].visual === true;
        const now = active ? 1 : 0;
        if (now && !prevVisual[i]) newVisual++;
        prevVisual[i] = now;
      }
      const evs = fireEventsOf(src).length;
      const newEvents = evs - prevEvents;
      prevEvents = evs;
      shots += newVisual + newEvents;
      if (newVisual > 0 && newEvents > 0) doubles++;
    }
    // 10 s / 1,1 s ≈ 9 Schüsse; nie 600 (Retry je Tick).
    expect(shots).toBeGreaterThanOrEqual(8);
    expect(shots).toBeLessThanOrEqual(11);
    expect(doubles).toBe(0);
  });
});
