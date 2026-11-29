# Lane m11-props-pilz-dezimierung

**Ziel (Grafik-Todo 1.4):** Zielband „≥ 12 sichtbare moor-leuchtpilz-Instanzen
feldweit" mit der VORHANDENEN Geometrie erreichen — nahtschonende Dezimierung
des echten Live-GLB (gltfpack `-si 0.45 -se 0.02` → 732 Tris) statt Re-Forge
(Schmiede kann < 1000 Tris nicht: StudioError finish_detail ≥ 1000 — Dom-Entscheid,
siehe escalations.md „Vera: Antwort an 20:55Z"; NICHT Teil dieser Lane).

Karten: #22833 (K1 Vorher) · #22834 (K2 GLB-Swap + Rezept) · #22835 (K3 Nachher +
Vision + art-director) · #22836 (K4 Tests/Review/lane-done).
Belege außerhalb des Repos: `~/games/.evidence/m11-props-pilz-dezimierung/`.

## K1 — Vorher-Baseline (#22833, erledigt)

Probe `scripts/m11-pilz-tris-budget-probe.mjs` (Bestand, unverändert) auf
frischem dist-Build, `?sim=bind`, Status `propsReady`:

| Messgröße | Ist (vorher) |
|---|---|
| Pilz-GLB-Instanzen feldweit | **7** (0,0/0,3/1,1/1,2/2,1/2,2/2,3 je 1) |
| budgetSkipped | 859 |
| Chunks mit GLB-Instanzen | 17 |
| JS-Fehler | 0 |
| Renderer | Mesa Intel RPL-S (gültig, kein SwiftShader) |

Beleg: `~/games/.evidence/m11-props-pilz-dezimierung/probe-before.json` +
Nah-Shots `shots-before/`. Entspricht der K4-Probe der Vorgänger-Lane (Re-Baseline
9015a7a2: 6) bzw. Messreihe quota-final (7) — kurzzeitige Schwankung der
Kandidatenlage/Chunk-Zuordnung ±1, Band unverändert: **7 feldweit, Zielband ≥ 12
mit 1500 Tris/GLB nicht erreichbar.**

Caveat (bekannt, aus m11-render3d-pilz-tris-budget K1): `status.instances`
speichert Jitter-Positionen (2–4 m) — Chunk-Grenzfälle können um ±1 Instanz
falsch zugeordnet sein; hier meldet die Auswertung Chunk 1,1 mit 5910 > 5000
„Tris" als overBudget. Messartefakt der Auswertung, nicht des Codes: die
Auswahl selbst ist ≤ 5000 je Chunk (Hartbudget in selectInstancesWithinBudget).
