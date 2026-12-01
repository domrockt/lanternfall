/**
 * K3 m11-render3d-entry-spielerkampf: Vertrag des 3D-Entry-Kampfmodus.
 *
 * Befund (K1-Probe, Dom 2026-12-01): Der Entry startete den Guard-Bot der
 * Bind-Quelle (6 Evo-Waffen L8) — Tier-0 starb mit 1,00 Treffern, 0,03 Gegner
 * standen im Bild. Neues Soll: Spieler-Build (Startwaffe des sichtbaren Helden
 * auf L1, Level-ups über die Grant-Kette, v1-HP-Skalierung), Bot nur noch auf
 * ausdrückliche Anforderung (enableBindCombat("bot") / {combat:true|"bot"}).
 *
 * Gepinnt:
 * 1. Spielermodus-Startbuild == v1-Start (Kael/flail L1, KEINE COMBAT_MODS).
 * 2. Sichtbarer Held (hero.ts HERO_IDS[0]) == Kampf-Held (BIND_PLAYER_CHARACTER).
 * 3. {combat:true} und {combat:"bot"} sind nach 600 Ticks bitgleich.
 * 4. Spielermodus-HP == Spawner-Parität (enemyHpScale + tierOfWave + Elite ×3),
 *    Boss-HP unskaliert.
 * 5. Level-up-Grant: ohne Annahme-Ziel eigener Build via applyOneLevelUp
 *    (eigener RNG-Strom), mit Ziel KEIN Doppel-Grant; Bot/aus ohne RNG-Zug.
 *    Vertragsänderung 01.12. (Lane m11-render3d-bind-parietaet-skalierung K2):
 *    der Spielermodus gewichtet XP mit dem xpPct-Mod (Kael −25 → Faktor 0,75,
 *    SSOT src/scenes/Run.ts:1646) — Beträge hier deshalb / 0,75 bzw. × 0,75;
 *    dieser Pin hielt den zuvor ungewichteten Rohbetrag fest.
 * 6. Evo-Fächer nur für angenommene Evolutionen (liveEvoSignatureIdsFor).
 * 7. Entry-Verkabelung im Rohtext + enableBindCombat()-Default = Bot.
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt fs/path bereit.
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import {
  BIND_LEVELUP_RNG_SALT,
  BIND_PLAYER_CHARACTER,
  createSimBindSource,
  enableBindCombat,
  playerStartBuild,
  SIM_BIND_SEED,
  type SimBindSource,
} from "../src/render3d/simSource";
import {
  LIVE_EVO_SIGNATURE_IDS,
  liveEvoSignatureIdsFor,
} from "../src/render3d/main";
import { ENEMY_LIST } from "../src/data/enemies";
import { CHARACTERS } from "../src/data/characters";

/** Kael-xpPct als Faktor (SSOT src/data/characters.ts:32, Run.ts:1646). */
const KAEL_XP_FACTOR = 1 + (CHARACTERS.kael.mods.xpPct ?? 0) / 100;
import { BOSSES } from "../src/data/bosses";
import { waveForMinute } from "../src/data/waves";
import { enemyHpScale } from "../src/logic/scaling";
import { SIM_TICK_STEP } from "../src/sim/clock";
import { SeededRng } from "../src/logic/rng";
import { applyOneLevelUp, type ProgressionBuild } from "../src/sim/systems-progression";
import { totalXpForLevel, xpToNext } from "../src/sim/systems-waves";

const TICKS_PER_SECOND = 60;

const SIM_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/simSource.ts", import.meta.url)),
  "utf8",
);
const HERO_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/hero.ts", import.meta.url)),
  "utf8",
);
const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

interface BindWeaponView {
  id: string;
  weaponId: string;
  damage: number;
  cooldown: number;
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
}

const weaponsOf = (src: SimBindSource): BindWeaponView[] =>
  (src as unknown as { weapons: BindWeaponView[] }).weapons;
const entitiesOf = (src: SimBindSource): BindEnemyView[] =>
  (src as unknown as { entities: BindEnemyView[] }).entities;
const projectilesOf = (src: SimBindSource): { active: boolean }[] =>
  (src as unknown as { projectiles: { active: boolean }[] }).projectiles;
const playerBuildOf = (src: SimBindSource): ProgressionBuild =>
  (src as unknown as { playerBuild: ProgressionBuild }).playerBuild;
const pendingLevelUpsOf = (src: SimBindSource): number =>
  (src as unknown as { xpState: { pendingLevelUps: number } }).xpState.pendingLevelUps;
const levelUpRngOf = (src: SimBindSource): SeededRng =>
  (src as unknown as { levelUpRng: SeededRng }).levelUpRng;

/** Erwartete Spawn-HP nach Spawner-Parität (Spawner.ts:169/481-484/505/512-514). */
function tierAt(elapsed: number): number {
  return Math.min(4, Math.floor(waveForMinute(elapsed / 60).minute / 5));
}

function expectedSpawnHp(elapsed: number, defIndex: number, elite: boolean): number {
  return Math.round(ENEMY_LIST[defIndex].hp * enemyHpScale(elapsed, tierAt(elapsed)) * (elite ? 3 : 1));
}

describe("m11-render3d-entry-spielerkampf: Spielermodus der Bind-Quelle", () => {
  it("Startbuild == v1-Start (Kael/flail L1) — keine Bot-Passive, keine COMBAT_MODS", () => {
    const src = createSimBindSource(SIM_BIND_SEED, { combat: "player" });
    const weapons = weaponsOf(src);
    expect(weapons).toHaveLength(1);
    const w = weapons[0];
    expect(w.weaponId).toBe("flail");
    expect(w.id).toBe("flail");
    // flail L1 (src/data/weapons.ts:40): damage 19, cooldown 1,10, radius 56.
    // Der Bot hätte 19×1,5 / 1,10×0,6 / 56×1,5 — der Test schließt das aus.
    expect(w.damage).toBe(19);
    expect(w.cooldown).toBeCloseTo(1.1, 10);
    expect(w.radius).toBe(56);
    expect(w.timer).toBe(0);

    const start = playerStartBuild();
    expect(start).toEqual({
      weapons: [{ id: "flail", level: 1, timer: 0 }],
      passives: [],
    });
    // Neue Kopie je Aufruf (Builds sind immutable).
    expect(playerStartBuild()).not.toBe(start);
    expect(playerStartBuild()).toEqual(start);
    // Instanz-Methode des Entry-Anschlusses liefert denselben Start-Build.
    expect(src.playerStartBuild()).toEqual(start);
  });

  it("sichtbarer Held == Kampf-Held (hero.ts HERO_IDS[0] === BIND_PLAYER_CHARACTER)", () => {
    expect(HERO_SOURCE).toContain('export const HERO_IDS = ["kael", "mira"] as const;');
    expect(BIND_PLAYER_CHARACTER).toBe("kael");
    // Der Entry registriert keine fremde Held-Id: BIND_PLAYER_CHARACTER steht
    // als Konstante in der Quelle (three-frei, kein hero.ts-Import).
    expect(SIM_SOURCE).toContain('export const BIND_PLAYER_CHARACTER = "kael";');
  });

  it('{combat:true} und {combat:"bot"} sind nach 600 Ticks bitgleich', () => {
    const a = createSimBindSource(SIM_BIND_SEED, { combat: true });
    const b = createSimBindSource(SIM_BIND_SEED, { combat: "bot" });
    expect(a.combatMode).toBe("bot");
    expect(b.combatMode).toBe("bot");
    for (let t = 0; t < 600; t++) {
      a.stepTick();
      b.stepTick();
    }
    expect(a.enemyCount()).toBe(b.enemyCount());
    expect(entitiesOf(a).map((e) => e.uid)).toEqual(entitiesOf(b).map((e) => e.uid));
    expect(projectilesOf(a).filter((p) => p.active).length)
      .toBe(projectilesOf(b).filter((p) => p.active).length);
    expect(a.bossesDefeatedCount).toBe(b.bossesDefeatedCount);
    // Und der Bot-Build ist der bisherige (6 Evo-Waffen auf L8).
    expect(weaponsOf(a).map((w) => w.id)).toEqual(weaponsOf(b).map((w) => w.id));
    expect(weaponsOf(a)).toHaveLength(6);
  });

  it(
    "Spielermodus-HP == Spawner-Parität (bis 6:00, inkl. Elite-Paket + Tier-Wechsel); Boss-HP unskaliert",
    { timeout: 180000 },
    () => {
      const src = createSimBindSource(202, { combat: "player" });
      type Spawn = { uid: number; defIndex: number; elite: boolean; hp: number; tick: number };
      const spawns: Spawn[] = [];
      const bossSpawns: { index: number; hp: number }[] = [];

      // Spawn-HP exakt am Zuordnungspunkt abgreifen (vor jeder Kampf-Wirkung
      // desselben Ticks) — kein Flake durch Same-Tick-Treffer am Spawnring.
      const raw = src as unknown as {
        spawnAt: (id: string, x: number, y: number, elite?: boolean) => void;
        spawnBossAt: (index: number) => void;
        entities: BindEnemyView[];
        bossState: ({ hp: number } | null)[];
        tick: { value: number };
      };
      const origSpawnAt = raw.spawnAt.bind(src);
      raw.spawnAt = function (id, x, y, elite) {
        const before = raw.entities.length;
        origSpawnAt(id, x, y, elite);
        if (raw.entities.length > before) {
          const e = raw.entities[raw.entities.length - 1];
          spawns.push({
            uid: e.uid,
            defIndex: e.defIndex,
            elite: e.elite === true,
            hp: e.hp,
            tick: raw.tick.value,
          });
        }
      };
      const origSpawnBossAt = raw.spawnBossAt.bind(src);
      raw.spawnBossAt = function (index) {
        origSpawnBossAt(index);
        const b = raw.bossState[index];
        if (b) bossSpawns.push({ index, hp: b.hp });
      };

      for (let t = 0; t < 6 * 60 * TICKS_PER_SECOND; t++) src.stepTick();

      expect(spawns.length).toBeGreaterThan(100);
      const wrong: string[] = [];
      for (const s of spawns) {
        const elapsed = s.tick * SIM_TICK_STEP;
        const exp = expectedSpawnHp(elapsed, s.defIndex, s.elite);
        if (s.hp !== exp) {
          wrong.push(
            `uid ${s.uid} def ${s.defIndex} elite ${s.elite} @${elapsed.toFixed(2)}s: ` +
              `hp ${s.hp} != ${exp}`,
          );
        }
      }
      expect(wrong).toEqual([]);
      // Elite-Paket (Minute 4) und Tier-Wechsel (Minute 5) liegen im Fenster.
      expect(spawns.some((s) => s.elite)).toBe(true);
      expect(new Set(spawns.map((s) => tierAt(s.tick * SIM_TICK_STEP)))).toEqual(new Set([0, 1]));
      // Boss (5:00) bleibt bei der Def-HP aus src/data/bosses.ts.
      expect(bossSpawns.length).toBeGreaterThan(0);
      for (const b of bossSpawns) expect(b.hp).toBe(BOSSES[b.index].hp);
    },
  );

  it("Level-up ohne Annahme-Ziel: eigener Build via applyOneLevelUp + eigener RNG-Strom", () => {
    const seed = 101;
    const src = createSimBindSource(seed, { combat: "player" });
    const start = playerStartBuild();
    expect(playerBuildOf(src)).toEqual(start);
    expect(src.chestRewardTarget).toBeNull();

    src.grantXp((xpToNext(1) + 1) / KAEL_XP_FACTOR);
    expect(src.level).toBe(2);
    expect(src.events.count).toBe(1); // genau ein LEVEL_UP-Ereignis
    expect(pendingLevelUpsOf(src)).toBe(0); // Quellen-Vertrag bleibt

    const expected = applyOneLevelUp(
      start,
      1,
      new SeededRng((seed ^ BIND_LEVELUP_RNG_SALT) >>> 0),
    );
    expect(playerBuildOf(src)).toEqual(expected);
  });

  it("Level-up MIT Annahme-Ziel: kein Grant am Ziel; neuer Build wird zur Waffenliste", () => {
    const src = createSimBindSource(101, { combat: "player" });
    let build: ProgressionBuild = src.playerStartBuild();
    let setCalls = 0;
    src.chestRewardTarget = {
      getBuild: () => build,
      setBuild: (b) => {
        build = b;
        setCalls++;
      },
    };
    src.stepTick();
    const before = build;
    src.grantXp(xpToNext(src.level));
    // Der Entry granted über powerupsLayer.consumeLevelUp — hier KEIN Doppel-Grant.
    expect(build).toBe(before);
    expect(setCalls).toBe(0);

    // Immutabler Build mit 2 Waffen → Bind-Waffenliste folgt der Referenz.
    build = {
      weapons: [...build.weapons, { id: "ember", level: 1, timer: 0 }],
      passives: [],
    };
    src.stepTick();
    expect(weaponsOf(src).map((w) => w.id)).toEqual(["flail", "ember"]);
    expect(weaponsOf(src).map((w) => w.weaponId)).toEqual(["flail", "ember"]);
  });

  it("Bot und Kampf-aus: grantXp ändert keine Waffen und zieht den Level-up-RNG nicht", () => {
    for (const opts of [{ combat: "bot" as const }, { combat: false }]) {
      const src = createSimBindSource(SIM_BIND_SEED, opts);
      const before = weaponsOf(src).map((w) => ({ ...w }));
      src.grantXp(xpToNext(1));
      expect(src.level).toBe(2); // XP-SSOT läuft wie bisher
      expect(weaponsOf(src)).toEqual(before);
      // Kein Zug am Level-up-Strom: der erste Wert ist der frische Stromwert.
      const fresh = new SeededRng((SIM_BIND_SEED ^ BIND_LEVELUP_RNG_SALT) >>> 0);
      expect(levelUpRngOf(src).next()).toBe(fresh.next());
    }
  });

  it("liveEvoSignatureIdsFor: Bot = alle, Spieler = nur angenommene Evolutionen", () => {
    expect(LIVE_EVO_SIGNATURE_IDS).toContain("phoenix");
    expect(liveEvoSignatureIdsFor("bot", [])).toEqual(LIVE_EVO_SIGNATURE_IDS);
    expect(liveEvoSignatureIdsFor(null, [])).toEqual([]);
    expect(liveEvoSignatureIdsFor("player", [])).toEqual([]);
    expect(liveEvoSignatureIdsFor("player", [{ id: "phoenix" }])).toEqual(["phoenix"]);
    expect(liveEvoSignatureIdsFor("player", [{ id: "phoenix" }, { id: "unbekannt" }]))
      .toEqual(["phoenix"]);
  });

  it("Entry-Verkabelung (Rohtext): Spieler-Default, Bot per ?combat=bot, Seeding vor dem Ziel", () => {
    expect(MAIN_SOURCE).toContain(
      'if (simBind && q.get("combat") !== "0") enableBindCombat(q.get("combat") === "bot" ? "bot" : "player");',
    );
    // createRenderer-Zeile bleibt wörtlich (Pin render3d-main-moorkoenig-bind).
    expect(MAIN_SOURCE).toContain("createRenderer(simBind ? { simSource: createSimBindSource() } : {});");
    const seedIdx = MAIN_SOURCE.indexOf(
      'if (bindSource.combatMode === "player") powerupsLayer.build = bindSource.playerStartBuild();',
    );
    const targetIdx = MAIN_SOURCE.indexOf("bindSource.chestRewardTarget = {");
    expect(seedIdx).toBeGreaterThan(-1);
    expect(targetIdx).toBeGreaterThan(-1);
    // Seeding VOR der Ziel-Registrierung (sonst startet der Spielermodus leer).
    expect(seedIdx).toBeLessThan(targetIdx);
  });

  it("Gem-Sammlung wird GENAU EINMAL gutgeschrieben (K4-Befund: Stale-Grant je Tick)", () => {
    // Befund der Nachher-Messung: der wiederverwendete collect-Scratch wurde
    // nicht geleert, seine LÄNGE blieb der historische Höchststand — der letzte
    // Sammelwert wurde jeden Tick erneut gutgeschrieben (5 Grants/10 XP real
    // vs. 5546 Grants/11 122 XP). Folge: der Spieler-Build sprang in 30 s auf
    // L8/3 Waffen. Pin: eine Sammlung wächst die XP genau einmal.
    const src = createSimBindSource(101, { combat: "player" });
    const raw = src as unknown as {
      gems: { drop(x: number, y: number, size: "large", rng: { next(): number }): void };
      px: number;
      py: number;
    };
    const totalXp = (): number => totalXpForLevel(src.level) + src.xp;
    const before = totalXp();
    raw.gems.drop(raw.px, raw.py, "large", { next: () => 0.5 }); // large = 18 XP
    src.stepTick(); // Sammlung im selben Schritt (Sammel-Distanz < 10 px)
    // Kael xpPct −25 → 75 % (SSOT Run.ts:1646, Vertragsänderung K2 dieser Lane).
    expect(totalXp()).toBe(before + 18 * KAEL_XP_FACTOR);
    expect(src.levelUpsEmitted).toBeGreaterThan(0); // Kette lief (13,5 >= xpToNext(1))
    const afterCollect = totalXp();
    const levelUpsAfterCollect = src.levelUpsEmitted;
    for (let i = 0; i < 120; i++) src.stepTick();
    expect(totalXp()).toBe(afterCollect);
    expect(src.levelUpsEmitted).toBe(levelUpsAfterCollect);
  });

  // GLOBALER SCHALTER — muss der LETZTE Test dieser Datei bleiben: der Aufruf
  // ohne Argument setzt den Modul-Default der Quelle für alle Folgebauten.
  it("ALS LETZTER: enableBindCombat() ohne Argument bleibt der Bot", () => {
    enableBindCombat();
    expect(createSimBindSource().combatMode).toBe("bot");
  });
});
