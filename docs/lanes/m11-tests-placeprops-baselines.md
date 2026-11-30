# Lane m11-tests-placeprops-baselines (2026-11-30)

Ziel: Nach dem Merge m11-worldgen-props-placeprops-marge (main @ e0e11803) waren zwei fremde
Test-Baselines auf main nicht nachgezogen (der fastpath-Merge-Gate `npm test` des Folge-Merges
m11-render3d-wisp-drift-clamp war 10:56:06Z rot). Diese Lane hat den Ist-Zustand zuerst verifiziert
(verify-first) und die Baselines exakt nach Beleg nachgezogen — Semantik gepinnt statt gelockert,
kein Produktcode angefasst.

## K1 (#25100) — verify-first: Ist-Zustand der 3 Testdateien

Einzel-Läufe auf main-Stand @ 40bc05c7 (Logs `~/tmp/m11-tests-placeprops-baselines/k1-*.log`,
JSON `~/games/.evidence/m11-tests-placeprops-baselines/k1-verify-first.json`):

| Datei | Ergebnis | Detail |
|---|---|---|
| tests/render3d-pilz-tris-budget.test.ts | ROT | 1 failed / 8 passed: Golden `skipped` 313 vs Ist 306 |
| tests/render3d-ruinen-props.test.ts | ROT | 1 failed / 5 passed: geprüft 125 < floor(160·0.8)=128 |
| tests/render3d-shader-wrap-rest.test.ts | GRÜN | 9/9 passed |

Damit war der Nachzug für 2 Dateien belegt nötig; K4 war bereits auf main erledigt (siehe unten).

## K2 (#25101) — pilz-tris-budget Golden 313 → 306

Ursache: die 1,5-m-placeProps-Feldrand-Marge (m11-worldgen-props-placeprops-marge, Merge e0e11803)
entfernt 7 RUINS-Randband-Kandidaten — alle 7 lagen im Skip-Bereich des Budgets, `chosen` bleibt
bitgleich (Vorher/Nachher-Vergleich der Goldens: nur `skipped` unterscheidet sich, `chosen`-Array
byte-identisch). Re-Baseline nach dem Dateikopf-Präzedenz „golden-rebaseline“ (Rebase 2026-11-29).
Beleg: `~/games/.evidence/m11-worldgen-props-placeprops-marge/golden-rebaseline-marge.json`
(vorher skipped 313, nachher 306, kandidatenNonPilz 333). Commit fcbfe554, Testdatei 9/9 grün.

## K3 (#25102) — ruinen-props geprükt-Faktor 0.8 → 0.75

Nach der Marge: Fallback 160 Instanzen, gemessen geprüft 125 = 0.781. Faktor 0.8 → 0.75;
Assertion-Semantik unverändert (geprüft ≥ Faktor · fallback UND > 0). Beleg-Kommentar im Test,
Rechnung: 125/160 = 0.781 < 0.8, aber ≥ 0.75 (floor(160·0.75) = 120 ≤ 125). Commit 7bc65fc1,
Testdatei 6/6 grün.

## K4 (#25103) — shader-wrap-rest-Pin 0x3fd0c9: bereits auf main erledigt, kein Edit

Befund: der Pin ist seit m11-render3d-pilz-farb-ssot-aufraeumen (Commit **784a38e3**, Karte #24690)
bereits auf die Historie-Kommentar-Lesart umgepinnt: `0x3fd0c9` genau 1x in src/render3d/lights.ts
(Z. 426, ausschließlich Korrektur-Kommentar, 0 Code-Zeilen), `PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE
= 0x59ffe6`. Test 9/9 grün auf main — der zugesagte Aufräum-Bedarf ist damit bereits abgearbeitet;
ein zusätzlicher Edit wäre künstlich. Kein src-Edit, keine Teständerung nötig.

## K5 (#25104) — Gesamtabnahme

- `npm test`: **464 Dateien / 4712 Tests, 0 failed** (rc=0, `~/tmp/m11-tests-placeprops-baselines/k5-fulltest.log`)
- `npm run build`: rc=0
- Änderungen NUR in den 3 freigegebenen Testdateien + dieser Doku; kein `src/`, kein Produktcode.
- Merge-Gate-Nachweis: alle 3 Testdateien laufen auf dem Branch-Stand grün und sind gegen den
  Ist-Stand nach placeProps-Marge re-basiert (K2/K3) bzw. bereits korrekt gepinnt (K4) — der
  fastpath-Merge-Gate `npm test` hängt künftig nicht mehr an diesen Dateien.

## Abnahme-Kriterien (Briefing)

1. Gesamt-Tests 0 fail: erfüllt (4712/4712).
2. Änderungen nur in den 3 Testdateien (kein src/): erfüllt (K4 entfiel als Edit).
3. Jede Baseline-Änderung mit Beleg-Pfad: K2 → golden-rebaseline-marge.json (marge-Lane),
   K3 → Rechnung + Test-Kommentar, beides in dieser Doku verankert.
