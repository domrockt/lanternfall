# Lane m11-tests-ruinenprops-jitter (2026-11-30)

**Anlass:** Stündlicher APK-Build 2026-11-30T11:01:00Z FAILED für e0e1180 (= Merge
m11-worldgen-props-placeprops-marge): tests/render3d-ruinen-props.test.ts K3
„Instanz-Matrizen tragen Jitter“ — `expected 125 to be greater than or equal to 128`.
Ziel: main tests-grün, ohne den Jitter-Pin still zu senken und ohne die
placeprops-Ergebnisse (Feldrand-Marge) zurückzudrehen. Karten #25185–#25187.

## K1 — Ursache belegt (Messen vor Urteil)

Methode: Probe als temporäres vitest-Skript (ein Lauf gegen props.ts @ HEAD,
ein Lauf gegen props.ts @ e0e11803^1 = 4b4c1676, Vor-Merge-Stand; Datei danach
gelöscht, nur JSON-Belege bleiben). Belege:
`~/games/.evidence/m11-tests-ruinenprops-jitter/probe-pre.json`, `probe-post.json`.

| Messung | Vor e0e11803 | Nach e0e11803 | Δ |
|---|---|---|---|
| placeProps RUINS (Seed 1234) | 360 | 343 | −17 |
| placeProps MOOR (Seed 1234) | 657 | 622 | −35 |
| RUINS-Instanzen im 1,5-m-Band | 17 | **0** | −17 |
| MOOR-Instanzen im 1,5-m-Band | 35 | **0** | −35 |
| min. RUINS-Randabstand | 0,34 m | **1,556 m** | — |
| Test `geprüft` (404-Fallback-Stand) | 128+ (grün) | 125 | < 128-Grenze |

**Welcher Filter greift:** beider neuer placeProps-Pfade aus e0e11803 —
(a) `rejectFeldrandMarge` am Rückgabewert und (b) der Band-Guard
`inFeldrandBand` im Kandidaten-Loop der Präsenz-Garantie. Entfernt werden
exakt die Instanzen im 1,5-m-Feldrandband (RUINS: ruin_wall 4, ruin_fence 12,
ruin_chapel_wall 1; MOOR: moor_stone 12, moor_mushroom 23) — die Summen
stimmen auf die Instanz genau (−17/−35), es gibt keine Kollateral-Effekte über
Dichte-Caps. Der Matrizen-Test zählt im Budget-gewählten Fallback-Stand
(`fallbackInstances` = 160) nur noch 125 RUINS-Matrix-Matches = 0,781; die alte
Grenze 128 = floor(160 × 0,8) war vor der Marge kalibriert.

**Regression-Beweis:** Alter props.ts-Stand (e0e11803^1) + unveränderter Test
= 6/6 grün. Neuer Stand + unveränderter Test = rot (125 < 128). Der Test ist
deterministisch (PROP_WORLDGEN_SEED=1234) → echte Vertragsänderung, kein Flake.

## K2 — Entscheidung: Weg a (Verhalten GEWOLLT, Pin neu ausgelegt)

Die Feldrand-Marge ist das dokumentierte Ergebnis der Lane
m11-worldgen-props-placeprops-marge (K2 #24906, Bedarf ca3c8b/58693a): placeProps-
Instanzen bleiben ≥ 1,5 m von allen 4 Feldkanten entfernt, weil sie sonst in/über
die Barrier-Wände klemmen (Empirie: ruin_chapel_wall, Basis 126.727/6.965,
gerendert 128.61/9.03). Weg b („≥ 128 wiederherstellen“) würde Band-Instanzen
zurückbringen und damit die Marge aushebeln — abgelehnt.

Umsetzung (identisch zum bereits geprüften #25102 der Lane
m11-tests-placeprops-baselines, Commit 7bc65fc1 — zum Zeitpunkt dieses Commits
noch nicht in main, daher hier mit korrekter Provenanz nachgezogen, damit der
spätere Merge konfliktfrei bleibt): Faktor 0.8 → 0.75 mit Beleg-Kommentar im
Test. **Kein zz-rebaseline, keine Asserts gelöscht/entschärft** — Assertion-
Semantik unverändert (jede gerenderte Fallback-Matrix muss placeProps
Position/Rotation/Scale tragen), nur der relative Boden ist an den neuen,
gewollten Instanzstand angepasst (125 = 0,781 ≥ 0,75; neue Grenze 120).

**Erhalt-Pflicht geprüft:**
- 0 Randverstöße: probe-post.json `ruinsInBand=0, moorInBand=0`, Randabstand 1,556 m.
- tests/worldgen-props-randmarge.test.ts + tests/render3d-props-feldrand.test.ts
  unangetastet, 15/15 grün.
- Kapellenwand-Position 128.61/9.03 (bindingOffsetPosition) unverändert —
  props.ts-Kommentar und worldgen-props-randmarge.test.ts-Zeile 11 unverändert.

Kontrolleure: test-auditor + reviewer nach K3-Gates.

## K3 — Belege

- `npx tsc --noEmit` rc=0.
- `npm test` vollständig: **463/464 Dateien, 4711/4712 Tests grün** (TEST_RC=1 nur
  wegen tests/render3d-pilz-tris-budget.test.ts — Golden-Re-Baseline nach der
  Feldrand-Marge, `skipped` 313 → 306; getrackt als Karten #25140/#25141 des
  merge-fix-Jobs m11-render3d-wisp-drift-clamp, Datei fremd geclaimed → von
  dieser Lane bewusst NICHT angefasst). Alle übrigen in Vorläufen sichtbaren
  Abweichungen (terrain, hazard-tex-cap, main-bossmirror-live, menu-art-crisp,
  simsource-elite) waren Last-Flakes und im Abschlusslauf grün.
- `npm run build` rc=0.
- Probe-JSONs: `~/games/.evidence/m11-tests-ruinenprops-jitter/probe-pre.json`,
  `probe-post.json`, `gates.json`; Gate-Log `~/tmp/m11-tests-ruinenprops-jitter/k3-gates.log`.

## Offene Punkte

- **pilz-tris-budget Golden-Re-Baseline** (`tests/render3d-pilz-tris-budget.test.ts`,
  `skipped` 313 → 306 nach Feldrand-Marge): fremd geclaimed (merge-fix-Job
  m11-render3d-wisp-drift-clamp), getrackt als **Karten #25140/#25141** — von
  dieser Lane bewusst nicht angefasst (nicht Briefing, nicht Datei-Claim).
- main braucht den Merge dieser Lane (bzw. von m11-tests-placeprops-baselines),
  damit der stündliche APK-Build wieder grün baut. Zwei APK-FAILs heute
  (02:00 pilz-dezim, 11:01 placeprops-Marge) — Baselines von Fremd-Merges
  sollten künftig im Merge-Job mitgezogen werden (siehe Hinweis der
  placeprops-Lane 10:43Z im Team-Kanal).
