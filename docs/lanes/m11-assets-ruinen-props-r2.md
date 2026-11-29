# Lane m11-assets-ruinen-props-r2 — 6 neue Ruinen-Props über die Asset-Schmiede

Stand: 2026-11-29 (laufend). Auftrag: Dom-Qualitätslatte 21:50Z Punkt 2 (≥ 12 erkennbare Objekte je
Biom) — das Biom „Ruinen" hatte nur 5 Einzelrezepte + set-steine; diese Lane liefert 6 fehlende
Objekte komplett über die Schmiede (px 512, finish 1500).

Board: #18444 (K1), #18445 (K2), #18446 (K3), #18447 (K4), #18448 (K5).
Belege: `~/games/.evidence/m11-assets-ruinen-props-r2/`. Temp: `~/tmp/m11-assets-ruinen-props-r2/`.

## K1 — Rezepte (commit)

6 neue Rezepte in `assets/recipes/props/` (je `kind: prop`, `px: 512`, `finish: 1500`,
Beschreibungen dom-latten-konform: ein kohärentes Objekt, klare Silhouette, 3 Shading-Tones,
nichts schwebend — gleicher Stil wie die abgenommenen ruinen-/moor-Rezepte):

| Rezept | Objekt | Kern-Merkmale |
|---|---|---|
| ruinen-saeule-geborsten | geborstene Säule | kannelierter Schaft, gezackter Bruchrand, klobiger Basissockel |
| ruinen-kapellenwand | Kapellenwand mit Fenster | spitzbogiges Fensterdurchbruch-Loch, gebrochene Oberkante |
| ruinen-statue | Heiligenfigur (silhouettenhaft) | Kapuzenrobe, gefaltete Hände, abgebrochener Unterarm, glatt verwittertes Gesicht |
| ruinen-brunnen | Brunnen | runder Mauerungs-Kessel, dunkler Brunnenschacht, Stützpfosten mit Holzbalken |
| ruinen-treppe | Treppe (Stufenrest) | 5 Stufen + Landung, gebrochenes oberes Ende |
| ruinen-bogen-gestuerzt | gestürzter Bogen | liegender Rundbogen mit Pfeilerstummeln, gebrochenes Ende |

Damit Biom Ruinen: 10 Einzelprops + set-steine (9 Items) = 19 erkennbare Objekte ≥ 12. ✔
Geprüft: JSON-Schema wie Bestands-Rezepte (keine Zusatzfelder), `npx tsc --noEmit` rc=0,
Testsuite grün (316 Dateien). Commit: K1 (siehe git log).

## K2 — Schmiede-Produktion

Submission 2026-11-29 07:34Z (alle 6 in einer Batch):

| Rezept | Job-ID | Status |
|---|---|---|
| ruinen-saeule-geborsten | `20261129-073449-ruinen-saeule-geborsten-5ba0` | s. u. |
| ruinen-kapellenwand | `20261129-073449-ruinen-kapellenwand-dfe7` | s. u. |
| ruinen-statue | `20261129-073449-ruinen-statue-2311` | s. u. |
| ruinen-brunnen | `20261129-073449-ruinen-brunnen-585e` | s. u. |
| ruinen-treppe | `20261129-073449-ruinen-treppe-b898` | s. u. |
| ruinen-bogen-gestuerzt | `20261129-073449-ruinen-bogen-gestuerzt-3ecc` | done |

Warte-Regel eingehalten: kein Blockier-Wait; während des Renderns Probe + Tests geschrieben.
Erste Sichtprüfung (ruinen-bogen-gestuerzt, 4-Ansichten-Contact): liegender Rundbogen lesbar,
Stil/Palette konsistent zum abgenommenen ruinen-grab (helles Sandstein + Moosgrün).

## K3 — Kontaktbögen

Probe: `scripts/m11-ruinen-props-probe.mjs` — baut je Objekt einen 4-Ansichten-Kontaktbogen
(2x nearest) nach `~/games/.evidence/m11-assets-ruinen-props-r2/<name>-kontaktbogen.png` und den
Gesamt-Kontaktbogen nach `shots/abnahme/m11-ruinen-props-kontaktbogen-gesamt.png`; JSON-Belege in
`belege.json` (Jobs, GLB-Pfade, Dreieckszahlen aus result.json).

## K4 — art-director-Abnahme

(folgt)

## K5 — Worldgen-Bindung: FOLGE-JOB dokumentiert

Befund (2026-11-29): `src/render3d/propsGltf.ts` ist claim-frei (claims.json geprüft), **aber** die
Bindung ist nicht isoliert machbar:

1. Neue Worldgen-TypeIds erfordern Erweiterung von `assets/world/ruins-set.ts` (aktuell nur
   ruin_wall, ruin_fence, ruin_grave) — Datei NICHT in meinen Claims.
2. `PROP_GLB_BINDINGS` ist in `tests/render3d-props-bind.test.ts` exakt gepinnt (4 Einträge,
   ruin_wall/ruin_fence = Fallback) — Testfile NICHT in meinen Claims.

Nach Anfrage-Regel Bedarf in `/home/ai/games/.dispatch/requests.md` eingetragen. **Folge-Job-Spez
(für die übernehmende Lane):**
- 6 Typen in `RUINS_SET` ergänzen: ids `ruin_column` (ruinen-saeule-geborsten, heightM ~3.4),
  `ruin_chapel_wall` (kapellenwand, ~3.6), `ruin_statue` (statue, ~2.6), `ruin_well` (brunnen,
  ~1.4), `ruin_stairs` (treppe, ~1.6), `ruin_fallen_arch` (bogen-gestuerzt, ~1.2 — liegend),
  je `texelDensity: 32`, `castsShadow` nach Höhe (> 0.7 m), triangleBudget 1500,
  placement wie Bestand (maskOnly walkable, spacing 2.2–5 m, Jitter).
- `PROP_GLB_BINDINGS` in propsGltf.ts je TypeId → Rezept, `tris` aus result.json messen
  (Belege `~/games/.evidence/m11-assets-ruinen-props-r2/belege.json`).
- Gepinnte Tests (`tests/render3d-props-bind.test.ts`) erweitern; Chunk-Budget
  `PROP_GLB_TRIANGLE_BUDGET_PER_CHUNK = 5000` bleibt (1500-Tris-Rezepte ⇒ max 3 GLB-Instanzen
  je Chunk wie gehabt).

## Sonstiges / offene Punkte

- (wird beim Abschluss ergänzt: Urteile K4, Messwerte, .lane-done)
