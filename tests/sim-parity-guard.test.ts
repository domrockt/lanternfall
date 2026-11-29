import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { execFileSync } from "node:child_process";
// @ts-ignore
import { existsSync, readFileSync, rmSync } from "node:fs";
// @ts-ignore
import { homedir } from "node:os";

/**
 * m11-sim-parity-guard (K2): Suite-Fixture zum K1-Guard
 * (scripts/m11-sim-parity.mjs) — Determinismus der Sim-Kette
 * (S0 m11-split -> S1 m11-split-units -> S2 m11-split-events -> wartende
 * systems-2/3): gleicher Seed muss BITGLEICHE Lauf-Marken liefern
 * (Spawn-Marken via Spawner.spawnAt, Boss-Warn/Defeat-Ereignisse), damit die
 * v1-Referenz-Pins der Kette abnehmbar bleiben (Kontext:
 * m10-boss-dur-determinism K2 — worldView-Leser im Sim-Pfad als belegte
 * Divergenzquelle).
 *
 * Kurzer ECHTER Lauf (1 Seed x 2 identische Browser-Laeufe, 30 s sim-time,
 * timeScale 30 => ~1 s Echtzeit je Rep) ueber dasselbe Skript wie der
 * E2E-Guard, kein flock (sim-exakte Marken, lastunabhängig), kein Build
 * (--nobuild: Parity vergleicht Laeufe gegeneinander, nicht gegen eine
 * Referenz — dist-Stand ist dafür egal; fehlt dist, wird EINMAL gebaut).
 * Harte Assertions: Skript-Exitcode 0, Urteil deterministic:true und beide
 * Rep-Dumps (Marks + Boss-Events) mit toEqual bitgleich.
 */

const OUT_DIR = `${homedir()}/tmp/m11-sim-parity-guard`;
const OUT_JSON = `${OUT_DIR}/guard-test.json`;
const DUMP_DIR = `${OUT_DIR}/guard-dump`;
const SECONDS = 30;

interface Mark {
  s: number;
  kills: number;
  hp: number;
  px: number;
  py: number;
  spawns: string[];
  calls: number;
}
interface RepDump {
  seed: number;
  rep: number;
  marks: Mark[];
  events: Array<{ kind: string; index: number; at: number }>;
}
interface Verdict {
  deterministic: boolean;
  seeds: number[];
  reps: number;
  limitSeconds: number;
  perSeed: Array<{ seed: number; deterministic: boolean; marksPerRep: number[]; diffs: unknown[] }>;
}

describe("m11-sim-parity-guard: Sim-Ketten-Determinismus (kurzer Live-Lauf, 1 Seed x 2 Reps)", () => {
  it(
    "gleicher Seed -> bitgleiche Marken + Events (Skript scripts/m11-sim-parity.mjs, --seconds=30)",
    { timeout: 360_000 },
    () => {
      if (!existsSync("dist/index.html")) {
        // Kaltstart (frischer Worktree): EINMAL bauen — das Skript selbst laeuft mit --nobuild.
        execFileSync("npm", ["run", "build"], { stdio: "inherit" });
      }
      rmSync(OUT_JSON, { force: true });
      rmSync(DUMP_DIR, { recursive: true, force: true });

      // Der Guard-Skript-Exitcode IST das Urteil: 0 = deterministisch, 2 = Divergenz.
      // --retries=2: NUR die Boot-Phase (Seite/Szenen, vor dem Marken-Fenster) wird
      // bei Timeout wiederholt — last-/timing-Robustheit, das Determinismus-Urteil
      // selbst (bitgleiche Marken + Events) bleibt die harte Assertion.
      execFileSync("node", [
        "scripts/m11-sim-parity.mjs",
        "--nobuild",
        "--seeds=101",
        "--reps=2",
        `--seconds=${SECONDS}`,
        "--scale=30",
        "--retries=2",
        `--out=${OUT_JSON}`,
        `--dump=${DUMP_DIR}`,
      ], { timeout: 300_000 });

      const v = JSON.parse(readFileSync(OUT_JSON, "utf8")) as Verdict;
      expect(v.deterministic).toBe(true);
      expect(v.seeds).toEqual([101]);
      expect(v.reps).toBe(2);
      expect(v.limitSeconds).toBe(SECONDS);
      expect(v.perSeed).toHaveLength(1);
      expect(v.perSeed[0].deterministic).toBe(true);
      expect(v.perSeed[0].diffs).toEqual([]);
      // Beide Laeufe haben das volle Marken-Fenster erreicht.
      expect(v.perSeed[0].marksPerRep).toEqual([SECONDS, SECONDS]);

      // Harte Marken-Assertions: beide Rep-Dumps bitgleich.
      const a = JSON.parse(readFileSync(`${DUMP_DIR}/m11-sim-parity-101-r0.json`, "utf8")) as RepDump;
      const b = JSON.parse(readFileSync(`${DUMP_DIR}/m11-sim-parity-101-r1.json`, "utf8")) as RepDump;
      expect(a.seed).toBe(101);
      expect(b.seed).toBe(101);
      expect(a.marks).toHaveLength(SECONDS);
      expect(b.marks).toHaveLength(SECONDS);
      expect(a.marks).toEqual(b.marks);
      expect(a.events).toEqual(b.events);
      // Marken sind wirklich sim-exakt gefuellt (nicht nur leer): fortlaufende
      // Sekunde, Spawn-Zaehler monoton und am Laufende > 0, Spawn-Buckets als
      // uid,x,y-Eintraege mit Rundung auf 2 Nachkommastellen.
      let firstSpawns: string[] | null = null;
      for (let i = 0; i < SECONDS; i++) {
        expect(a.marks[i].s).toBe(i + 1);
        expect(a.marks[i].calls).toBeGreaterThanOrEqual(i === 0 ? 0 : a.marks[i - 1].calls);
        if (!firstSpawns && a.marks[i].spawns.length > 0) firstSpawns = a.marks[i].spawns;
      }
      expect(a.marks[SECONDS - 1].calls).toBeGreaterThan(0);
      expect(firstSpawns).not.toBeNull();
      expect(firstSpawns![0]).toMatch(/^\d+,-?\d+,-?\d+$/);
    },
  );
});
