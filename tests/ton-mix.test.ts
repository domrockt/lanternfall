import { describe, expect, it } from "vitest";
import {
  BOSS_BEAT_SEC, BOSS_LOOP_SEC, MAX_VOICES_DESKTOP, MAX_VOICES_TABLET, PITCH_RANGE,
  STAGE_BAR_SEC, STAGE_COUNT, STAGE_LOOP_SEC, SWARM_THRESHOLD,
  busGain, duckGain, isSwarm, nextBoundary, panGain, pitchFactor, stageFor, voiceCapFor, voiceDecision,
} from "../src/audio/tonMix";
import {
  CREATURE_FAMILIES, ENEMY_FAMILY_BY_INDEX, familyForEnemyType,
} from "../src/audio/tonManifest";

describe("Ton-Mix: Stimmenobergrenze", () => {
  it("Tablet 16, Desktop 24, unbekannt fällt sicher auf 16", () => {
    expect(MAX_VOICES_TABLET).toBe(16);
    expect(MAX_VOICES_DESKTOP).toBe(24);
    expect(voiceCapFor("tablet")).toBe(16);
    expect(voiceCapFor("desktop")).toBe(24);
    expect(voiceCapFor(undefined)).toBe(16);
    expect(voiceCapFor("wasweissich")).toBe(16);
  });

  it("harte Grenze: nie mehr als 16 Stimmen gleichzeitig, auch mit Verdrängung", () => {
    const cap = voiceCapFor("tablet");
    const active: { priority: number }[] = [];
    const rand = (() => { let s = 12345; return () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296; })();
    for (let i = 0; i < 500; i++) {
      const priority = rand() < 0.7 ? 1 : rand() < 0.9 ? 2 : 3;
      const lower = active.some((v) => v.priority < priority);
      const d = voiceDecision(active.length, cap, priority, lower);
      if (d === "start") active.push({ priority });
      else if (d === "evict") {
        // älteste niederpriorere Stimme verdrängen (hier: erste passende)
        const idx = active.findIndex((v) => v.priority < priority);
        expect(idx).toBeGreaterThanOrEqual(0);
        active.splice(idx, 1);
        active.push({ priority });
      }
      expect(active.length).toBeLessThanOrEqual(cap);
      if (rand() < 0.25 && active.length > 0) active.shift(); // natürliches Ende
    }
    // Volle Kiste: Prio 1 wird verworfen, Prio 2 verdrängt 1:1.
    const full = Array.from({ length: cap }, () => ({ priority: 1 }));
    expect(voiceDecision(cap, cap, 1, true)).toBe("drop");
    expect(voiceDecision(cap, cap, 2, true)).toBe("evict");
    expect(voiceDecision(cap, cap, 2, false)).toBe("drop");
  });

  it("Schwarmgrenze: ab 6 Tieren Schwarmklang statt Einzelstimmen", () => {
    expect(isSwarm(SWARM_THRESHOLD - 1)).toBe(false);
    expect(isSwarm(SWARM_THRESHOLD)).toBe(true);
    expect(isSwarm(500)).toBe(true);
  });
});

describe("Ton-Mix: Variation, Stufen, Ducking, Pan", () => {
  it("Tonhöhe bleibt in ±6 %", () => {
    expect(PITCH_RANGE).toBe(0.06);
    expect(pitchFactor(0)).toBeCloseTo(0.94, 9);
    expect(pitchFactor(1)).toBeCloseTo(1.06, 9);
    expect(pitchFactor(0.5)).toBe(1);
    for (let i = 0; i <= 100; i++) {
      const f = pitchFactor(i / 100);
      expect(f).toBeGreaterThanOrEqual(0.94 - 1e-12);
      expect(f).toBeLessThanOrEqual(1.06 + 1e-12);
    }
    expect(pitchFactor(Number.NaN)).toBe(1);
  });

  it("4 Musikstufen wachsen monoton mit Minute und Gegnerzahl", () => {
    expect(STAGE_COUNT).toBe(4);
    expect(STAGE_LOOP_SEC).toBe(STAGE_BAR_SEC * 8);
    expect(stageFor(0, 0)).toBe(1);
    expect(stageFor(0, 4.9)).toBe(1);
    expect(stageFor(0, 5)).toBe(2);
    expect(stageFor(20, 0)).toBe(2);
    expect(stageFor(0, 12)).toBe(3);
    expect(stageFor(80, 0)).toBe(3);
    expect(stageFor(0, 20)).toBe(4);
    expect(stageFor(220, 0)).toBe(4);
    expect(stageFor(500, 30)).toBe(4);
    // monoton in beiden Achsen
    let prev = 0;
    for (let m = 0; m <= 30; m += 0.5) {
      const s = stageFor(0, m);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
    let prevE = 0;
    for (let e = 0; e <= 500; e += 10) {
      const s = stageFor(e, 0);
      expect(s).toBeGreaterThanOrEqual(prevE);
      prevE = s;
    }
    expect(stageFor(Number.NaN, Number.NaN)).toBe(1);
  });

  it("Ducking: Boss senkt Musik auf 0.55, Level-up auf 0.35, danach zurück auf 1", () => {
    expect(duckGain(10, { boss: false, levelupUntil: 0 })).toBe(1);
    expect(duckGain(10, { boss: true, levelupUntil: 0 })).toBe(0.55);
    expect(duckGain(9, { boss: false, levelupUntil: 10 })).toBe(0.35);
    expect(duckGain(9, { boss: true, levelupUntil: 10 })).toBe(0.35);
    expect(duckGain(11, { boss: true, levelupUntil: 10 })).toBe(0.55);
  });

  it("Pan und Entfernung: leise mit Abstand, Seite aus relX", () => {
    const near = panGain(0, 0, 26);
    expect(near.gain).toBe(1);
    expect(near.pan).toBe(0);
    const far = panGain(0, 40, 26);
    expect(far.gain).toBe(0);
    const right = panGain(10, 0, 26);
    const left = panGain(-10, 0, 26);
    expect(right.pan).toBeGreaterThan(0.5);
    expect(left.pan).toBeLessThan(-0.5);
    expect(right.gain).toBeCloseTo(left.gain, 9);
    expect(right.gain).toBeGreaterThan(0);
    expect(right.gain).toBeLessThan(1);
    expect(panGain(Number.NaN, 1, 26).pan).toBeGreaterThanOrEqual(-1);
  });

  it("Taktgenaue Übergänge: nächste Rastergrenze", () => {
    expect(BOSS_LOOP_SEC).toBeCloseTo(8 * 4 * BOSS_BEAT_SEC, 9);
    expect(nextBoundary(0, 0, 4)).toBe(4);
    expect(nextBoundary(3.9, 0, 4)).toBe(4);
    expect(nextBoundary(4, 0, 4)).toBe(8);
    expect(nextBoundary(5.2, 0, 4)).toBe(8);
    expect(nextBoundary(10, 2, 4)).toBe(14);
    expect(nextBoundary(5, 0, 0)).toBe(5);
  });

  it("Bus-Regler: Musik/Effekte/Umgebung skalieren, Mute schaltet auf 0", () => {
    expect(busGain(0.55, 1, false)).toBeCloseTo(0.55, 9);
    expect(busGain(0.8, 0.5, false)).toBeCloseTo(0.4, 9);
    expect(busGain(0.8, 0.5, true)).toBe(0);
    expect(busGain(Number.NaN, 0.5, false)).toBe(0);
    expect(busGain(2, 0.5, false)).toBeCloseTo(0.5, 9);
  });

  it("Alle 30 Gegner-Ids sind einer der 8 Rig-Familien zugeordnet", () => {
    expect(ENEMY_FAMILY_BY_INDEX).toHaveLength(30);
    const fams = new Set(ENEMY_FAMILY_BY_INDEX);
    const enemyFams = CREATURE_FAMILIES.filter((f) => f !== "moorqueen");
    expect([...fams].sort()).toEqual([...enemyFams].sort());
    for (let i = 0; i < 30; i++) expect(CREATURE_FAMILIES).toContain(familyForEnemyType(i));
    expect(familyForEnemyType(999)).toBe("wisp");
    expect(familyForEnemyType(-3)).toBe("rat");
  });
});
