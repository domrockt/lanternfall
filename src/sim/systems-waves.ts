/**
 * M11-S5 (Lane m11-split-systems-3, Plan v2.md Karte 6): Wellen-/Spawn- und
 * XP-Logik der Simulation — SSOT nach `src/sim/` gezogen.
 *
 * Umfang dieser Migration (op-für-op-Kopien, KEIN Verhaltens-/Balance-Change):
 * - Wellen-/Spawn-Director-Reinefunktionen (vorher `src/logic/waves.ts`):
 *   Budget-Akkumulation, Burst-Splitting, Spezialwellen (Ring/Strom),
 *   Elite-Pakete, 30-min-Abdeckungssimulation, Minuten-Plan.
 * - XP-Kurve und Gem-Stufen (vorher `src/logic/xp.ts`): Level-Kurve inkl.
 *   Endgame-Aufschläge, `applyXp`/`xpProgress`, Gem-Wert-/Farb-Metadaten.
 *
 * `src/logic/waves.ts` und `src/logic/xp.ts` re-exportieren diese Modul —
 * die Verbraucher (`Spawner`, `Run`, `PickupSystem`, Abnahme-Skripte) bleiben
 * import-stabil, ohne dass `src/scenes/Run.ts` (nicht im Claim) angefasst
 * wird (S3-1-Präzedenz: Bindung folgt mit der P1-Anbindung).
 *
 * Boss-/Truhen-Zählung: Tick-Stempel-Zustand (Flags, Spawn-Sekunden, Zähler)
 * als SoA-Mirror in K2 (BossSystem/ChestSystem-Adapter); die Ereignisarten
 * dafür liegen bereits in `src/sim/events.ts` (SIM_EVENT.BOSS/CHEST/
 * LEVEL_UP, S2).
 *
 * Import-Regel: ganz `src/sim` importiert nie `phaser`/`three`
 * (Guard: tests/sim-render-guard.test.ts + tests/sim-waves.test.ts).
 * Abhängigkeiten sind rein: `src/data/waves`, `src/data/types`,
 * `src/logic/rng`, `src/logic/scaling` (alle phaser-frei, R2-Transitiv-Check
 * im Guard-Test belegt).
 */
import type { EnemyId } from "../data/types";
import { waveForMinute } from "../data/waves";
import { SeededRng, type Rng } from "../logic/rng";
import { bossSpawnSecond, FINAL_BOSS_AT } from "../logic/scaling";
import { BOSS_CATCHUP_DIST } from "../logic/bosses";

// ── Wellen-/Spawn-Director (vorher logic/waves.ts, op-für-op) ───────────────

/** Gewichtete Gegnerwahl aus der Minuten-Mischung. */
export function pickEnemy(mix: Partial<Record<EnemyId, number>>, rng: Rng): EnemyId | null {
  const entries = Object.entries(mix).filter(([, w]) => (w ?? 0) > 0) as [EnemyId, number][];
  if (entries.length === 0) return null;
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rng.next() * total;
  for (const [id, w] of entries) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return entries[entries.length - 1][0];
}

export function spawnRateForMinute(minute: number): number {
  return waveForMinute(minute).spawnRate;
}

/**
 * Spawn-Budget: `budget` sammelt Rate*dt, jeder ganzzahlige Schritt spawnt 1 Gegner.
 * Rückgabe enthält das Restbudget für den nächsten Tick.
 */
export function advanceSpawnBudget(
  budget: number,
  rate: number,
  dt: number,
): { budget: number; count: number } {
  const total = budget + Math.max(0, rate) * Math.max(0, dt);
  const count = Math.floor(total);
  return { budget: total - count, count };
}

/**
 * M10-Spawn-Burst-Glättung: maximale Anzahl Director-Spawns, die pro echtem
 * Frame materialisiert wird. Ein Frame-Hitch (z. B. bei timeScale 30) lässt
 * `advanceSpawnBudget` einen großen Spawn-Rückstau aufbauen; ohne Deckel würde
 * der ganze Rückstau in einem Frame gespawnt (Bursts von 40+ Spawns) und die
 * Frame-Zeit-Spitze weiter verstärken. Verzögerte Spawns werden über das
 * Restbudget nachgeholt — Gesamtanzahl bleibt exakt erhalten; die Mischung
 * bleibt näherungsweise erhalten (kreuzt die Nachholphase eine Minuten-Grenze,
 * werden verzögerte Spawns mit der Mischung des neuen Abschnitts neu gewählt).
 */
export const SPAWN_FRAME_BUDGET = 8;

export interface SpawnBurstSplit {
  /** Spawns, die dieser Frame materialisiert (≤ Allowance). */
  now: number;
  /** Spawns, die über das Restbudget in späteren Frames nachgeholt werden. */
  deferred: number;
  /** Verbleibende Allowance für den Rest des Frames. */
  allowanceLeft: number;
}

/**
 * Teilt die in einem Substep fälligen Spawns in „jetzt“ und „später“ auf.
 * Reine Funktion: nie mehr als `allowance` Spawns pro Frame, Summe bleibt
 * erhalten (`now + deferred === granted`), Grenz-/Müllwerte → 0.
 */
export function splitSpawnBurst(granted: number, allowance: number): SpawnBurstSplit {
  const want = Number.isFinite(granted) ? Math.max(0, Math.floor(granted)) : 0;
  const allow = Number.isFinite(allowance) ? Math.max(0, Math.floor(allowance)) : 0;
  const now = Math.min(want, allow);
  return { now, deferred: want - now, allowanceLeft: allow - now };
}

/** Ring-Positionen für Spezialwelle "Ring-Einkesselung". */
export function ringSpawnOffsets(count: number, radius: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / Math.max(1, count)) * Math.PI * 2;
    out.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return out;
}

/**
 * Schwarm-Strom: eine geschlossene Reihe in einer Richtung (±70°), die als
 * Strom auf den Spieler zuläuft und den Rand des Views kreuzt.
 */
export function streamSpawnOffsets(count: number, radius: number, angle: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const base = angle + Math.PI;
  const perp = base + Math.PI / 2;
  for (let i = 0; i < count; i++) {
    const lateral = (i - (count - 1) / 2) * 16;
    out.push({
      x: Math.cos(base) * radius + Math.cos(perp) * lateral,
      y: Math.sin(base) * radius + Math.sin(perp) * lateral,
    });
  }
  return out;
}

/** Elite-Paketgröße (steigt leicht mit der Minute). */
export function elitePackCount(minute: number): number {
  return Math.min(5, 2 + Math.floor(minute / 8));
}

export interface CoverageSimResult {
  seed: number;
  seconds: number;
  totalSpawns: number;
  /** Spawns je Gegner-ID. */
  spawns: Record<EnemyId, number>;
  /** Erste Spawn-Sekunde je Gegner-ID (null = nie gespawnt). */
  firstSpawn: Record<EnemyId, number | null>;
  /** Spawns je 5-min-Block (Index 0..5). */
  blockTotals: number[];
  /** Prozentualer Anteil je Gegner-ID und 5-min-Block. */
  blockShares: Record<EnemyId, number>[];
}

/**
 * Reine 30-min-Simulation der Director-Semantik aus `Spawner.update()`:
 * Spawnrate pro Sekunde über `advanceSpawnBudget`, gewichtete Wahl über
 * `pickEnemy`, Spezialwelle und Elite-Paket am Minutengrenzpunkt.
 *
 * Kein Phaser, kein Rendering — damit die Abnahme die echte Abdeckung
 * (jeder der 30 Typen spawnt) deterministisch und ohne Browser belegen kann.
 */
export function simulateEnemyCoverage(
  seed: number,
  seconds = 30 * 60,
  ids: readonly EnemyId[],
  rateFactor = 1,
): CoverageSimResult {
  const rng = new SeededRng(seed);
  const spawns = Object.fromEntries(ids.map((id) => [id, 0])) as Record<EnemyId, number>;
  const firstSpawn = Object.fromEntries(ids.map((id) => [id, null])) as Record<EnemyId, number | null>;
  const blockCounts = Array.from({ length: Math.ceil(seconds / 300) }, () =>
    Object.fromEntries(ids.map((id) => [id, 0])) as Record<EnemyId, number>);
  const blockTotals = Array(blockCounts.length).fill(0) as number[];
  let budget = 0;
  let lastMinute = -1;

  const record = (id: EnemyId, second: number): void => {
    spawns[id] += 1;
    if (firstSpawn[id] === null) firstSpawn[id] = second;
    const block = Math.min(blockCounts.length - 1, Math.floor(second / 300));
    blockCounts[block][id] += 1;
    blockTotals[block] += 1;
  };

  for (let second = 0; second < seconds; second++) {
    const minute = Math.min(29, Math.floor(second / 60));
    const wave = waveForMinute(minute);
    if (minute !== lastMinute) {
      lastMinute = minute;
      if (wave.special === "ring" || wave.special === "stream") {
        const count = wave.special === "ring"
          ? 6 + Math.floor(wave.minute / 6)
          : 6 + Math.floor(wave.minute / 5);
        for (let i = 0; i < count; i++) {
          const id = pickEnemy(wave.mix, rng);
          if (id) record(id, second);
        }
      }
      if (wave.elitePack) {
        const count = elitePackCount(wave.minute);
        for (let i = 0; i < count; i++) {
          const id = pickEnemy(wave.mix, rng);
          if (id) record(id, second);
        }
      }
    }
    const scaled = advanceSpawnBudget(budget, wave.spawnRate * rateFactor, 1);
    budget = scaled.budget;
    for (let i = 0; i < scaled.count; i++) {
      const id = pickEnemy(wave.mix, rng);
      if (!id) throw new Error(`pickEnemy lieferte null (Minute ${minute})`);
      record(id, second);
    }
  }

  const blockShares = blockCounts.map((counts, i) => {
    const total = blockTotals[i];
    return Object.fromEntries(ids.map((id) => [
      id,
      total === 0 ? 0 : Math.round((counts[id] / total) * 1000) / 10,
    ])) as Record<EnemyId, number>;
  });

  return { seed, seconds, totalSpawns: blockTotals.reduce((a, b) => a + b, 0), spawns, firstSpawn, blockTotals, blockShares };
}

/**
 * Director-Plan für eine Spielzeit: Mischung, Spezialwelle und Elite-Markierung.
 * Reine Funktion, damit die Abnahme die Wellenstruktur prüfen kann.
 */
export function directorPlan(elapsedSeconds: number): {
  minute: number;
  wave: ReturnType<typeof waveForMinute>;
  elite: boolean;
} {
  const minute = Math.max(0, Math.min(29, Math.floor(elapsedSeconds / 60)));
  const wave = waveForMinute(minute);
  return { minute, wave, elite: wave.elitePack };
}

// ── XP-Kurve und Gem-Stufen (vorher logic/xp.ts, op-für-op) ─────────────────

/** XP-Kurve und Kristall-Größen. */
export type GemSize = "small" | "medium" | "large";

export interface GemMeta {
  size: GemSize;
  value: number;
  /** Palettenindex für Sprite/Fill */
  color: number;
  /** relative Häufigkeit */
  weight: number;
}

export const GEMS: Record<GemSize, GemMeta> = {
  // m10-gem-value-reading: Farb-Rampe Silber -> Gold -> Rubin, Kernfarben aus
  // der Nacht-/Gold-Palette. Ist-Messung (Chaos-Frame, 305 Gem-Drops):
  // marshLight-Grün kollidierte zu 7,43 % der Frame-Pixel mit der Bog-Horde;
  // r2 fogBlue wurde an der Nachher-Messung verworfen (29,45 % Boden-Kollision,
  // RGB-Dist zum marsh-Boden nur 39,6); bone liegt bei 2,24 % (je-Stufe-
  // Messung, gem-reading-after.json). Paarweise
  // Deltas 137,4 / 154,1 / 197,7 (Schwelle 120, Guard-Test gem-value-reading).
  small: { size: "small", value: 2, color: 10, weight: 70 },
  medium: { size: "medium", value: 6, color: 20, weight: 24 },
  large: { size: "large", value: 18, color: 25, weight: 6 },
};

/** Kern-/Highlight-Farbe je Wertstufe (m10-gem-value-reading). Die Gem-
 *  Texturen (SPRITE_GRIDS.gem_*) malen exakt diese Indizes; der Guard-Test
 *  prüft Textur gegen Rampe, paarweise Deltas >= 120 und 0 Off-Palette.
 *  sparkle = 1-3 px Glanz in candleWhite/lanternWhite ( hebt das Gem über
 *  Glow-/Brand-Decals und liest sich auch im LOD-Dim). */
export const GEM_VALUE_RAMP: Record<GemSize, { core: number; highlight: number; sparkle?: number }> = {
  // r3: fogBlue kollidierte zu 29,45 % des Chaos-Frames mit dem Moor-Boden
  // (RGB-Dist marsh<->fogBlue 39,6, gem-reading-after.json). bone = Silber-
  // Ende der Rampe: Luminanz 193, keine exakte Gegnerfarbe, 2,24 % Kollision
  // (je-Stufe-Messung).
  small: { core: 10, highlight: 12, sparkle: 13 }, // bone / candleWhite / lanternWhite — Silber, häufig
  medium: { core: 20, highlight: 21, sparkle: 13 }, // amber / lantern / lanternWhite — Gold, mittel
  large: { core: 25, highlight: 26 }, // crimson / hotRed — Rubin, selten
};

/** Deterministische Zuordnung XP-Wert -> Stufe (Kern der Merge-Semantik,
 *  bitgleich zu der bisherigen Inline-Logik in mergeGemValues). */
export function gemStageForValue(value: number): GemSize {
  return value >= GEMS.large.value ? "large" : value >= GEMS.medium.value ? "medium" : "small";
}

/**
 * Benötigte XP vom aktuellen Level zum nächsten.
 * M6-Balance: früh günstig (damit der 5-min-Boss nicht mit Level 6 kommt),
 * im Verlauf quadratisch teurer (natürlicher 30-min-Run landet bei Level
 * 25–40 statt bei ~147 wie mit dem M1-Rohbau 8 + 7/Level).
 *
 * M10-Balance: ab Level 25 zusätzlicher quadratischer Aufschlag. Die
 * Kill- und Gem-Menge der dichten 960x540-Viewports liefert roh bis ~39k XP;
 * ohne Aufschlag wäre bei vollständigem Einsammeln Level 47+ möglich (alter
 * A5-Ausreißer). Level 1–25 bleibt exakt unverändert, damit der frühe
 * Spielfluss und die 5-Minuten-Boss-Kurve gleich bleiben.
 *
 * M10-Lane level-target-balance: ab Level 28 ein zweiter Endgame-Aufschlag.
 * Die God-Modus-Ist-Messung (shots/m10-level-target-before.json, 6 Läufe,
 * Seeds 101/202/404 × kael/mira) sammelt bis ~55k XP und landete bei Level
 * 42–44, also 4/6 Läufe über dem Zielband [25, 40]. Der Multiplikator wurde
 * per Suchlauf (K ∈ 0..60, Kriterium: alle God-XP-Obergrenzen → Level ≤ 40,
 * alle No-God-Referenzen 6,3k–10,2k XP → Level ≥ 25) gewählt: K = 40 ergibt
 * God-Level 35–39 und hält den No-God-Korridor (balance-kael, Level 27–30)
 * auf 27–29. Level 1–27 bleibt bitgleich. Gegnerwerte (HP/Damage) unberührt.
 */
export const XP_ENDGAME_START_N = 26; // n = level - 1; n > 26 ⇒ ab Level 28
export const XP_ENDGAME_MULT = 40;

export function xpToNext(level: number): number {
  const n = Math.max(1, level) - 1;
  const late = n > 24 ? 10 * (n - 24) * (n - 24) : 0;
  const endgame =
    n > XP_ENDGAME_START_N
      ? XP_ENDGAME_MULT * (n - XP_ENDGAME_START_N) * (n - XP_ENDGAME_START_N)
      : 0;
  return 8 + Math.round(1.1 * n * n) + late + endgame;
}

/** Kumulatives XP-Budget, um `level` zu erreichen (Start auf Level 1, 0 XP). */
export function totalXpForLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < Math.max(1, level); l++) total += xpToNext(l);
  return total;
}

/** Umkehrung: höchstes Level, das mit `totalXp` erreichbar ist. */
export function levelForXp(totalXp: number, startLevel = 1): number {
  let level = Math.max(1, startLevel);
  let xp = Math.max(0, totalXp);
  let guard = 0;
  while (xp >= xpToNext(level) && guard++ < 10000) {
    xp -= xpToNext(level);
    level += 1;
  }
  return level;
}

export interface XpState {
  level: number;
  xp: number;
  pendingLevelUps: number;
}

export interface XpResult extends XpState {
  levelsGained: number;
}

/** Wendet XP an und löst ggf. mehrere Level-Ups aus. */
export function applyXp(state: XpState, amount: number): XpResult {
  let level = state.level;
  let xp = state.xp + Math.max(0, amount);
  let gained = 0;
  let guard = 0;
  while (xp >= xpToNext(level) && guard++ < 1000) {
    xp -= xpToNext(level);
    level += 1;
    gained += 1;
  }
  return {
    level,
    xp,
    pendingLevelUps: state.pendingLevelUps + gained,
    levelsGained: gained,
  };
}

export function xpProgress(state: XpState): number {
  const need = xpToNext(state.level);
  return Math.max(0, Math.min(1, state.xp / need));
}

// ── Boss-Director (K2, Plan v2 S5): Scheduling + Agent-Timing ───────────────
//
// Die v1-Seite (`src/scenes/Run.ts`, `src/systems/BossSystem.ts`) wird zum
// Adapter: Scheduling-Regel und zeitliche Agent-Anteile stehen hier als reine
// Funktionen, op-für-op zum m10-Stand (KEIN Verhaltens-/Balance-Change). Die
// Bindung des Runtime-Pfads (Run.trySpawnScheduledBosses → stepBossDirector)
// folgt mit der P1-Anbindung — Run.ts ist nicht im Claim dieser Lane
// (S3-1-Präzedenz, siehe docs/lanes/m11-split-systems-3.md).
//
// Ereignisse: SIM_EVENT.BOSS/CHEST/LEVEL_UP (S2-Ring) werden weiterhin vom
// Run-Adapter getickt gepusht (m11-split-events K3); BossSystem/ChestSystem
// bleiben die Phaser-seitigen Quellen („bossWarn“/Tap) — keine Doppel-Events.

/**
 * Boss-Spawn-Scheduling, op-für-op zu `Run.trySpawnScheduledBosses` (m10-Stand):
 * Bosse 0–4 fällig ab `bossSpawnSecond(i)` (jede 5-min-Marke), Endboss (5) ab
 * `FINAL_BOSS_AT` (30:00) und nur solange die Morgendämmerung nicht läuft.
 * Schreibt fällige Indizes in `out` (Kapazität ≥ 6, kein Hot-Path-Allokat) und
 * liefert deren Anzahl — die Flags setzt der Aufrufer via `spawnBossAt`
 * (debugSpawnBoss/bossIntro spawns flaggen ebenfalls, Reihenfolge wie v1).
 */
export function stepBossDirector(
  flags: readonly boolean[],
  elapsed: number,
  dawn: boolean,
  out: number[],
): number {
  let n = 0;
  for (let i = 0; i < 5; i++) {
    if (flags[i]) continue;
    if (elapsed >= bossSpawnSecond(i)) out[n++] = i;
  }
  if (!flags[5] && !dawn && elapsed >= FINAL_BOSS_AT) out[n++] = 5;
  return n;
}

/**
 * Zeitliche Agent-Anteile eines Bosses (Teilmenge des v1-`BossAgent`):
 * Angriffs-Timer und Catch-up-Akkumulation. Strukturell kompatibel —
 * BossSystem reicht den Agent direkt herein, ohne Zustand zu kopieren.
 */
export interface BossAgentTiming {
  /** Pause bis zum nächsten Angriff (s). */
  timer: number;
  /** Sekunden in Folge jenseits der Catch-up-Distanz (M10-boss-lure-fair). */
  farSeconds: number;
}

/**
 * Catch-up-Akkumulation, op-für-op zu `BossSystem.update` (m10-Stand): jenseits
 * von `BOSS_CATCHUP_DIST` läuft `farSeconds` mit dt weiter, sonst Reset auf 0.
 * Liefert den neuen Wert (v1 nutzt ihn unmittelbar für `bossCatchupSpeed`).
 */
export function accrueBossCatchup(agent: BossAgentTiming, dt: number, dist: number): number {
  agent.farSeconds = dist > BOSS_CATCHUP_DIST ? agent.farSeconds + dt : 0;
  return agent.farSeconds;
}

/**
 * Angriffs-Takt, op-für-op zu `BossSystem.update` (m10-Stand): Timer-Decay;
 * true = Angriff fällig, der Aufrufer setzt danach den neuen Timer auf das
 * Angriffs-Intervall (`launch()`). Der View-Gate bleibt beim Aufrufer
 * (BossSystem ruft nur im View auf — m10-boss-lure-fair).
 */
export function stepBossAttackTimer(agent: BossAgentTiming, dt: number): boolean {
  agent.timer -= dt;
  return agent.timer <= 0;
}

// ── Truhen-Director (K2, Plan v2 S5): Fair-Spawn + Spawn-Records, SoA ───────

/** Mindestabstand der Truhe zur Spielfeldkante (3 Tiles). */
export const CHEST_EDGE_MARGIN_PX = 48;
/** Raster der Spiral-Fallback-Suche (16-px-Tiles, wie Terrain). */
export const CHEST_SPAWN_TILE_PX = 16;
/** Max. Suchradius der Spiralsuche in Tiles (24 Tiles = 384 px). */
export const CHEST_SPAWN_SEARCH_TILES = 24;

/** M10-chest-spawn-cell: Suchradius um die faire Zelle (px, 4 Tiles). */
export const CHEST_CELL_SEARCH_RADIUS_PX = 64;
/** M10-chest-spawn-cell: Dichte-Radius einer Kandidaten-Zelle (px). */
export const CHEST_CELL_DENSITY_RADIUS_PX = 48;

export interface FairChestSpawnOptions {
  /** Spielfeldkante (WORLD_SIZE). */
  worldSize: number;
  /** Zelle unpassierbar/unfair (Moorwasser)? Kante wird intern geprueft. */
  isBlocked: (x: number, y: number) => boolean;
  /**
   * M10-chest-spawn-cell: Anzahl lebender Gegner im 48-px-Radius um (x, y).
   * Optional — ohne Dichte-Funktion bleibt das Verhalten bitgleich zu
   * m10-chest-spawn-fair.
   */
  enemyCount?: (x: number, y: number) => number;
}

export interface FairChestSpawnResult {
  x: number;
  y: number;
  /** Urspruengliche Position. */
  fromX: number;
  fromY: number;
  /** free = unveraendert, edge = in den Kanten-Margin geklemmt,
   *  fallback = auf naechste freie Zelle verschoben (oder Notfall-Klemme),
   *  cell = auf die Zelle mit geringster Gegnerdichte in r=64 px verschoben. */
  reason: "free" | "edge" | "fallback" | "cell";
  /** M10-chest-spawn-cell: Dichte (Gegner im 48-px-Radius) der Ergebnis-Zelle. */
  density: number;
}

/**
 * Verschiebt eine Truhen-Spawn-Position auf eine faire Zelle (M10-chest-spawn-
 * fair/-cell, op-für-op aus ChestSystem.ts übernommen):
 * 1. Klemme in den Kanten-Margin (niemals naeher als CHEST_EDGE_MARGIN_PX an
 *    der Feldkante).
 * 2. Primärzelle blockiert (Wasser)? → Spiralsuche über 16-px-Tiles, erste
 *    freie Zelle innerhalb des Margins gewinnt (Ring r=1 naeher als r=2, …).
 * 3. Kein Treffer bis CHEST_SPAWN_SEARCH_TILES: Notfall-Klemme (nie schlechter
 *    als der Ist-Zustand).
 * Rein positionell — kein RNG, kein Zeitbezug, Timing bleibt bitgleich.
 */
export function fairChestSpawn(
  x: number,
  y: number,
  opts: FairChestSpawnOptions,
): FairChestSpawnResult {
  const m = CHEST_EDGE_MARGIN_PX;
  const max = Math.max(m, opts.worldSize - m);
  const cx = Math.min(Math.max(x, m), max);
  const cy = Math.min(Math.max(y, m), max);
  const free = (px: number, py: number): boolean =>
    px >= m && px <= max && py >= m && py <= max && !opts.isBlocked(px, py);
  // 1.+2. Faire Zelle: unveraendert / Kanten-Klemme / Spiral-Fallback.
  let fx = cx;
  let fy = cy;
  let reason: FairChestSpawnResult["reason"] = cx === x && cy === y ? "free" : "edge";
  if (opts.isBlocked(cx, cy)) {
    const rMax = CHEST_SPAWN_SEARCH_TILES;
    let bx = Number.NaN;
    let by = 0;
    let bd = Number.POSITIVE_INFINITY;
    for (let r = 1; r <= rMax; r++) {
      // Ganzen Ring scannen, besten (Euclid-nächsten) Treffer merken — nicht den
      // zuerst gefundenen (Diagonale zuerst waere bis zu r*sqrt(2) weiter weg).
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          // Nur der aeussere Ring (innere Ringe sind frueher geprueft).
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const px = cx + dx * CHEST_SPAWN_TILE_PX;
          const py = cy + dy * CHEST_SPAWN_TILE_PX;
          if (!free(px, py)) continue;
          const d = (px - cx) ** 2 + (py - cy) ** 2;
          if (d < bd) { bd = d; bx = px; by = py; }
        }
      }
      // Frueher Abbruch: Ring r+1 hat mindestens (r+1)*tile Euclid-Abstand —
      // ein gefundener naeherer Treffer kann nicht mehr geschlagen werden.
      if (Math.sqrt(bd) < (r + 1) * CHEST_SPAWN_TILE_PX) break;
    }
    if (!Number.isNaN(bx)) { fx = bx; fy = by; }
    // Notfall: geklemmte Primaerzelle (nie schlechter als der Ist-Zustand).
    reason = "fallback";
  }
  // 3. M10-chest-spawn-cell: Zelle mit geringster Gegnerdichte in r=64 px.
  //    Kandidaten auf dem 16-px-Raster, nur freie Zellen; Gleichstand →
  //    naeherste Zelle (Zentrum gewinnt Gleichstand → Fallback alte Position,
  //    wenn kein Kandidat strikt besser ist).
  let density = opts.enemyCount ? opts.enemyCount(fx, fy) : 0;
  if (opts.enemyCount) {
    const rTiles = Math.floor(CHEST_CELL_SEARCH_RADIUS_PX / CHEST_SPAWN_TILE_PX);
    const rMax2 = CHEST_CELL_SEARCH_RADIUS_PX ** 2;
    let bx = fx;
    let by = fy;
    let bd = density;
    let bDist = 0;
    for (let dx = -rTiles; dx <= rTiles; dx++) {
      for (let dy = -rTiles; dy <= rTiles; dy++) {
        if (dx === 0 && dy === 0) continue;
        const px = fx + dx * CHEST_SPAWN_TILE_PX;
        const py = fy + dy * CHEST_SPAWN_TILE_PX;
        if (!free(px, py)) continue;
        // Kreis r=64 px (Review-Befund: das ±4-Tile-Quadrat allein ließe
        // Eckkandidaten bis ~90 px zu — die Doku verspricht einen Kreis).
        const cd = (px - fx) ** 2 + (py - fy) ** 2;
        if (cd > rMax2) continue;
        const d = opts.enemyCount(px, py);
        const dist = (px - fx) ** 2 + (py - fy) ** 2;
        if (d < bd || (d === bd && bDist > 0 && dist < bDist)) {
          bd = d;
          bx = px;
          by = py;
          bDist = dist;
        }
      }
    }
    if (bd < density) {
      fx = bx;
      fy = by;
      density = bd;
      reason = "cell";
    }
  }
  return { x: fx, y: fy, fromX: x, fromY: y, reason, density };
}

/** Kapazität des Truhen-Records-Spiegels (v1: 6 Bosse ⇒ max. 6 Truhen + Debug). */
export const CHEST_SOA_CAPACITY = 16;

/**
 * Truhen-Zählung/-Timing als SoA-Spiegel, op-für-op zu `ChestSystem.spawn`
 * (m10-Stand): Positionen auf ganze Pixel gerundet, Spawn-Zeit in Sekunden mit
 * 3 Nachkommastellen (`Math.round(at * 1000) / 1000`). Die v1-Seite
 * (ChestSystem) ruft `recordSpawn` je Spawn — die Zählung bleibt bitgleich zu
 * `ChestSystem.spawns`/`Run.chestsDropped`.
 */
export class ChestDirectorSoA {
  readonly capacity: number;
  /** Spawn-Position (ganzzahlige v1-Pixel). */
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Run-Zeit (s, 3 Nachkommastellen) zum Spawn-Zeitpunkt. */
  readonly at: Float64Array;
  /** Unfaire Boss-Todeposition (M10-chest-spawn-cell Diagnose). */
  readonly fromX: Float64Array;
  readonly fromY: Float64Array;
  /** Belegte Slots. */
  count = 0;
  /** Truhen gesamt gespawnt (Zählung bitgleich, nie decremented). */
  drops = 0;

  constructor(capacity = CHEST_SOA_CAPACITY) {
    this.capacity = capacity;
    this.x = new Float64Array(capacity);
    this.y = new Float64Array(capacity);
    this.at = new Float64Array(capacity);
    this.fromX = new Float64Array(capacity);
    this.fromY = new Float64Array(capacity);
  }

  /** Recordet einen Spawn mit exakt den Rundungen des v1-Stands; Slot oder -1. */
  recordSpawn(x: number, y: number, at: number, fromX: number, fromY: number): number {
    const i = this.count;
    if (i >= this.capacity) return -1;
    this.x[i] = Math.round(x);
    this.y[i] = Math.round(y);
    this.at[i] = Math.round(at * 1000) / 1000;
    this.fromX[i] = fromX;
    this.fromY[i] = fromY;
    this.count = i + 1;
    this.drops += 1;
    return i;
  }

  reset(): void {
    this.count = 0;
    this.drops = 0;
  }
}
