# Lane m11-worldgen-fels-tex-generator

Ziel (Briefing `.briefs/m11-worldgen-fels-tex-generator.md`, Dom-Wunsch 2026-11-30T00:00Z
„Kartenrand: Felsoberfläche statt grauer Quader", Punkt 1a + 1.2/1.3-Datenbasis):
Prozedurale, **kachelbare** Fels-Textur als eigenständige Datenbasis für das spätere
Fels-Material — 512 px, Pixel-Look, Palette wie ZIELBILD (kühles Moor-Gestein),
**geschichtetes** Gestein (Schichten horizontal ausgerichtet), Risse. Dazu
`assets/world/rock-set.ts` (NEU) als Kachel-Datenbasis für Krone (Moos-/Graskante)
und Fuß (Geröll) — Exporte, die der Wiring-Job `m11-render3d-fels-wiring` konsumiert.

**Disjunkt-Schnitt:** `src/worldgen/worldfield.ts` bleibt DRAUSSEN (Claim-Kette
kulisse-kante-sued → boden-flatgreen). Kein Spiel-Edit; die Einbindung ins
Fels-Material (triplanar/Wandnormale, Krone, Fuß, Jitter, Licht) läuft als Folge-Job.

## K1 — Abnahmegrenzen (VOR der Messung fixiert, Commit 1)

Alle Grenzen sind hier fixiert, bevor die Probe zum ersten Mal läuft. Die Probe
misst gegen DIESE Werte; Nachjustieren der Grenzen nach Sicht der Messwerte ist
nicht erlaubt (Argus-Regel: nicht neu würfeln).

### Messobjekte
- 3 Kacheln à 512×512 px, RGBA, aus `makeRockTextureData(kind, seed)`:
  - `fels_basis` — geschichtetes Gestein + Risse (Riss-Kerne 2–3 px wie groundtex)
  - `fels_krone` — Moos-/Graskante OBEN (vertikale Design-Band)
  - `fels_fuss` — Geröll + dunkler Kontakt UNTEN (vertikale Design-Band)

### G1 Naht (Kachelbarkeit) — Luminanz-Delta im Mittel je Zeile/Spalte
Definition wie `tests/worldgen-groundtex-struktur.test.ts` (Mittel |Δlum| der
Naht-Spalte/-Zeile gegen Kontroll-Spalten/-Zeilen):
- `fels_basis`: Naht-Spalte (0↔511) **und** Naht-Zeile (0↔511) jeweils
  `<= 2 × Kontroll-Mittelwert + 4` (gleiche Definition, gleiche Toleranz wie Boden).
- `fels_krone` / `fels_fuss`: Naht-Spalte (0↔511) `<= 2 × Kontroll-Mittelwert + 4`.
  Naht-Zeite **exempt**: Krone/Fuß sind vertikale Design-Bänder (oben Mooskante,
  unten Geröllkontakt) und nicht vertikal wiederholt — die Wandkomposition wählt
  Zeilen via rock-set.ts (Wiring-Job). Grund steht hier, festgehalten VOR der Messung.

### G2 Palette — ZIELBILD-Band (kühles Moor-Gestein)
Referenz `~/games/.evidence/m11-render3d-requisiten-farben-zielbild/zielbild-farbband.json`
(gemessen 2026-11-29 an ZIELBILD.png 1024×1024):
- `stein` gesamt: Median `#323a3b`, Mean `#3f4341`
- Regionen: `stein_kapelle #383b3e`, `stein_grabstein_mitte #444c4f`, `stein_mauern_links #1b2823`
Grenzen für alle 3 Kacheln:
- Palette-Schwerpunkt (Median-Luminanz der Kachel) im Band `0,16–0,34` (ZIELBILD-Stein
  liegt bei ~0,22; Band erlaubt ±Halbton).
- Farbstich kühlschattig: `b >= r` über die Kachel (ZIELBILD-Stein hat b ≥ r, Grün-/Blaustich).
- Nur Palettenfarben aus `src/palette.ts` (Ramp, s. K2) — keine Fremdfarben.

### G3 Schicht-Horizontalität (zeilenweise Korrelation)
Metric: Pearson-Korrelation benachbarter Zeilen-Paare (row y ↔ y+1 als Vektoren)
minus Pearson-Korrelation benachbarter Spalten-Paare, über die Gesteins-Region
(ohne Riss-Kerne):
- `fels_basis`: `rowCorr − colCorr >= 0.15` (Schichten = horizontale Strukturen
  dominieren; 0.15 fixiert VOR der Messung, hergeleitet aus „Schichten horizontal
  ausgerichtet" — ein strukturloses Rauschen liefert ~0).
- Krone/Fuß: Metrik nur über der Nicht-Band-Region informativ; kein Grenzwert
  (Band dominiert die Korrelation), nur Ausweis in der Probe-JSON.

### G4 Skalierung
- `ROCK_TEX_PX = 512`, `ROCK_TILE_M = 4` → 128 Texel/m (≥ 32 Texel/m Leitfaden,
  wie Boden-Vorbild groundtex). Ausweis in Probe-JSON.

### G5 Determinismus
Gleicher Seed → byteidentische Pixel je Kachel (Test-Pin).

### Abnahme
- Probe-JSON grün gegen G1–G5 (Beleg `~/games/.evidence/m11-worldgen-fels-tex-generator/fels-tex-probe.json`)
- Kontakt-Bogen (3 Panels: Basis / Krone / Fuß) nach `shots/abnahme/m11-fels-tex-kontaktbogen.png`
- art-director-Sichturteil ≥ 4/5 für die Kacheln (Wand-Einbindung wird erst im
  Wiring-Job beurteilt — hier NICHT Kriterium).

## Karten

| Karte | Inhalt | Status |
|---|---|---|
| #23257 K1 | Grenzen fixieren (dieser Abschnitt) | doing |
| #23258 K2 | `src/worldgen/rocktex.ts` + `tests/worldgen-rocktex.test.ts` | backlog |
| #23259 K3 | Probe `scripts/m11-fels-tex-probe.mjs` + JSON-Beleg | backlog |
| #23260 K4 | `assets/world/rock-set.ts` Exporte (Wiring-Kontrakt) | backlog |
| #23261 K5 | Kontakt-Bogen + art-director + Lane-Doku final + `.lane-done` | backlog |

## Verlauf

- (Versuch 3, Start) Versuche 1–2 crashten vor dem ersten Commit; Lane neu gestartet.
