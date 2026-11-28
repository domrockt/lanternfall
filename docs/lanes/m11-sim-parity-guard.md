# Lane m11-sim-parity-guard — Determinismus-Guard für die Sim-Kette

Ziel: gleicher Seed muss über die neue Sim-Kette (S0 m11-split → S1 m11-split-units →
S2 m11-split-events → wartende systems-2/3) **bitgleiche Lauf-Marken** liefern
(Spawn-Marken, Boss-Dauern), damit die v1-Referenz-Pins der Kette abnehmbar bleiben.
Kontext: m10-boss-dur-determinism K2 hat worldView-Leser im Sim-Pfad als Divergenzquelle
belegt; die laufenden S-Merges dürfen daran nicht regressionieren. Der Guard prüft das
kontinuierlich (E2E-Skript + Suite-Fixture) statt nur einmalig.

Karten: #15631 K1 Parity-Skript · #15632 K2 Suite-Fixture · #15633 K3 Befund ·
#15634 K4 Doku+Abschluss. Belege: `~/games/.evidence/m11-sim-parity-guard/`.

---

## K1 (#15631): Parity-Skript `scripts/m11-sim-parity.mjs`

Muster: scripts/m10-worldview-spawner.mjs (m10-worldview-anchor-spawner K4). Je Seed
2 identische Browser-Läufe (`?debug=1&seed=<s>&detstart=1`, autoPlay, timeScale 30,
`resumeRun`), 700 s sim-time. Sim-exakte Marken per prototype-Patch von `Run.simulate`:

- je Sim-Sekunde: kills/hp/pos-Aggregat + **Spawn-Buckets** (UID/Position JEDES
  frischen Spawns über `Spawner.spawnAt`, auf 1e-2 gerundet) + kumulativer Spawn-Zähler,
- Boss-Ereignisse `bossWarn`/`bossDefeated` → Boss-Dauer je Index (Abnahme-Metrik A5).

Vergleich je Seed bitweise (`JSON.stringify` der Marken + Boss-Dauern). Kein flock
(kein FPS-Ziel — sim-exakte Marken, lastunabhängig). Exitcode 0 = deterministisch,
2 = Divergenz.

**Verdict (Beleg `~/games/.evidence/m11-sim-parity-guard/m11-sim-parity.json`,
gitHead 724c6479, Renderer Mesa Intel RPL-S, 0 JS-Fehler):**

| Seed | Marken je Lauf | Spawns (r0/r1) | Boss-Dauern | Urteil |
|---|---|---|---|---|
| 101 | 700 / 700 | 1373 / 1373 | bitgleich (31.1 s, 40.1 s) | DETERMINISTISCH |
| 202 | 700 / 700 | 990 / 992 | bitgleich (25.2 s, 29.5 s) | DETERMINISTISCH |
| 404 | 700 / 700 | 1102 / 1105 | bitgleich (29.75 s, 45.45 s) | DETERMINISTISCH |

Anmerkung: die Spawns-Differenz r0/r1 (992 vs 990) sind Aufrufe NACH dem 700-s-Fenster
(Timing-Artefakt beim Seitenauslesen) — die bitweise Vergleichsbasis ist der
Fenster-zähler `callsAtLimit` + Spawn-Buckets je Marke, und die sind bitgleich.

## K2 (#15632): Suite-Fixture `tests/sim-parity-guard.test.ts`

Echter kurzer Live-Lauf in `npm test` (1 Seed × 2 Reps, 30 s sim-time, `--nobuild` —
die Parity vergleicht Läufe gegeneinander, dist-Stand ist dafür egal) über dasselbe
K1-Skript, plus harte Assertions: Exitcode 0, `deterministic:true`, beide per-Rep-Dumps
(neue `--dump`-Option) mit `toEqual` bitgleich (Marken + Boss-Events), Sekunden
fortlaufend, Spawn-Zähler monoton. Laufzeit ~13 s. Gezielt 1/1 grün; Suite
**2798/2798 in 262 Dateien, 0 fail**; `tsc --noEmit` rc=0; `npm run build` rc=0.

## K3 (#15633): Befund — KEINE Divergenz, kein Fix-Bedarf

- K1-Verdict: 3 Seeds × 2 Reps **bitgleich** (Marken, Spawn-Buckets, Boss-Dauern) —
  die Sim-Kette ist im Ist-Stand deterministisch. Dora kann daraus **keinen Fix-Job**
  schneiden; es gibt keinen Befund.
- Statischer Querscheck der bekannten Divergenz-Klasse (worldView-Leser im Sim-Pfad):
  - `Spawner.outsideView` (Spawner.ts:354-370), `ProjectilePool` (ProjectilePool.ts:250),
    `EnemyProjectiles` (EnemyProjectiles.ts:464), `BossSystem` (BossSystem.ts:403)
    lesen alle den **Sim-Anker** (`simAnchorView`, src/sim/view.ts) statt
    `camera.worldView`. Sauber.
  - `ChestSystem.update` (ChestSystem.ts:347-350) liest `camera.worldView` — aber nur
    für die **Randpfeil-Platzierung** (setVisible/setPosition/setRotation). Keine
    Rückwirkung in Sim-Zustand/RNG → Render-Senke, kein Divergenzrisiko. Auch durch
    die bitgleichen Läufe empirisch gedeckt.
- Falls künftige Merges den Guard brechen: exit 2 des Skripts + roter Suite-Test
  nennen die erste divergente Marke (`s`, Feld) — Befundliste wird dann in dieser
  Doku ergänzt (Ursache auf Datei/Hebel, Fix-Empfehlung; keine eigenen Eingriffe in
  belegte Dateien: systems-movement.ts/Spawner.ts laufen in eigenen Lanes,
  systems-combat/waves sind in der Queue).

## K4 (#15634): Belege + Abschluss

- Abnahme-Shot aus dem Guard-Lauf: `shots/m11-sim-parity-abnahme.png` (Run-Szene
  aktiv, mira, 01:01 Spielzeit) — Beleg, dass die Marken aus einem echten,
  sichtbaren Spiel-Lauf stammen. tagged Kurzlauf: `m11-sim-parity-shot.json`
  (ebenfalls DETERMINISTISCH, 60 s sim-time, 2 Reps).
- Beleg-JSONs (außerhalb des Repos, überleben den Worktree-Abbau):
  - `~/games/.evidence/m11-sim-parity-guard/m11-sim-parity.json` — Hauptverdict
    3 Seeds × 2 Reps × 700 s sim-time, `deterministic: true`.
  - `~/games/.evidence/m11-sim-parity-guard/m11-sim-parity-shot.json` — Kurzlauf
    mit Screenshot.
- Abnahme-Kriterien der Lane: Beleg-JSON 3 Seeds bitgleich ✅; Suite-Test grün ✅
  (2798/2798); Commit je Karte ✅ (#15631 5495dace, #15632 0719df2e,
  #15633 9e62ab26, #15634 dieses).

### Zusammenfassung

Die Sim-Kette (S0 m11-split → S1 m11-split-units → S2 m11-split-events) liefert bei
gleichem Seed **bitgleiche Lauf-Marken** (700 Sekunden-Marken + Spawn-Buckets +
Boss-Dauern je Lauf, 3 Seeds × 2 Reps, 0 Abweichung, Renderer Mesa RPL-S iGPU,
0 JS-Fehler). Der Determinismus-Guard ist dauerhaft verankert: E2E-Skript
`scripts/m11-sim-parity.mjs` (3 Seeds × 700 s) + Suite-Fixture
`tests/sim-parity-guard.test.ts` (kurzer Live-Lauf in npm test) fangen Regressionen
aus den wartenden S-Merges (systems-2/3). Kein Fix-Bedarf an belegte Dateien.

