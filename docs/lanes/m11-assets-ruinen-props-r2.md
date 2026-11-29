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
| ruinen-saeule-geborsten | `20261129-073449-ruinen-saeule-geborsten-5ba0` | done, 1476 Tris |
| ruinen-kapellenwand | `20261129-073449-ruinen-kapellenwand-dfe7` | done, 1450 Tris |
| ruinen-statue | `20261129-073449-ruinen-statue-2311` | done, 1195 Tris |
| ruinen-brunnen | `20261129-073449-ruinen-brunnen-585e` → `20261129-080617-ruinen-brunnen-bbe5` (K4-R2) | done, 1434 Tris |
| ruinen-treppe | `20261129-073449-ruinen-treppe-b898` | done, 1470 Tris |
| ruinen-bogen-gestuerzt | `20261129-073449-ruinen-bogen-gestuerzt-3ecc` → `20261129-080617-ruinen-bogen-gestuerzt-2427` (K4-R2) | done, 1453 Tris |

Alle Dreieckszahlen ≤ MAX_PROP_TRIANGLES (1500). ✔ Warte-Regel eingehalten: kein Blockier-Wait
> 600 s (sync `assetforge wait --timeout 580`, dazwischen Probe/Tests/Doku).
Erste Sichtprüfung (ruinen-bogen-gestuerzt R1, 4-Ansichten-Contact): liegender Rundbogen lesbar,
Stil/Palette konsistent zum abgenommenen ruinen-grab (helles Sandstein + Moosgrün).

## K3 — Kontaktbögen

Probe: `scripts/m11-ruinen-props-probe.mjs` — baut je Objekt einen 4-Ansichten-Kontaktbogen
(2x nearest) nach `~/games/.evidence/m11-assets-ruinen-props-r2/<name>-kontaktbogen.png` und den
Gesamt-Kontaktbogen nach `shots/abnahme/m11-ruinen-props-kontaktbogen-gesamt.png`; JSON-Belege in
`belege.json` (Jobs, GLB-Pfade, Dreieckszahlen aus result.json).

## K4 — art-director-Abnahme

**Runde 1** (Gesamt-Kontaktbogen + Einzelbögen, 2–3x nearest, Vergleich Grab/Torbogen-Referenz):

| Objekt | Urteil | Note | Beleg |
|---|---|---|---|
| ruinen-saeule-geborsten | PASS | 4.5 | Kapitell/Kannelierung/Bruchspalt klar; winzige Schwarzpunkt-Reihen an der Bruchkante (tolerierbar) |
| ruinen-kapellenwand | PASS | 4 | Spitzbogenfenster mit Laibung/Sims; Rückseiten-Laibung flach aber plausibel, kein Mixel |
| ruinen-statue | PASS | 4 | Robenfigur mit Draperie auch in Rückansicht; Warm-Kalt-Sprung in Ansicht 3 auffällig |
| ruinen-brunnen | FAIL | 3 | Silhouette top, ABER regelmäßiges Schwarzpunkt-Dither auf Kranzrand/Schachtwand/Holzpfosten |
| ruinen-treppe | PASS | 4 | Treppenlauf lesbar, Rückansichten ehrlich aber konsistent; Grau-Orange-Mix etwas muddelig |
| ruinen-bogen-gestuerzt | FAIL | 3 | Ansicht 2: offene/zerrissene Unterseite (Löcher) + fliegendes Fragment; Ansicht 4 Schwarzpunkt-Rauschen |

Gesamtnote R1: 3.7. Beide FAILs betreffen Textur-/Mesh-Sauberkeit, nicht Form/Silhouette.

**Nachbesserungen** (Rezept-Nachschärfung + Re-Render, committet):
1. brunnen: Verbot Dither/Sprenkel; Schachtinneres massiv dunkel (Iteration 2/2: zusätzlich
   „no speckles … inside the shaft").
2. bogen-gestuerzt: massive geschlossene Unterseite, keine Fragmente; Iteration 2/2 zusätzlich
   „no thin hanging strings or wire-like tendrils" (R1.5 hatte noch Fäden).

**Runde 2** (brunnen `bbe5`, bogen `2427`): Kontaktbögen + Gesamt-Abnahmebogen aktualisiert;
Urteil folgt unten.

**Runde-2-Urteil art-director:** (wird ergänzt)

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
