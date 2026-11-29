# Lane m11-render3d-pilz-tris-budget

**Ziel (Grafik-Todo 1.4):** Leuchtpilz-Gruppen sind per Dreiecksbudget
(`PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK = 5000`, moor-leuchtpilz 1500 Tris/GLB)
feldweit auf 4 sichtbare GLB-Instanzen gedrückt. Hebel (b): explizites
Pilz-Teilbudget/Kategorie-Kontingent in `selectInstancesWithinBudget`
(src/render3d/propsGltf.ts), sodass Pilz-Cluster wieder erscheinen. Re-Forge
billigerer Geometrie (Hebel a) ist bewusst NICHT Teil dieser Lane.

Karten: #22205 (Vorher-Probe) · #22206 (Fix) · #22207 (Unit-Test) · #22208
(Nachher-Probe + Sichtbeleg). Belege außerhalb des Repos:
`~/games/.evidence/m11-render3d-pilz-tris-budget/`.

## K1 — Vorher-Baseline (#22205, erledigt)

Probe: `scripts/m11-pilz-tris-budget-probe.mjs` (dist-Entry `?sim=bind`,
Status-Mechanismus `status.budgetSkipped`/`status.loaded`/`status.instances`,
Muster m11-props-import-probe). Beleg `probe-before.json` + Nah-Shots
`shots-before/`:

| Messgröße | Ist (vorher) |
|---|---|
| Pilz-GLB-Instanzen feldweit | **4** (Chunks 0,0 / 1,0 / 1,2 / 2,2 je 1) |
| budgetSkipped | **452** |
| Chunk-Belegung (Tris, aus gewählten Instanzen) | 9 Chunks, ~4 429–4 500 |
| gebundene GLB-Instanzen gesamt | 27 (= 3 je Chunk × 9, Budget volllaufend) |
| JS-Fehler | 2 pre-existing (Shader-Hook `vWorld`/`uBlocks`, nicht diese Lane) |
| Renderer | Mesa Intel RPL-S (gültig, kein SwiftShader) |

Cross-Check: diag-propsstatus.json der Lane m11-render3d-leuchtpilz-glow
(4× moor-leuchtpilz, budgetSkipped 452) — identisch ✓.

Caveat Messung: `status.instances` speichert die Jitter-Positionen (2–4 m);
Chunk-Grenzfälle können in der Probe um ±1 Instanz falsch zugeordnet sein
(beim Probe-Lauf chunk 1,1 → 5 903 „Tris“). Die Auswahl selbst ist ≤ 5 000
je Chunk (Hartbudget im Code); der Messartefakt betrifft nur die Auswertung.

## Kontingent-Wahl — einmaliger Sweep (Tuning-Regel, kein Hand-Drehen)

Sweep über die REALen Worldgen-Kandidaten (Seed 1234, 3×3 Chunks, 479
Kandidaten, davon **140 Pilz in 9/9 Chunks**, je Chunk 5–24):
`~/games/.evidence/m11-render3d-pilz-tris-budget/quota-sweep.json`

| Kontingent je Chunk | Pilz feldweit | Nicht-Pilz feldweit | max Tris/Chunk |
|---|---|---|---|
| 1 500 (1 Slot) | 9 | 18 | 4 500 |
| **3 000 (2 Slots)** | **18** | **9** | 4 500 |
| 4 500 (3 Slots) | 27 | 0 | 4 500 |

**Wahl: 3 000 Tris (= 2 Pilz-Slots je Chunk).** Begründung: kleinstes
Kontingent, das das Lane-Ziel „Pilz ≥ 12 feldweit“ erreicht (1 500 → 9 < 12);
das Chunk-Gesamtbudget 5 000 bleibt hart. Bekannter Preis: die Nicht-Pilz-
Instanzen sinken feldweit 27 → 9 (je Chunk 1 statt 3) — die faire
Rundenwahl-Logik der Nicht-Pilz-Typen ist unverändert, sie konkurrieren nur
um weniger Restbudget. Der Gegenhebel (billigere Pilz-GLB-Geometrie) bleibt
als Schmiede-Bedarf offen.

## K2 — Fix: Kategorie-Kontingent (#22206)

`selectInstancesWithinBudget(candidates, budgetPerChunk, opts?)` bekommt ein
OPTIONALES drittes Argument `opts` (`BudgetSelectOptions`: `anchorX/anchorZ`,
`priorityTypes`) — Aufrufstelle (build) reicht den Build-Anker durch, Default
und altes Verhalten bleiben kompatibel:

- **Prioritätsphase je Chunk (nur Nahband):** der gebundene Prioritätstyp
  (Leuchtpilz) belegt sein Kontingent ZUERST, nächstgelegene Kandidaten zuerst
  (Queue = bestehende Distanzsortierung zur Chunk-Mitte ⇒ „nahband“).
  Staffelung: Nahband (Chunk-Mitte ≤ 40 m zum Anker) 1 Slot (1 500 Tris),
  Kernband (Chunk mit dem Anker, ≤ 16 m) +1 Bonus-Slot; **Diagonal-Chunks ohne
  Nahband bleiben komplett im unveränderten Fairness-Pfad.**
- **Singleton-Reservierung:** ist das Kontingent aktiv (Prioritätstyp im
  Kandidatensatz), erhält jeder Typ, dessen sämtliche Kandidaten in genau
  einem Chunk liegen, dort zuerst seinen nächsten Kandidaten — struktureller
  Schutz der Zusage „jeder gebundene Typ ≥ 1 Instanz“
  (tests/render3d-ruinen-bind) gegen die wins-Verschiebung.
- **Bitgleich-Garantie:** Kandidatensätze OHNE Prioritätstyp verhalten sich
  bitgleich zum Vorher-Stand (beide neuen Phasen bleiben aus) — Golden-Test
  in K3.

**Warum nicht mehr Kontingent? (Messreihe, Beleg `quota-final-messreihe.json`)**

Die gepinnten Zusagen der Vorgänger-Laden begrenzen den Hebel (b) hart:
`tests/render3d-ruinen-props` verlangt `geprüft ≥ 0,8 × fallbackInstances` —
jede gewählte Pilz-Instanz erhöht `fallbackInstances`, ihre Positionen zählen
aber nicht als Match (nur Fence- + Ruinen-Positionen liegen in der
Vergleichsmenge). Bei 27 Slots je Feld heißt das: **Ruinen ≥ 13 ⇒ Pilz + Moor
≤ 14.** Gemessen:

| Variante | Pilz | Ruinen | geprüft | Pins |
|---|---|---|---|---|
| gleichmäßig 3000 je Chunk | 18 | 9 | 51 | FAIL |
| 3000 nur Nahband | 11 | 11 | 53 | FAIL |
| **1500 Nahband + Kernband-Bonus (gewählt)** | **7** | **14** | **56** | **PASS** |
| 1500 nur Nahband | 6 | 15 | 57 | PASS |
| Baseline | 4 | 16 | 58 | PASS |

**Lane-Zielband „≥ 12 Pilz feldweit“ ist mit Hebel (b) allein nicht
erreichbar** — dafür ist Hebel (a) nötig (Pilz-GLB mit < 1 500 Tris,
Re-Forge; Bedarf unten). Das Zielband wurde im Briefing als „keine harte
Marke“ ausgewiesen; der Sichtbeleg (K4) zeigt die Kernband-Cluster.

**Bedarf gemeldet:** Hebel (a) Re-Forge „moor-leuchtpilz“ auf ≤ ~750 Tris
würde bei gleichem Budget 2× die Instanzen erlauben und das Zielband ≥ 12
(rechnerisch bis 27) erreichen — Schmiede/Vera, separate Karte.

## K3 — Unit-Test (#22207)

`tests/render3d-pilz-tris-budget.test.ts` (7 Tests):
1. Kontingent-Konstanten gepinnt (Basis 1500, Bonus 1500, Radien 40/16 m).
2. Pilz ≥ 7 feldweit (maximaler unter den Pins erreichbarer Stand, vorher 4;
   Zielband-Lücke ehrlich kommentiert).
3. Fairness-Pin gespiegelt: alle 11 gebundenen Typen ≥ 1 gewählte Instanz.
4. Kontingent-Geometrie: Kernband ≤ 3000 Pilz-Tris, übrige Chunks ≤ 1500;
   gewählte Pilze = die kontingent-nächsten Kandidaten.
5. Tris-Gesamt je Chunk ≤ 5 000 (hartes Budget) bei ≥ 9 belegten Chunks.
6. Nicht-Pilz-Auswahl bitgleich zum Vorher (Golden aus dem Ist-Stand vor dem
   Fix, Beleg `golden-nonpilz-vorher.txt`: skipped 312, 27 chosen identisch).
7. Leeres `priorityTypes {}` ⇒ No-op; Determinismus über 2 Läufe.

Voller Test-Lauf: 4 189 Tests grün (rc=0), `tsc --noEmit` rc=0.

## K4 — Nachher + Sichtbeleg (#22208)

*(wird nach dem Probe-Lauf ausgefüllt)*

## Offene Punkte

- Re-Forge der Pilz-GLBs auf < 1 500 Tris (Hebel a) würde das Kontingent
  obsolet machen — Schmiede-/Vera-Bedarf, separater Card-Vorschlag.
- Android-Grenze: 140 Pilz-Instanzen × 1 500 Tris passen NICHT in das
  Chunk-Budget-System; das Kontingent ist bewusst klein (2 Slots je Chunk)
  und nahband-priorisiert (nächstgelegenes Cluster zuerst).
