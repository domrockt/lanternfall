/**
 * M11 S3/S5-Fortsetzung (Lane m11-sim-boss-chest-port, Briefing K2): Truhe/XP
 * als dediziertes Sim-Modul — phaser-frei, 60-Hz-Takt (`src/sim/clock.ts`).
 *
 * Umfang (op-für-op zum m10/m11-Stand, KEIN Verhaltens-/Balance-Change):
 * - Öffnungs-Sequenz-Timing: die reine Timeline (`chestOpenTimeline`,
 *   `chestBurstSpec`, CHEST_*-Konstanten) bleibt SSOT in
 *   `src/logic/chest-reveal.ts` (Briefing: lesen, nicht ändern) und wird hier
 *   re-exportiert; die WELT-Sequenz (`ChestSystem.updateOpenings`: Glow/Lid/
 *   Burst/TTL-Übergänge) läuft als reiner SoA-Schritt (`stepChestOpenings`).
 * - Truhe-Spawn: `fairChestSpawn` + `ChestDirectorSoA` (SSOT
 *   `src/sim/systems-waves.ts`, Lane m11-split-systems-3) re-exportiert und
 *   zur Spawn-Stufe komponiert (`spawnBossChest`, op-für-op zu
 *   `ChestSystem.spawn` + `Run.collectKills` Boss-Zweig).
 * - XP-Gem-Vergabe: Drop-/Merge-/Sammlungs-Kern op-für-op aus
 *   `PickupSystem` (`drop`, `rollSize`, `mergeGemValues`, Magnet-/Dämpfungs-
 *   Kinematik, Ablauf-Merge, Cap-Verschmelzung) als `GemDirectorSoA` +
 *   `stepGems`. Death-Awards op-für-op zu `Run.collectKills`
 *   (`gemSizesForDeath`: 1 gewürfelter Kristall, Elite zusätzlich 2 große).
 *
 * Bewusst draußen (Phaser-nah, Adapter-Sache): Sprites/Texturen/Alpha,
 * Pools, Aufnahme-Momente (Powerup-FX), Audio, Arrow-Rendering.
 *
 * Import-Regel: ganz `src/sim` importiert nie `phaser`/`three`
 * (Guard: tests/sim-render-guard.test.ts + tests/sim-boss-chest-port.test.ts).
 * Abhängigkeiten sind rein: `src/logic/chest-reveal` (phaser-frei),
 * `src/sim/systems-waves` (GEMS/gemStageForValue/fairChestSpawn/ChestDirectorSoA).
 */
import {
  CHEST_OPEN_BEAM_MS,
  CHEST_OPEN_BURST_MS,
  CHEST_OPEN_LID_MS,
  CHEST_OPEN_REVEAL_MS,
  CHEST_OPENING_TTL_MS,
  CHEST_FINISH_BASE_MS,
  CHEST_SETTLE_BASE_MS,
  CHEST_SETTLE_STAGGER_MS,
  chestBurstSpec,
  chestOpenTimeline,
  type ChestBurstParticle,
  type ChestOpenStep,
  type ChestOpenStepName,
} from "../logic/chest-reveal";
import {
  ChestDirectorSoA,
  GEMS,
  gemStageForValue,
  fairChestSpawn,
  type FairChestSpawnOptions,
  type FairChestSpawnResult,
  type GemSize,
} from "./systems-waves";

// ── Re-Exports (SSOT chest-reveal + systems-waves) ───────────────────────────

export {
  CHEST_OPEN_BEAM_MS,
  CHEST_OPEN_BURST_MS,
  CHEST_OPEN_LID_MS,
  CHEST_OPEN_REVEAL_MS,
  CHEST_OPENING_TTL_MS,
  CHEST_FINISH_BASE_MS,
  CHEST_SETTLE_BASE_MS,
  CHEST_SETTLE_STAGGER_MS,
  chestBurstSpec,
  chestOpenTimeline,
};
export type { ChestBurstParticle, ChestOpenStep, ChestOpenStepName };
export { ChestDirectorSoA, fairChestSpawn, GEMS, gemStageForValue };
export type { FairChestSpawnOptions, FairChestSpawnResult, GemSize };

// ── Truhe-Spawn (op-für-op zu ChestSystem.spawn + Run.collectKills) ─────────

/**
 * Boss-Tod → Truhe: v1 spawnt GENAU EINE Truhe an der Todesposition
 * (`Run.collectKills`, Boss-Zweig) und zählt `chestsDropped += 1` —
 * `chestsDropped === bossesDefeated` in der v1-Referenz
 * (docs/baselines/m11-v1-fullrun-guard.json: 6/6).
 */
export const CHESTS_PER_BOSS_DEATH = 1;

/**
 * Komponierte Truhe-Spawn-Stufe, op-für-op zu `ChestSystem.spawn` (reiner
 * Teil): Fair-Position (`fairChestSpawn` — Kanten-Margin, Wasser-Ausschluss,
 * Spiral-Fallback, Dichte-Zelle) + simultaner Record in den SoA-Spiegel mit
 * exakt den v1-Rundungen (`Math.round(x)`, `Math.round(at*1000)/1000`).
 * `at` = Run-Zeit in Sekunden (v1: registry "lf-elapsed").
 */
export function spawnBossChest(
  director: ChestDirectorSoA,
  deathX: number,
  deathY: number,
  at: number,
  opts: FairChestSpawnOptions,
): FairChestSpawnResult {
  const fair = fairChestSpawn(deathX, deathY, opts);
  director.recordSpawn(fair.x, fair.y, at, fair.fromX, fair.fromY);
  return fair;
}

// ── Öffnungs-Sequenz (op-für-op zu ChestSystem.updateOpenings) ───────────────

/** Reiner Zustand einer laufenden Welt-Öffnung (v1: `ChestOpening`). */
export interface ChestOpeningSim {
  /** Millisekunden seit Öffnung. */
  ageMs: number;
  /** Deckel-Schritt erledigt (v1: `lidDone`). */
  lidDone: boolean;
  /** Burst-Schritt erledigt (v1: `burstDone`). */
  burstDone: boolean;
}

/** Welt-Sequenz-Übergänge eines Schritts (Panel folgt `chestOpenTimeline`). */
export type ChestOpenEventName = "lid" | "burst" | "finish";

export interface ChestOpenEvent {
  /** Index in das openings-Array VOR diesem Schritt (v1: reverse-Loop). */
  index: number;
  event: ChestOpenEventName;
}

/**
 * Glow-Phase 0..1 (v1: `ageMs / CHEST_PHASE_GLOW_END_MS`, geklemmt) — der
 * Adapter setzt daraus Alpha/Scale (Werte im Adapter, Regel hier).
 */
export function chestGlowPhase(ageMs: number): number {
  return Math.max(0, Math.min(1, ageMs / CHEST_OPEN_LID_MS));
}

/**
 * Ein Welt-Sequenz-Schritt, op-für-op zu `ChestSystem.updateOpenings`
 * (m10-Stand), in v1-Reihenfolge:
 * 1. Je Öffnung (REVERSE-Index, wie der v1-Loop): `ageMs += dtMs`; Deckel bei
 *    `>= CHEST_OPEN_LID_MS` (einmalig), Burst bei `>= CHEST_OPEN_BURST_MS`
 *    (einmalig), Ende bei `>= CHEST_OPENING_TTL_MS`.
 * 2. Beendete Öffnungen werden entfernt (v1: splice im Reverse-Loop —
 *    Reihenfolge der verbleibenden Öffnungen bleibt erhalten).
 *
 * Schreibt die Übergänge in `out` (Objekte je Übergang; für Null-Allokat im
 * Hot-Path kann der Aufrufer das Array wiederverwenden) und liefert deren
 * Anzahl. Der Adapter führt die Übergänge aus (Textur, Burst-Pool, Destroy) —
 * die REIHENFOLGE ist hier festgelegt und deterministisch.
 */
export function stepChestOpenings(
  openings: ChestOpeningSim[],
  dtMs: number,
  out: ChestOpenEvent[],
): number {
  let n = 0;
  for (let i = openings.length - 1; i >= 0; i--) {
    const o = openings[i];
    o.ageMs += dtMs;
    if (!o.lidDone && o.ageMs >= CHEST_OPEN_LID_MS) {
      o.lidDone = true;
      out[n++] = { index: i, event: "lid" };
    }
    if (!o.burstDone && o.ageMs >= CHEST_OPEN_BURST_MS) {
      o.burstDone = true;
      out[n++] = { index: i, event: "burst" };
    }
    if (o.ageMs >= CHEST_OPENING_TTL_MS) {
      out[n++] = { index: i, event: "finish" };
    }
  }
  // Beendete entfernen (vorwärts, Reihenfolge erhalten — Äquivalent zum
  // v1-Splice im Reverse-Loop).
  let w = 0;
  for (let i = 0; i < openings.length; i++) {
    if (openings[i].ageMs < CHEST_OPENING_TTL_MS) openings[w++] = openings[i];
  }
  openings.length = w;
  return n;
}

// ── XP-Gem-Vergabe (op-für-op zu PickupSystem) ───────────────────────────────

/** v1: PickupSystem.MAX_GEMS_DEFAULT (Start-Cap, vor LOD). */
export const MAX_GEMS_DEFAULT = 180;
/** v1: PickupSystem.MAX_VISIBLE_GEMS (harte Sichtbarkeitsgrenze). */
export const MAX_VISIBLE_GEMS = 120;
/** v1: Gem-Lebenszeit (Sekunden) — danach Übertrag auf den nächsten Kristall. */
export const GEM_LIFETIME_S = 90;
/** v1: Sammel-Abstand (px, strikt `<`). */
export const GEM_COLLECT_DIST_PX = 10;
/** v1: Magnet-Zielzeit — äußerster Rand in <= 0.4 s. */
export const GEM_MAGNET_DURATION_S = 0.4;
/** v1: Magnet-Radiusfaktor (2.2 × Pickup-Radius). */
export const GEM_MAGNET_RADIUS_FACTOR = 2.2;
/** v1: Magnet-Radius wächst bei vollem Feld bis +50 %. */
export const GEM_MAGNET_COUNT_SCALE = 0.5;
/** v1: Dämpfungs-Basis pro 60-Hz-Tick. */
export const GEM_DAMPING_60HZ = 0.96;
/** v1: Mindest-Cap der LOD-Skalierung. */
export const GEM_CAP_MIN = 24;

/** Reiner Gem-Zustand (v1: `GemRuntime` ohne Sprite). */
export interface GemSim {
  size: GemSize;
  value: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  active: boolean;
}

/** XP-Buchhaltung (v1: `PickupStats` + `pendingXp`). */
export interface GemStats {
  dropped: number;
  added: number;
  rejected: number;
  expired: number;
  mergedGems: number;
  mergedXp: number;
  spawnedXp: number;
  collected: number;
  collectedXp: number;
  grantedXp: number;
}

/** Ergebnis einer Wert-Verschmelzung (v1: `GemMerge`, op-für-op). */
export interface GemMerge {
  size: GemSize;
  value: number;
  credited: number;
}

/**
 * Zwei Kristall-Werte verschmelzen, op-für-op zu `PickupSystem.mergeGemValues`
 * (m10-Stand): kanonische Größe = größtmögliche `GEMS`-Stufe <= Summe,
 * Rest wird als `credited` sofort gutgeschrieben. `value + credited` ist
 * immer exakt die Summe der Eingangswerte.
 */
export function mergeGemValues(a: number, b: number): GemMerge {
  const total = Math.max(0, Math.floor(a)) + Math.max(0, Math.floor(b));
  const size: GemSize = gemStageForValue(total);
  const value = GEMS[size].value;
  return { size, value, credited: Math.max(0, total - value) };
}

/**
 * Größen-Würfel, op-für-op zu `PickupSystem.rollSize`: genau EIN
 * `rng.next()` je Aufruf, Gewichte aus `GEMS` (70/24/6).
 */
export function rollGemSize(rng: { next(): number }): GemSize {
  const total = GEMS.small.weight + GEMS.medium.weight + GEMS.large.weight;
  const r = rng.next() * total;
  if (r < GEMS.small.weight) return "small";
  if (r < GEMS.small.weight + GEMS.medium.weight) return "medium";
  return "large";
}

/**
 * Magnetradius, op-für-op zu `PickupSystem.magnetRadiusFor`: 2.2 × Radius,
 * bei vollem Feld bis +50 % (Deckel bremst die Sammelrate nicht aus).
 */
export function magnetRadiusFor(pickupRadius: number, gemCount = 0): number {
  const filled = Math.min(MAX_VISIBLE_GEMS, Math.max(0, gemCount)) / MAX_VISIBLE_GEMS;
  return Math.max(0, pickupRadius) * GEM_MAGNET_RADIUS_FACTOR * (1 + filled * GEM_MAGNET_COUNT_SCALE);
}

/**
 * Death-Awards, op-für-op zu `Run.collectKills`: JEDE Todesposition bekommt
 * genau einen gewürfelten Kristall (`rollGemSize`, ein RNG-Konsum); Elites
 * garantieren ZUSÄTZLICH 2 große Kristalle (ohne weiteren Wurf, in dieser
 * Reihenfolge). Liefert die Größen-Liste in Drop-Reihenfolge.
 */
export function gemSizesForDeath(rng: { next(): number }, elite: boolean): GemSize[] {
  const sizes: GemSize[] = [rollGemSize(rng)];
  if (elite) {
    sizes.push("large", "large");
  }
  return sizes;
}

/** Sammlungs-Ereignis eines Schritts (Adapter ruft damit applyXp/Audio). */
export interface GemCollectEvent {
  value: number;
  size: GemSize;
}

/** XP-Rest, den ein Schritt dem Spieler zuschreibt (v1: pendingXp-Flush). */
export interface GemStepResult {
  /** pendingXp-Rest aus Verschmelzungen, in diesem Schritt zugeschrieben. */
  grantedPendingXp: number;
  /** Sammlungen in v1-Reihenfolge (Reverse-Loop-Begegnung). */
  collects: GemCollectEvent[];
}

/**
 * XP-Gem-Director: Drop-/Merge-/Sammel-Kern als reiner SoA-Zustand, op-für-op
 * zu `PickupSystem` (m10-Stand). Kein Sprite, kein Pool — die `gems`-Liste
 * IST die Wahrheit (v1: Pool ist Speicherverwaltung, Semantik identisch).
 */
export class GemDirectorSoA {
  readonly gems: GemSim[] = [];
  readonly stats: GemStats = {
    dropped: 0, added: 0, rejected: 0, expired: 0, mergedGems: 0, mergedXp: 0,
    spawnedXp: 0, collected: 0, collectedXp: 0, grantedXp: 0,
  };
  /** Rest-XP aus Verschmelzungen (v1: `pendingXp`). */
  pendingXp = 0;
  /** Aktuelle Obergrenze (v1: min(MAX_GEMS_DEFAULT, MAX_VISIBLE_GEMS) = 120). */
  maxGems = Math.min(MAX_GEMS_DEFAULT, MAX_VISIBLE_GEMS);

  /**
   * Drop, op-für-op zu `PickupSystem.drop` (m10-Stand): XP wird NIEMALS
   * verworfen — bei vollem Feld verschmilzt der älteste Kristall mit dem
   * neuen Drop (kanonische Größe + Rest in `pendingXp`). RNG-Reihenfolge
   * wie v1: erst vx-, dann vy-Anteil (je ein `rng.next()`).
   */
  drop(x: number, y: number, size: GemSize, rng: { next(): number }): void {
    this.stats.dropped += 1;
    const meta = GEMS[size];
    this.stats.spawnedXp += meta.value;
    if (this.gems.length >= this.maxGems) {
      const oldest = this.gems.shift();
      if (!oldest) {
        this.stats.rejected += 1;
        return;
      }
      const merged = mergeGemValues(oldest.value, meta.value);
      oldest.size = merged.size;
      oldest.value = merged.value;
      oldest.vx = 0;
      oldest.vy = 0;
      oldest.age = 0;
      oldest.active = true;
      this.gems.push(oldest);
      this.pendingXp += merged.credited;
      this.stats.mergedGems += 1;
      this.stats.mergedXp += merged.credited;
      return;
    }
    this.stats.added += 1;
    this.gems.push({
      size,
      value: meta.value,
      x,
      y,
      vx: (rng.next() - 0.5) * 30,
      vy: (rng.next() - 0.5) * 30,
      active: true,
      age: 0,
    });
  }

  /**
   * Cap setzen, op-für-op zu `PickupSystem.setCap` (reiner Teil): nie über
   * die Sichtbarkeitsgrenze hinaus; Überzählige werden NICHT verworfen,
   * sondern paarweise verschmolzen (älteste zuerst, Rest-XP in pendingXp).
   * Danach ist `count <= cap` garantiert.
   */
  applyCap(cap: number): void {
    this.maxGems = Math.max(GEM_CAP_MIN, Math.min(MAX_VISIBLE_GEMS, Math.floor(cap)));
    while (this.gems.length > this.maxGems) {
      const oldest = this.gems.shift();
      if (!oldest) break;
      const next = this.gems.shift();
      if (!next) continue; // v1-Parität: ein Einzelner wird verworfen (auch
                           // sein XP — op-für-op PickupSystem.setCap).
      const merged = mergeGemValues(oldest.value, next.value);
      oldest.size = merged.size;
      oldest.value = merged.value;
      oldest.age = 0;
      this.gems.push(oldest);
      this.pendingXp += merged.credited;
      this.stats.mergedGems += 1;
      this.stats.mergedXp += merged.credited;
    }
  }

  /**
   * Ein Sim-Schritt, op-für-op zum Gem-Pfad von `PickupSystem.update`
   * (m10-Stand), in v1-Reihenfolge:
   * 1. pendingXp-Flush (Rest-XP sofort zuschreiben, kein Verlust) — die
   *    Summe liefert `grantedPendingXp` (Adapter ruft applyXp).
   * 2. Reverse-Loop je Kristall: `age += dt`; Ablauf bei `age > 90`
   *    (Wert geht per nearest-Merge auf den nächsten aktiven Kristall über,
   *    niemals verloren); Magnet-/Dämpfungs-Kinematik (Dämpfung
   *    0.96^(dt*60) — frame-/substep-unabhängig; Magnet = konstante
   *    Zielgeschwindigkeit radius/0.4 s, Schritt auf dist geklemmt);
   *    Sammlung bei dist < 10 (Distanz VOR der Bewegung, wie v1).
   */
  step(
    dt: number,
    playerX: number,
    playerY: number,
    pickupRadius: number,
    collects: GemCollectEvent[],
    collectDistPx = GEM_COLLECT_DIST_PX,
  ): GemStepResult {
    const magnetRadius = magnetRadiusFor(pickupRadius, this.gems.length);
    let grantedPendingXp = 0;
    if (this.pendingXp > 0) {
      grantedPendingXp = this.pendingXp;
      this.stats.grantedXp += this.pendingXp;
      this.pendingXp = 0;
    }
    let n = 0;
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      g.age += dt;
      if (!g.active || g.age > GEM_LIFETIME_S) {
        if (g.active) {
          this.stats.expired += 1;
          let nearest: GemSim | null = null;
          let best = Number.POSITIVE_INFINITY;
          for (const other of this.gems) {
            if (other === g || !other.active) continue;
            const d = (other.x - g.x) ** 2 + (other.y - g.y) ** 2;
            if (d < best) { best = d; nearest = other; }
          }
          if (nearest) {
            const merged = mergeGemValues(nearest.value, g.value);
            nearest.size = merged.size;
            nearest.value = merged.value;
            this.pendingXp += merged.credited;
            this.stats.mergedGems += 1;
            this.stats.mergedXp += merged.credited;
          }
        }
        this.gems.splice(i, 1);
        continue;
      }
      const dx = playerX - g.x;
      const dy = playerY - g.y;
      const dist = Math.hypot(dx, dy);
      const damping = Math.pow(GEM_DAMPING_60HZ, dt * 60);
      if (magnetRadius > 0 && dist > 0 && dist <= magnetRadius + 1e-6) {
        const speed = magnetRadius / GEM_MAGNET_DURATION_S;
        const stepLen = Math.min(dist, speed * dt);
        g.vx = (dx / dist) * speed;
        g.vy = (dy / dist) * speed;
        g.x += (dx / dist) * stepLen;
        g.y += (dy / dist) * stepLen;
      } else {
        g.vx *= damping;
        g.vy *= damping;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
      }
      if (dist < collectDistPx) {
        this.stats.collected += 1;
        this.stats.collectedXp += g.value;
        this.stats.grantedXp += g.value;
        if (collects) collects[n++] = { value: g.value, size: g.size };
        this.gems.splice(i, 1);
      }
    }
    return { grantedPendingXp, collects };
  }

  /** Kumulierte XP aller Kristalle + noch nicht gutgeschriebener Rest. */
  get totalXp(): number {
    let sum = this.pendingXp;
    for (const g of this.gems) sum += g.value;
    return sum;
  }

  get count(): number {
    return this.gems.length;
  }

  reset(): void {
    this.gems.length = 0;
    this.pendingXp = 0;
    this.maxGems = Math.min(MAX_GEMS_DEFAULT, MAX_VISIBLE_GEMS);
    const s = this.stats as unknown as Record<string, number>;
    for (const k of Object.keys(s)) s[k] = 0;
  }
}
