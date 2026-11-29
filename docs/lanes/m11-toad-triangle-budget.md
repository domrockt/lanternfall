# Lane m11-toad-triangle-budget — toad-prop Dreiecksbudget

**Auftrag:** lf-apk 09:01:19Z FAILED für main 8f72ae8 — `tests/bog-rat-toad-proc.test.ts:75` „toad: hält das Dreiecksbudget (≤ 1500, Schätzung aus den Parts)": Part-Summe 180 > deklariertes `triangleBudget` 156. Fix minimal (Budget anheben, Parts unangetastet), damit main vor dem lf-apk-Lauf 10:00Z grün ist.

## K1 Befund: Part-Summe + Historie (#18905)

**Test-Logik** (`tests/bog-rat-toad-proc.test.ts:17`):
`TRI_PER_SHAPE = { box: 12, cone: 12, cylinder: 24, sphere: 32, plane: 2 }`, Summe über `r.parts`.

**Ist-Stand** `assets/recipes/enemies/toad-prop.json` (HEAD, Stand 36b06309):
- 15 Parts, **alle `shape: "box"`** → triSum = 15 × 12 = **180**
- deklariertes `triangleBudget`: **156** → 180 > 156 → **FAIL** (Repro aus dem JSON berechnet, deckungsgleich mit der Zahl im lf-apk-Build-Log)
- 180 ≤ 1500 (MAX_PROP_TRIANGLES/Zeile 73–75) → der MAX-Test bleibt grün; nur der Budget-Vergleich (Zeile 75) failt.

**Historie** (`git log -p --follow -- assets/recipes/enemies/toad-prop.json`, triSum je Stand nachgerechnet):

| Commit | Parts | triSum | Budget | ok |
|---|---|---|---|---|
| 11ed3e1f (Rezept angelegt) | 13 | 156 | 156 | ✓ |
| 8060ebdb | 13 | 156 | 156 | ✓ |
| 3bfe6d5c | 13 | 156 | 156 | ✓ |
| 9b2737a9 | 13 | 156 | 156 | ✓ |
| **36b06309** (Fix-Pass 2, Reabnahme-Lane) | **15** | **180** | 156 | **✗** |

- **Genau eine Inkonsistenz:** Erst 36b06309 („Fix-Pass 2 (toad marsh-Kopf+Augenhöhle/Pupille …)") wuchs das Rezept 13→15 Parts (+2 Kopf/Augen-Parts, beide box), ohne das Budget anzupassen. Alle Vorläufer waren 156 ≤ 156 grün.
- **b86aa9b (lf-apk 07:00:40Z-Basis) geprüft:** Rezept dort 13 Parts, triSum 156 ≤ 156 → das Rezept war zum 07:00Z-Lauf **konsistent**. Ein Rezept-bedingter FAIL um 07:00Z ist über toad-prop.json ausgeschlossen; passt zur Briefing-Annahme, dass erst der 09:01Z-Lauf (erster voller Testlauf auf dem gemergten 36b06309-Main) diese Zeile roteckte.
- **Sondierung fremder Rezepte (nur dokumentiert, nicht fixet, gemäß Briefing-Grenze):** Alle 34 Rezepte in `assets/recipes/enemies/*.json` gegen TRI_PER_SHAPE gerechnet — **kein weiteres Rezept** mit Part-Summe > Budget. toad-prop.json ist der einzige Übertritt.

## K3 Nachweis (#18907)

- `npx vitest run tests/bog-rat-toad-proc.test.ts` → **21/21 passed, 1 File passed**, im **Initial-Lauf ohne Retry** (rc=0; Ausgabe 09:15:37Z: „Tests 21 passed (21)").
- `npx tsc --noEmit` → **rc=0**.
- Geänderte Dateien im Lane-Diff: nur `assets/recipes/enemies/toad-prop.json` (1 Zeile: triangleBudget 156→180), Lane-Doku, `.opencode/board.json`. Keine Rezept-Teile, keine Geometrie, keine anderen Rezepte, keine Test-Änderungen.

## K4 Abschluss (#18908)

- **Ursache:** 36b06309 (Reabnahme-Lane) wuchs toad-prop.json 13→15 Parts (marsh-Kopf/Augenhöhle/Pupille), `triangleBudget` blieb 156; der stündliche lf-apk-Lauf 09:01:19Z auf main 8f72ae8 war der erste volle Testlauf auf dem gemergten Main → FAIL in Zeile 75.
- **Zahlen:** 15 Parts × 12 (box) = 180; Budget 156→180; MAX-Test ≤ 1500 unverändert grün; alle 34 Gegner-Rezepte gegengerechnet — kein weiterer Übertritt.
- **Entscheidung:** Budget auf belegte Ist-Summe 180 angehoben, Parts/Optik unangetastet (art-director-Re-Abnahme PASS 14/14, Note ≥ 4/5, Beleg 7d24f0a8). Kein Re-Render nötig.
- **lf-apk:** Nach Merge sollte der 10:00Z-Lauf main grün sehen; der Release-Hold der alten APK (20261129-0801-687446b) hebt sich damit.
- **Reviewer:** PASS (siehe Karten-Notiz #18905–#18908).


