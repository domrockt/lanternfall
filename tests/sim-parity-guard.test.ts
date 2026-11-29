import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen sind im Repo nicht installiert; Vitest stellt sie bereit.
import { execFileSync } from "node:child_process";
// @ts-ignore
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
// @ts-ignore
import { tmpdir } from "node:os";
// @ts-ignore
import { join } from "node:path";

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

// K2 (#19411, Lane m11-tests-sim-parity-guard-stabil): JEDE Testinstanz bekommt ein
// EIGENES Fixture-Verzeichnis (mkdtemp, zufälliges Suffix). Vorher war es ein fester,
// prozess-/worktreeübergreifend geteilter Pfad (`~/tmp/m11-sim-parity-guard`) mit
// rmSync am Testanfang — parallel laufende Suiten (andere Lanes) haben sich
// gegenseitig die Dump-Files gelöst: ENOENT beim Lesen bzw. gemischte Dumps
// unterschiedlicher Worktrees => fälschliche "Divergenz". Beleg: Lane-Doc K1
// (Vorher 9/10, 1x ENOENT; Kontrollrepro 2 Läufe mit 8 s Versatz -> FAIL).
// Die Assertions selbst (bitgleiche Marken + Events) sind unverändert.
// Lane m11-tests-flake-board (#20208): Parent-Verzeichnis garantiert
// anlegen (frischer Container/CI: ~ existiert, ~/tmp nicht -> ENOENT beim
// mkdtemp, bevor der Test ueberhaupt laeuft).
//
// Lane m11-tests-apk-gate-fix (#21479, 2026-11-29): Basis auf os.tmpdir()
// umgestellt. Vorher `${homedir()}/tmp` — belegter Failure-Mode im stündlichen
// APK-Build (build.log 12:01:18Z): `Error: ENOENT: ... mkdtemp
// '/tmp/tmp/m11-sim-parity-guard-XXXXXX'` — im Build-Kontext ist HOME=/tmp,
// homedir()/tmp = /tmp/tmp existiert nicht und mkdirSync unter /tmp/tmp
// scheiterte an den Rechten. os.tmpdir() (TMPDIR, sonst /tmp) ist in JEDEM
// Node-Kontext beschreibbar. Falls tmpdir() wider Erwarten nicht beschreibbar
// ist: SKIP mit Grund statt ENOENT-Absturz (unten, FIXTURE_DIR).
// Die Parity-Assertions selbst sind inhaltlich UNVERÄNDERT.
const FIXTURE_PARENT = tmpdir();
const FIXTURE_WRITABLE = (() => {
  try {
    mkdirSync(FIXTURE_PARENT, { recursive: true });
    return true;
  } catch (err) {
    console.warn(
      `[m11-sim-parity-guard] SKIP: Fixture-Basis ${FIXTURE_PARENT} nicht anlegbar ` +
        `(os.tmpdir()) — Grund: ${(err as Error).message}`,
    );
    return false;
  }
})();
const OUT_DIR = FIXTURE_WRITABLE ? mkdtempSync(join(FIXTURE_PARENT, "m11-sim-parity-guard-")) : null;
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
    (ctx) => {
      // Lane m11-tests-apk-gate-fix (#21479): Fixture-Basis nicht beschreibbar
      // => klarer SKIP-Marker mit Grund statt ENOENT-Absturz (siehe oben).
      if (!FIXTURE_WRITABLE || !OUT_DIR) {
        console.warn(
          "[m11-sim-parity-guard] SKIP: kein beschreibbares Fixture-Verzeichnis — Parity-Pin nicht ausgefuehrt.",
        );
        ctx.skip();
        return;
      }
      if (!existsSync("dist/index.html")) {
        // Kaltstart (frischer Worktree): EINMAL bauen — das Skript selbst laeuft mit --nobuild.
        execFileSync("npm", ["run", "build"], { stdio: "inherit" });
      }
      // Kein rmSync mehr: OUT_DIR ist per mkdtemp einzigartig (K2-Flake-Fix) —
      // ein paralleler Suite-Lauf kann diese Fixtures nicht mehr anfassen.
      // Bei FAIL bleibt das Verzeichnis zur Debugging zurück; erst nach bestandenen
      // Assertions wird es aufgeräumt.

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

      // Lane m11-tests-flake-board (#20208): Cleanup jetzt im finally — vorher
      // wurde nur bei bestandenen Assertions aufgeraeumt, ein FAIL liess das
      // (je-Lauf einzigartige, aber dauerhaft liegende) Dump-Verzeichnis in
      // ~/tmp zurueck. Debugging-Infos bleiben erhalten: das Parity-Skript
      // gibt Divergenzen via stdio:inherit direkt im Test-Log aus, bevor hier
      // aufgeraeumt wird. Assertions unveraendert scharf.
      try {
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

      } finally {
        rmSync(OUT_DIR, { recursive: true, force: true });
      }
    },
  );
});
