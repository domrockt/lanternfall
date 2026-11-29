# Lane m11-render3d-ruinen-bind — 6 neue Ruinen-Rezepte an Worldgen-TypeIds binden

Stand: 2026-11-29 (Versuch 2). Auftrag: Bedarfsmeldung m11-assets-ruinen-props-r2 K5
(~/games/.dispatch/requests.md): PROP_GLB_BINDINGS (src/render3d/propsGltf.ts) +
RUINS_SET (assets/world/ruins-set.ts) um die 6 neuen Ruinen-Rezepte erweitern, gepinnte
Bindungs-Tests erweitern, Probe + art-director-Abnahme. tris ≤ 1500 je Rezept,
Chunk-Budget 5000 unverändert.

Board: #18666 (K1), #18667 (K2), #18668 (K3), #18669 (K4), #18670 (K5).
Belege: `~/games/.evidence/m11-render3d-ruinen-bind/`. Temp: `~/tmp/m11-render3d-ruinen-bind/`.

## K1 — Duplikat-/Stand-Check (Commit #18666)

Befund (git auf main + Branch `m11-assets-ruinen-props-r2` im Haupt-Repo, 2026-11-29):

- **Die r2-Lane hat selbst NICHTS gebunden** — main enthält in `PROP_GLB_BINDINGS` weiterhin
  nur moor_stone/moor_mushroom/moor_bush/ruin_grave (1500/1500/1500/1500) + ruin_wall
  (ruinen-mauer-fragment, 1453, Lane m11-render3d-propsgltf-ruinen); `RUINS_SET` hat nur
  ruin_wall/ruin_fence/ruin_grave. `ruin_fence` bleibt bewusst Fallback (kein Einzel-GLB).
- Die r2-Lane (Board #18444–#18448, `.lane-done` auf ihrem Branch, Stand e030f89b) ist
  **noch nicht nach main gemerged** — ihre 6 Rezept-JSONs (`assets/recipes/props/ruinen-*.json`)
  fehlen auf main. Für die Bindung unkritisch: ich editiere keine Rezept-JSONs; die
  Dreieckszahlen stehen gemessen in `~/games/.evidence/m11-assets-ruinen-props-r2/belege.json`,
  die GLBs liefert die Schmiede (`~/.assetforge/done/<job>/<rezept>.glb`, Kopierliste
  vite.config.ts `planPropsGlbCopy` wählt je Rezept den neuesten Job).
- **Vollständige Spez übernommen aus der r2-Lane-Doku (K5-Abschnitt)** — TypeIds, Höhen,
  Placement:

| TypeId | Rezept | heightM | Tris (belege.json) | art-director (r2 K4) |
|---|---|---|---|---|
| ruin_column | ruinen-saeule-geborsten | 3.4 | 1476 | PASS 4.5 |
| ruin_chapel_wall | ruinen-kapellenwand | 3.6 | 1450 | PASS 4 |
| ruin_statue | ruinen-statue | 2.6 | 1195 | PASS 4 |
| ruin_well | ruinen-brunnen | 1.4 | 1434 | FAIL 2 (Textur-Dither, rezept-resistent → Folge-Job Mesh-Repair) |
| ruin_stairs | ruinen-treppe | 1.6 | 1470 | PASS 4 |
| ruin_fallen_arch | ruinen-bogen-gestuerzt | 1.2 (liegend) | 1453 | FAIL 2 (Unterseite/Löcher → Folge-Job Mesh-Repair) |

Alle 6 werden gebunden (Spez r2-Lane K5 listet alle 6; die beiden FAILs betreffen
Textur-/Mesh-Sauberkeit der Assets, nicht die Bindung — hier zählt Erkennbarkeit im
Abnahme-Shot, kein Platzhalter).

Job geschmaltz-Check (Briefing K1): nichts doppelbinden, alles fehlt → volle K2–K5.

## K2 — Bindung (Commit #18667)

- `assets/world/ruins-set.ts`: 6 neue Typen je `triangleBudget: 1500`, `texelDensity: 32`,
  `castsShadow: true` (alle > 0.7 m), placement wie Bestand (maskOnly walkable, spacing 2.2–5,
  Jitter); forgeDraft als Skizzen-Eintrag mit Rezept-Verweis (echte GLBs siehe Schmiede-Jobs in
  belege.json).
- `src/render3d/propsGltf.ts`: `PROP_GLB_BINDINGS` um die 6 Einträge erweitert (tris = Messung).
- `vite.config.ts` (`PROP_GLB_RECIPES`, K3-Guard-Vertrag der dist-Kopierliste): um die 6
  Rezepte ergänzt — Datei ist in claims.json von NIEMANDEN geclaimt (geprüft 2026-11-29);
  Muster = Merge-Fix-Karte #18586 (dist-Kopierliste um Ruinen-GLBs ergänzen). Anfrage-Zeile in
  `/home/ai/games/.dispatch/requests.md` nachgetragen. Keine Rezept-JSON-Edits.
