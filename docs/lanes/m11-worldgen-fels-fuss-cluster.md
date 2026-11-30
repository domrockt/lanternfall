# Lane m11-worldgen-fels-fuss-cluster

Auftrag: AD-Punkt (3b) — Fuß-Geröll bündeln (40–50 Cluster-Zentren je Kachel, je Zentrum
3–6 Steine, kein Einzelpunkt-Muster) in `buildStones` (src/worldgen/rocktex.ts), Probe
`scripts/m11-fels-tex-probe.mjs` wiederverwenden, ERHALT-Pflicht (11 Gates, 14 Test-Pins,
rock-set.ts-Export-Kontrakt).

## Befund: Umsetzung bereits gemerged — Duplikat-Dispatch

Die Lane **m11-worldgen-fels-fuss-geroell** (#23854–#23857, lane-done 05:43, Merge
`f7c1b66c` + Kontroll-Screenshots `75586f67`) hat exakt diesen AD-Punkt 3b bereits
umgesetzt, abgenommen (AD PASS 4/5 in Re-Abnahme Runde 3) und in main gemerged. Dieser
Worktree (Branch `m11-worldgen-fels-fuss-cluster`) basiert auf main **inklusive** dieses
Merges — `buildRockFussStones(seed)` mit 40–50 Zentren / 3–6 Steinen ist bereits der
Ist-Stand.

Dieser Job hat daher **keinen Doppel-Umbau** gebaut, sondern den gemergten Stand gegen
alle Abnahmekriterien des Briefings verifiziert und die fehlenden Belege unter dem
Lane-Namen erzeugt (Karte #23898).

## K1 — Verifikation + Belege (#23898) — ERFUELLT

Alle Kennzahlen in diesem Worktree (Branch = main + geroell-Merge) frisch gemessen:

- **Cluster-Metrik** (`scripts/m11-fels-fuss-probe.mjs`, wiederverwendet, nicht neu
  gebaut): Connected Components der rubble-Maske über 5 Seeds (118990/42/7/1337/9001)
  = **41–45 Komponenten** → im Zielband 40–50; `singlesLE2px: 0`, `singleShare: 0`
  → **Einzelpunkt-Anteil = 0**; Steine je Cluster 3–6 (Test-Pin
  `tests/worldgen-fels-fuss.test.ts`).
  JSON: `~/games/.evidence/m11-worldgen-fels-fuss-cluster/fels-fuss-cluster-run1.json`
  und `-run2.json`.
- **11 Probe-Gates grün**: `scripts/m11-fels-tex-probe.mjs` (wiederverwendet)
  `allPass: true` — G1 Nähte (Basis/Krone/Fuß), G2 Palette-Band + kuehl b>=r + 0
  Fremdfarben, G3 rowCorr−colCorr, G4 128 Texel/m, G5 Determinismus (3 Kanäle).
  JSON: `~/games/.evidence/m11-worldgen-fels-fuss-cluster/fels-tex-probe-run1.json`.
- **Kontaktbogen per `--shots` regeneriert**:
  `shots/abnahme/m11-fels-fuss-cluster-kontaktbogen.png` (Basis/Krone/Fuß, 2× nearest).
- **Determinismus (G5)**: 2 Probe-Läufe gleicher Seeds — Messwerte byteidentisch
  (einziger JSON-Unterschied: Zeitstempel-Feld `at`); Kontaktbogen-PNG 2. Lauf
  byteidentisch (md5 `fe68edeef76360e62150ebab04aaa874`, 2×).
- **Tests**: `tests/worldgen-fels-fuss.test.ts` + `tests/worldgen-rocktex.test.ts`
  18/18 grün (Cluster-Band-Pins der geroell-Lane K4 unverändert, keine gelockerten
  Pins). Anmerkung: das Briefing nannte `tests/worldgen-fels-fuss-cluster.test.ts` —
  die Pins liegen (aus der geroell-Lane) in `tests/worldgen-fels-fuss.test.ts`;
  kein Duplikat-File angelegt.
- **rock-set.ts-Export-Kontrakt**: `rockTileFor`, `rockTileSeed`, `ROCK_FUSS`,
  `ROCK_SET`, `ROCK_TILES` unverändert exportiert (m11-render3d-fels-wiring
  konsumiert genau diese) — rock-set.ts wurde von dieser Lane nicht angefasst
  (Punkt 3 des Briefings: Erweiterung nicht nötig, `buildRockFussStones` gehört zum
  rocktex-Modul).
- **tsc rc=0**; `npm run build` rc=0; Gesamtsuite 4520/4521 grün — der 1 Fail ist
  der in der geroell-Lane-Doku bereits dokumentierte Flaky-Timeout
  `tests/render3d-groundtex-chunkvariant.test.ts` ("Variante 0 bytegleich",
  fremde Lane m11-render3d-groundtex-chunkvariant, 10 s Timeout unter Last),
  standalone **PASS 10/10** — kein neuer, kein rocktex-bezogener Fail.
- **art-director Re-Abnahme**: Subagent über den regenerierten Kontaktbogen
  (3–4× nearest vergrößert, Panelgrenzen verifiziert) — **PASS 4/5**:
  Basis 4,5 (Bänke 26–80 px, kühles Band, keine Dither-Flächen), Krone 4,
  Fuß 4 — "zusammenhängender Schutt-Wall … 35–45 Stein-Cluster, je 2–6
  überlappende Steine … kein Einzelpunkt-Muster, Steine ausschließlich im
  Fuß-Band". Damit ist 'Offene Punkte' Nr. 1 der fels-tex-Lane (AD-Re-Abnahme
  ≥ 4/5) geschlossen. Folgetruck-Beobachtungen (kein Blocker, für einen
  späteren Feinschliff): (a) Steinform-Varietät im Fuß — wenige eckige/
  größere Leitsteine je Cluster statt nur flacher Mooskissen-Ellipsen;
  (b) Kachelkanten-Cluster beim nächsten In-Game-Naht-Check mitsehen
  (Probe-Gate G1_naht_fuss_col = PASS deckt das Wrapping ab).

## Belege

- `~/games/.evidence/m11-worldgen-fels-fuss-cluster/fels-tex-probe-run1.json` (11 Gates)
- `~/games/.evidence/m11-worldgen-fels-fuss-cluster/fels-fuss-cluster-run{1,2}.json`
  (Cluster-Metrik, Determinismus)
- `shots/abnahme/m11-fels-fuss-cluster-kontaktbogen.png` (Abnahme-Bild, in git)
- Build-Log: `~/tmp/m11-worldgen-fels-fuss-cluster-build.log`

## Vorkommnis (ehrlich berichtet)

Der fuss-probe (`scripts/m11-fels-fuss-probe.mjs`) parst `--out` als nächstes argv-Token
(`--out <pfad>`); ein `--out=<pfad>` wurde ignoriert und der Default-Output
`~/games/.evidence/m11-worldgen-fels-fuss-geroell/fels-fuss-vorher.json` mit einer
Messung des JETZIGEN (Cluster-)Codes überschrieben. Die historische K1-Baseline
(142–153 Komponenten, Vorher-Streuung) ist als Datei dort nicht mehr aktuell — die
Zahlen sind vollständig in `docs/lanes/m11-worldgen-fels-fuss-geroell.md` (K1) und in
`~/games/.evidence/m11-worldgen-fels-fuss-geroell/fels-fuss-nachher.json` dokumentiert;
die aktuelle Messung liegt unter
`~/games/.evidence/m11-worldgen-fels-fuss-cluster/fels-fuss-cluster-run1.json`.
Empfehlung an den Disponenten: Probe `--out=<pfad>`-Syntax beim nächsten Fix ergänzen.

## Offene Punkte

- Keine aus diesem Auftrag. Der Load-Flake in `tests/render3d-groundtex-chunkvariant.test.ts`
  gehört der Lane m11-render3d-groundtex-chunkvariant (Bedarf dort melden, nicht hier fixen).
