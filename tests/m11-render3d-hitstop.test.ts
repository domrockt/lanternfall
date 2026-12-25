/**
 * K3 (m11-render3d-hitstop-lokal): Vertrag der lokalen Stop-Uhr + Determinismus.
 *
 * Gepinnt:
 *  (a) Kappung <= 0,12 s (v1 MAX_HITSTOP_SECONDS) und Nicht-Verlaengerung
 *      eines laufenden Stops (mergeHitStop-Semantik).
 *  (b) Cooldown zwischen zwei Stops (>= 250 ms; hier 3,5 s — Freeze-Anteil
 *      hart < 2 %).
 *  (c) consume/activeMs liefert nach Ablauf 0.
 *  (d) Determinismus: derselbe Sim-Input erreicht mit und ohne Stop dieselbe
 *      Schrittzahl und denselben Endzustand (Kills/Level/XP/Bosse/Positionen).
 *      Der Stop verschiebt nur Wanduhr — die Tickfolge bleibt bitgleich.
 *      Hinweis: die Bind-Sim fuehrt keine Spieler-HP (Gegner teilen im
 *      aktuellen Sim-Kern keinen Schaden aus); Endzustand = alle Zustaende,
 *      die es gibt.
 *  (e) `hitStop: false` (?hitstop=0) schaltet den Hook restlos ab.
 */
import { describe, expect, it } from "vitest";
import {
  HITSTOP_COOLDOWN_MS,
  HITSTOP_MAX_MS,
  HITSTOP_MS,
  HitStopClock,
  SimBindSource,
  createSimBindSource,
} from "../src/render3d/simSource";

interface EntityLike { alive?: boolean; hp: number; uid: number; x: number; y: number }

/** Endzustand, der ohne/mit Stop identisch sein muss. */
function snapshot(source: SimBindSource) {
  const raw = source as unknown as { entities: EntityLike[] };
  let hp = 0;
  let uid = 0;
  let x = 0;
  let y = 0;
  for (const e of raw.entities) {
    if (!e || e.alive === false) continue;
    hp += e.hp;
    uid += e.uid;
    x += e.x;
    y += e.y;
  }
  return {
    tick: source.tickNow(),
    level: source.level,
    xp: source.xp,
    kills: source.kills,
    alive: source.enemyCount(),
    bosses: source.bossesDefeatedCount,
    chests: source.chestsDroppedCount,
    enemySum: {
      hp: +hp.toFixed(4),
      uid,
      x: +x.toFixed(4),
      y: +y.toFixed(4),
    },
  };
}

/**
 * Faehrt eine Quelle bis `targetTick`. Ein laufender Stop ueberspringt den
 * `advance`-Aufruf komplett (main.ts-Vertrag) — kein dt-Nachholen.
 */
function driveTo(source: SimBindSource, targetTick: number): void {
  let advances = 0;
  const maxAdvances = targetTick * 50;
  while (source.tickNow() < targetTick && advances < maxAdvances) {
    // Warten auf das Stop-Ende zaehlt NICHT als Fortschritt (Busy-Wait auf
    // die Wanduhr, wie der rAF-Loop: der Frame wird nur uebersprungen).
    if (source.consumeHitStop(performance.now()) > 0) continue;
    source.advance(1 / 60);
    advances++;
  }
  expect(advances).toBeLessThan(maxAdvances);
}

describe("HitStopClock (K1, v1-Semantik)", () => {
  it("(a) kappt den Request auf HITSTOP_MAX_MS und verlaengert nicht", () => {
    const clock = new HitStopClock();
    expect(clock.request(0, 500)).toBe(true);
    expect(clock.stats.lastStopMs).toBe(HITSTOP_MAX_MS);
    expect(HITSTOP_MAX_MS).toBe(120);
    expect(clock.activeMs(0)).toBe(120);
    // Laufender Stop: zweiter Request wird verworfen, NICHT aufaddiert.
    expect(clock.request(10, HITSTOP_MS)).toBe(false);
    expect(clock.activeMs(10)).toBe(110);
    expect(clock.stats.rejectedRunning).toBe(1);
    expect(clock.stats.granted).toBe(1);
  });

  it("(b) Cooldown >= 250 ms nach Stop-Ende, dann wieder frei", () => {
    const clock = new HitStopClock();
    expect(HITSTOP_COOLDOWN_MS).toBeGreaterThanOrEqual(250);
    expect(clock.request(0, HITSTOP_MS)).toBe(true);
    const readyAt = HITSTOP_MS + HITSTOP_COOLDOWN_MS;
    expect(clock.activeMs(readyAt)).toBe(0);
    expect(clock.request(readyAt - 1, HITSTOP_MS)).toBe(false);
    expect(clock.stats.rejectedCooldown).toBe(1);
    expect(clock.request(readyAt, HITSTOP_MS)).toBe(true);
    expect(clock.stats.granted).toBe(2);
  });

  it("(c) activeMs liefert nach Ablauf 0; Quelle liefert 0 nach Ablauf", () => {
    const clock = new HitStopClock();
    clock.request(1000, HITSTOP_MS);
    expect(clock.activeMs(1000 + HITSTOP_MS - 1)).toBe(1);
    expect(clock.activeMs(1000 + HITSTOP_MS)).toBe(0);
    expect(clock.activeMs(9999)).toBe(0);

    const source = createSimBindSource(undefined, { combat: false });
    expect(source.requestHitStop(0, HITSTOP_MS)).toBe(true);
    expect(source.consumeHitStop(0)).toBe(HITSTOP_MS);
    expect(source.consumeHitStop(HITSTOP_MS)).toBe(0);
  });
});

describe("SimBindSource Hitstop (K1/K2)", () => {
  it("(d) Determinismus: Stop verschiebt Wanduhr, nicht Tickfolge/Endzustand", () => {
    const base = new SimBindSource(90210, { combat: "bot", hitStop: false });
    const stopped = new SimBindSource(90210, { combat: "bot", hitStop: true });
    const target = 1800; // 30 Sim-Sekunden, Bot mit 6 Evo-Waffen
    driveTo(base, target);
    driveTo(stopped, target);

    expect(stopped.tickNow()).toBe(base.tickNow());
    expect(snapshot(stopped)).toEqual(snapshot(base));
    // Der Stop wurde wirklich gespielt (nicht nur ein Flag).
    expect(stopped.hitStopStats.granted).toBeGreaterThan(0);
    expect(base.hitStopStats.requests).toBe(0);
  });

  it("(e) hitStop=false deaktiviert den Hook vollstaendig (?hitstop=0)", () => {
    const off = new SimBindSource(90210, { combat: "bot", hitStop: false });
    expect(off.hitStopOn).toBe(false);
    expect(off.requestHitStop(0, HITSTOP_MS)).toBe(false);
    expect(off.consumeHitStop(0)).toBe(0);
    driveTo(off, 600);
    // Treffer laufen (Kampf aktiv), aber KEIN Request erreicht die Uhr.
    expect(off.hitStopStats.requests).toBe(0);
    expect(off.hitStopStats.granted).toBe(0);

    // Laufzeit-Abschaltung stoppt auch einen aktiven Stop sofort.
    const on = new SimBindSource(90210, { combat: "bot", hitStop: true });
    expect(on.requestHitStop(0, HITSTOP_MS)).toBe(true);
    expect(on.consumeHitStop(0)).toBe(HITSTOP_MS);
    on.setHitStopEnabled(false);
    expect(on.consumeHitStop(0)).toBe(0);
    expect(on.hitStopStats.requests).toBe(0);
  });

  it("(e2) Default ist AN (Entry ohne ?hitstop=0)", () => {
    const on = new SimBindSource(90210, { combat: false });
    expect(on.hitStopOn).toBe(true);
    expect(createSimBindSource().hitStopOn).toBe(true);
    expect(createSimBindSource(undefined, { hitStop: false }).hitStopOn).toBe(false);
  });
});
