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

**Entscheidung (K2):** `triangleBudget` 156 → **180**. Begründung: Die Optik genau dieses Rezept-Stands ist durch die art-director-Re-Abnahme abgenommen (PASS 14/14, Note ≥ 4/5, Beleg 7d24f0a8) — die 15 Parts bleiben unangetastet; das Budget dokumentiert nur die Ist-Schätzung aus den Parts (180). Der MAX-Test (≤ 1500) bleibt unverändert und grün.
